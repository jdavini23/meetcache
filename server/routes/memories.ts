import type express from 'express';
import * as Sentry from '@sentry/node';
import { findHouseholdId, serializeSharedMemory } from '../household.js';
import { getAuthenticatedUser, logEvent, sendError, uuidPattern } from '../http.js';
import { memoryLimit, parseMemorySuggestions, unsafeMemoryPattern } from '../memory.js';
import { memoryTypes, type AppContext, type GeneratedMemorySuggestion } from '../types.js';

export function registerMemoriesRoutes(app: express.Express, { supabase, gemini, geminiModel }: AppContext) {
  app.get('/api/memories', async (request, response) => {
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;

    try {
      const userId = authenticated.user.id;
      const householdId = await findHouseholdId(supabase, userId);
      if (!householdId) return response.status(200).json({ memories: [], limit: memoryLimit });
      const { data, error } = await supabase.from('child_memories')
        .select('id, child_profile_id, user_id, memory_type, content, parent_action, created_at, updated_at, child_profiles!inner(household_id)')
        .eq('child_profiles.household_id', householdId)
        .order('updated_at', { ascending: false });
      if (error) throw error;
      return response.status(200).json({ memories: (data ?? []).map((memory: Parameters<typeof serializeSharedMemory>[0]) => serializeSharedMemory(memory, userId)), limit: memoryLimit });
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'memories_load_failed' } });
      logEvent('memories_load_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache could not load saved memories right now.');
    }
  });

  app.patch('/api/memories/:id', async (request, response) => {
    const memoryId = request.params.id;
    const content = typeof request.body?.content === 'string' ? request.body.content.trim() : '';
    if (!uuidPattern.test(memoryId) || !content || content.length > 280 || unsafeMemoryPattern.test(content)) {
      return sendError(response, 400, 'That memory could not be saved.');
    }
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;

    try {
      const { data, error } = await supabase.rpc('update_child_memory', {
        p_memory_id: memoryId,
        p_user_id: authenticated.user.id,
        p_content: content,
      });
      if (error) {
        if (error.message?.includes('not found')) return sendError(response, 404, 'Memory not found.');
        throw error;
      }
      return response.status(200).json({ memory: serializeSharedMemory(data, authenticated.user.id) });
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'memory_update_failed' } });
      logEvent('memory_update_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache could not update that memory right now.');
    }
  });

  app.delete('/api/memories/:id', async (request, response) => {
    const memoryId = request.params.id;
    if (!uuidPattern.test(memoryId)) return sendError(response, 400, 'That memory could not be removed.');
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;

    try {
      const { error } = await supabase.rpc('delete_child_memory', {
        p_memory_id: memoryId,
        p_user_id: authenticated.user.id,
      });
      if (error) {
        if (error.message?.includes('not found')) return sendError(response, 404, 'Memory not found.');
        throw error;
      }
      return response.status(204).send();
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'memory_delete_failed' } });
      logEvent('memory_delete_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache could not remove that memory right now.');
    }
  });

  app.get('/api/memory-suggestions', async (request, response) => {
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;
    const conversationId = typeof request.query.conversationId === 'string' ? request.query.conversationId : '';
    if (!uuidPattern.test(conversationId)) return sendError(response, 400, 'A valid conversation is required.');

    try {
      const { data: conversation, error: conversationError } = await supabase.from('conversations')
        .select('id').eq('id', conversationId).eq('user_id', authenticated.user.id).maybeSingle();
      if (conversationError) throw conversationError;
      if (!conversation) return sendError(response, 404, 'Conversation not found.');
      const { data, error } = await supabase.from('memory_suggestions').select('id, assistant_message_id, suggested_type, suggested_content, decision')
        .eq('conversation_id', conversationId).eq('user_id', authenticated.user.id).eq('decision', 'pending').order('created_at');
      if (error) throw error;
      return response.status(200).json({ suggestions: data ?? [] });
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'memory_suggestions_load_failed' } });
      logEvent('memory_suggestions_load_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache could not load memory suggestions right now.');
    }
  });

  app.post('/api/memory-suggestions', async (request, response) => {
    const assistantMessageId = typeof request.body?.assistantMessageId === 'string' ? request.body.assistantMessageId : '';
    if (!uuidPattern.test(assistantMessageId)) return sendError(response, 400, 'A valid assistant message is required.');
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;

    try {
      const userId = authenticated.user.id;
      const { data: assistantMessage, error: assistantMessageError } = await supabase.from('messages').select()
        .eq('id', assistantMessageId).eq('user_id', userId).eq('role', 'assistant').maybeSingle();
      if (assistantMessageError) throw assistantMessageError;
      if (!assistantMessage || !assistantMessage.memory_suggestion_eligible || !assistantMessage.in_reply_to) return response.status(200).json({ suggestions: [] });

      const { data: existingRun, error: existingRunError } = await supabase.from('memory_suggestion_runs').select()
        .eq('assistant_message_id', assistantMessageId).maybeSingle();
      if (existingRunError) throw existingRunError;
      if (existingRun) {
        if (existingRun.status !== 'ready') return response.status(200).json({ suggestions: [] });
        const { data, error } = await supabase.from('memory_suggestions').select('id, assistant_message_id, suggested_type, suggested_content, decision')
          .eq('assistant_message_id', assistantMessageId).eq('decision', 'pending').order('suggestion_index');
        if (error) throw error;
        return response.status(200).json({ suggestions: data ?? [] });
      }

      const { data: parentMessage, error: parentMessageError } = await supabase.from('messages').select('content')
        .eq('id', assistantMessage.in_reply_to).eq('user_id', userId).maybeSingle();
      if (parentMessageError) throw parentMessageError;
      if (!parentMessage) return response.status(200).json({ suggestions: [] });
      const { data: conversation, error: conversationError } = await supabase.from('conversations').select('child_profile_id')
        .eq('id', assistantMessage.conversation_id).eq('user_id', userId).maybeSingle();
      if (conversationError) throw conversationError;
      if (!conversation) return response.status(200).json({ suggestions: [] });

      const { error: runError } = await supabase.from('memory_suggestion_runs').insert({
        assistant_message_id: assistantMessageId,
        user_id: userId,
        status: 'pending',
      });
      if (runError) {
        if (runError.code === '23505') return response.status(200).json({ suggestions: [] });
        throw runError;
      }

      let suggestions: GeneratedMemorySuggestion[] = [];
      try {
        const generated = await gemini.models.generateContent({
          model: geminiModel,
          contents: `Suggest up to three short, reusable memories a parent may choose to save. Use only the parent and Cache exchange below. A memory must be a concrete recurring pattern, what helps, what worsens, a routine, school or sensory context, or the parent's response preference. Never infer or include diagnoses, medical conditions, allergies, medications, safety incidents, judgments, advice, or temporary details. Return only a JSON array of objects with \"type\" and \"content\". Allowed types: ${memoryTypes.join(', ')}.\n\nParent: ${parentMessage.content}\n\nCache: ${assistantMessage.content}`,
        });
        suggestions = parseMemorySuggestions(generated.text?.trim());
      } catch (error) {
        Sentry.captureException(error, { tags: { event: 'memory_suggestion_generation_failed' } });
        logEvent('memory_suggestion_generation_failed', response.locals.requestId);
      }

      if (suggestions.length) {
        const { error: insertError } = await supabase.from('memory_suggestions').insert(suggestions.map((suggestion, index) => ({
          assistant_message_id: assistantMessageId,
          conversation_id: assistantMessage.conversation_id,
          child_profile_id: conversation.child_profile_id,
          user_id: userId,
          suggestion_index: index + 1,
          suggested_type: suggestion.type,
          suggested_content: suggestion.content,
        })));
        if (insertError) throw insertError;
      }
      const { error: completeError } = await supabase.from('memory_suggestion_runs').update({ status: suggestions.length ? 'ready' : 'empty', completed_at: new Date().toISOString() }).eq('assistant_message_id', assistantMessageId);
      if (completeError) throw completeError;
      if (!suggestions.length) return response.status(200).json({ suggestions: [] });
      const { data, error } = await supabase.from('memory_suggestions').select('id, assistant_message_id, suggested_type, suggested_content, decision')
        .eq('assistant_message_id', assistantMessageId).eq('decision', 'pending').order('suggestion_index');
      if (error) throw error;
      return response.status(200).json({ suggestions: data ?? [] });
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'memory_suggestion_request_failed' } });
      logEvent('memory_suggestion_request_failed', response.locals.requestId);
      return response.status(200).json({ suggestions: [] });
    }
  });

  app.patch('/api/memory-suggestions/:id', async (request, response) => {
    const suggestionId = request.params.id;
    const action = request.body?.action;
    const content = typeof request.body?.content === 'string' ? request.body.content.trim() : null;
    if (!uuidPattern.test(suggestionId) || (action !== 'accept' && action !== 'reject') || (content !== null && (content.length < 1 || content.length > 280 || unsafeMemoryPattern.test(content)))) {
      return sendError(response, 400, 'That memory suggestion could not be saved.');
    }
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;
    try {
      const { data, error } = await supabase.rpc('resolve_memory_suggestion', {
        p_suggestion_id: suggestionId,
        p_user_id: authenticated.user.id,
        p_action: action,
        p_content: action === 'accept' ? content : null,
      });
      if (error?.message?.includes('memory_limit_reached')) return sendError(response, 409, `This child already has ${memoryLimit} saved memories. Remove one before saving another.`, 'memory_limit_reached');
      if (error) return sendError(response, error.message.includes('not found') ? 404 : 409, 'That memory suggestion is no longer available.');
      return response.status(200).json({ result: data });
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'memory_suggestion_resolve_failed' } });
      logEvent('memory_suggestion_resolve_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache could not save that memory right now.');
    }
  });
}

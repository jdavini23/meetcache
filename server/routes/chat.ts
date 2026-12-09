import type express from 'express';
import * as Sentry from '@sentry/node';
import { formatChildAge } from '../../src/lib/childAge.js';
import {
  classifySafetyConcern,
  hasUnsafeEmergencyDirective,
  SAFETY_CATEGORIES,
  unclassifiedUrgentSafetyResponse,
  urgentSafetyResponse,
} from '../../src/lib/safety.js';
import { extractStreamingReply, formatServerSentEvent } from '../../src/lib/chatStream.js';
import { buildCoachingPrompt, greetingResponse, isContextSummaryRequest, isSimpleGreeting, isStalePendingRequest, parseCoachingResponse, savedContextResponse } from '../coaching.js';
import { chatFailureDetails, FirstResponseTimeoutError, isTransientGeminiError } from '../errors.js';
import { findHouseholdBilling, isEntitled } from '../billing.js';
import { findHouseholdId } from '../household.js';
import { getAuthenticatedUser, logEvent, sendError, uuidPattern } from '../http.js';
import { serializeMemoryUses } from '../memory.js';
import { historyWindowSize, readConversationSummary, refreshConversationSummary as refreshSummary } from '../summary.js';
import type { AppContext, StoredMemory, StoredMessage, UsedMemory } from '../types.js';

// persist_assistant_message_with_memory_uses raises this when the parent message
// was deleted by /api/chat/cancel while the reply was being written.
function isCancelledReplyError(error: unknown) {
  return typeof error === 'object' && error !== null
    && (error as { message?: unknown }).message === 'Conversation or parent message not found';
}

export function registerChatRoutes(app: express.Express, context: AppContext) {
  const {
    supabase,
    gemini,
    geminiModel,
    geminiFallbackModel,
    geminiThinkingLevel,
    generationRetryDelaysMs,
    rateLimitMax,
    rateLimitWindowSeconds,
    dailyLimitMax,
    staleRequestSeconds,
    generationTimeoutSeconds,
    firstResponseTimeoutSeconds,
    billing,
  } = context;
  const refreshConversationSummary = (args: Parameters<typeof refreshSummary>[1]) => refreshSummary(context, args);

  async function findChatResponse(conversationId: string, clientRequestId: string) {
  const { data: parentMessage, error: parentMessageError } = await supabase.from('messages')
    .select()
    .eq('conversation_id', conversationId)
    .eq('role', 'parent')
    .eq('client_request_id', clientRequestId)
    .maybeSingle();
  if (parentMessageError) throw parentMessageError;
  if (!parentMessage) return null;

  const { data: assistantMessage, error: assistantMessageError } = await supabase.from('messages')
    .select()
    .eq('in_reply_to', parentMessage.id)
    .maybeSingle();
  if (assistantMessageError) throw assistantMessageError;

  let usedMemories: UsedMemory[] = [];
  if (assistantMessage) {
    const { data: memoryUses, error: memoryUsesError } = await supabase.from('memory_message_uses')
      .select('child_memory_id, memory_type_snapshot, content_snapshot')
      .eq('assistant_message_id', assistantMessage.id)
      .order('created_at');
    if (memoryUsesError) throw memoryUsesError;
    usedMemories = serializeMemoryUses(memoryUses);
  }

  return {
    parentMessage: parentMessage as StoredMessage,
    assistantMessage: assistantMessage ? { ...assistantMessage, used_memories: usedMemories } as StoredMessage : null,
  };
  }

  async function markChatRequest(parentMessageId: string, responseStatus: 'failed' | 'completed') {
  const { error } = await supabase.from('messages')
    .update({ response_status: responseStatus })
    .eq('id', parentMessageId);
  if (error) throw error;
  }

  // The parent stopped a reply. Their message is deleted so they can rephrase it,
  // and a reply still being written is discarded when it tries to save
  // (persisting it requires the parent message). A reply that already finished
  // is returned instead, since it is already in the conversation.
  app.post('/api/chat/cancel', async (request, response) => {
  const clientRequestId = typeof request.body?.clientRequestId === 'string' ? request.body.clientRequestId : '';
  if (!uuidPattern.test(clientRequestId)) return sendError(response, 400, 'Please refresh Cache and try again.');
  const authenticated = await getAuthenticatedUser(request, response, supabase);
  if (!authenticated) return;
  const userId = authenticated.user.id;
  try {
    const { data: deletedMessages, error: deleteError } = await supabase.from('messages')
      .delete()
      .eq('user_id', userId)
      .eq('role', 'parent')
      .eq('client_request_id', clientRequestId)
      .in('response_status', ['pending', 'failed'])
      .select('id');
    if (deleteError) throw deleteError;
    if (deletedMessages?.length) {
      logEvent('chat_request_cancelled', response.locals.requestId);
      return response.status(200).json({ status: 'cancelled' });
    }

    const { data: savedParentMessage, error: savedParentError } = await supabase.from('messages')
      .select('conversation_id')
      .eq('user_id', userId)
      .eq('role', 'parent')
      .eq('client_request_id', clientRequestId)
      .maybeSingle();
    if (savedParentError) throw savedParentError;
    // Nothing was saved yet, so there is nothing to keep.
    if (!savedParentMessage) return response.status(200).json({ status: 'cancelled' });
    const saved = await findChatResponse(savedParentMessage.conversation_id, clientRequestId);
    if (!saved?.assistantMessage) return response.status(200).json({ status: 'cancelled' });
    return response.status(200).json({ status: 'completed', parentMessage: saved.parentMessage, message: saved.assistantMessage });
  } catch (error) {
    Sentry.captureException(error, { tags: { event: 'chat_cancel_failed', requestId: response.locals.requestId } });
    logEvent('chat_cancel_failed', response.locals.requestId);
    return sendError(response, 500, 'Cache couldn’t stop that reply.');
  }
  });

  app.post('/api/chat', async (request, response) => {
  // Milliseconds since the request arrived at each step, logged once as chat_timing
  // so slow replies can be traced to the database, Gemini or saving.
  const requestStartedAt = performance.now();
  const timing: Record<string, number> = {};
  const markTiming = (step: string) => {
    if (timing[step] === undefined) timing[step] = Math.round(performance.now() - requestStartedAt);
  };
  const message = typeof request.body?.message === 'string' ? request.body.message.trim() : '';
  const clientRequestId = typeof request.body?.clientRequestId === 'string' ? request.body.clientRequestId : '';
  if (!message || message.length > 4000) return sendError(response, 400, 'Please send a message up to 4,000 characters.');
  if (!uuidPattern.test(clientRequestId)) {
    return sendError(response, 400, 'Please refresh Cache and try sending your message again.');
  }

  const authenticated = await getAuthenticatedUser(request, response, supabase);
  if (!authenticated) return;
  const userId = authenticated.user.id;
  markTiming('authMs');
  let parentMessage: StoredMessage | null = null;
  let responseSaved = false;
  const failureSecrets = [message];
  const wantsStream = (request.header('accept') ?? '').includes('text/event-stream');
  let streamStarted = false;
  const writeStreamEvent = (event: string, data: unknown) => {
    if (!response.writableEnded) response.write(formatServerSentEvent(event, data));
  };

  try {
    const householdId = await findHouseholdId(supabase, userId);
    const { data: profile, error: profileError } = householdId
      ? await supabase.from('child_profiles').select().eq('household_id', householdId).single()
      : { data: null, error: null };
    if (profileError || !profile) return response.status(409).json({ error: 'Complete your child profile before chatting.' });
    for (const value of [profile.nickname, profile.routines, profile.challenges, profile.parent_notes, profile.pronouns]) {
      if (typeof value === 'string') failureSecrets.push(value);
    }
    const { data: conversation, error: conversationError } = await supabase.from('conversations')
      .select('*, conversation_summaries(summary, summarized_through)')
      .eq('user_id', userId).eq('child_profile_id', profile.id).single();
    if (conversationError || !conversation) return response.status(409).json({ error: 'Your conversation is not ready yet. Please refresh and try again.' });
    const existingChatResponse = await findChatResponse(conversation.id, clientRequestId);
    if (existingChatResponse?.assistantMessage) {
      return response.status(200).json({ parentMessage: existingChatResponse.parentMessage, message: existingChatResponse.assistantMessage });
    }

    if (existingChatResponse) {
      const isFailed = existingChatResponse.parentMessage.response_status === 'failed';
      const isStale = isStalePendingRequest(existingChatResponse.parentMessage, staleRequestSeconds);
      if (!isFailed && !isStale) return response.status(202).json({ status: 'processing' });
    }

    const { data: rateLimitAllowed, error: rateLimitError } = await supabase.rpc('consume_chat_rate_limit', {
      p_user_id: userId,
      p_max_requests: rateLimitMax,
      p_window_seconds: rateLimitWindowSeconds,
    });
    if (rateLimitError) throw rateLimitError;
    if (!rateLimitAllowed) {
      response.setHeader('Retry-After', String(rateLimitWindowSeconds));
      return response.status(429).json({ error: 'Cache needs a short break.' });
    }

    // With billing on, free families get a smaller daily cap; the Family plan keeps the
    // cost ceiling. If the plan can't be read, the parent is not blocked.
    let onFreePlan = false;
    if (billing && householdId) {
      try {
        onFreePlan = !isEntitled(await findHouseholdBilling(supabase, householdId));
      } catch (error) {
        Sentry.captureException(error, { tags: { event: 'chat_plan_lookup_failed' } });
      }
    }
    const { data: dailyLimitAllowed, error: dailyLimitError } = await supabase.rpc('consume_daily_chat_quota', {
      p_user_id: userId,
      p_max_requests: onFreePlan ? Math.min(billing!.freeDailyLimit, dailyLimitMax) : dailyLimitMax,
    });
    if (dailyLimitError) throw dailyLimitError;
    if (!dailyLimitAllowed && onFreePlan) {
      logEvent('chat_free_limit_reached', response.locals.requestId);
      return sendError(response, 429, `You’ve used today’s ${billing!.freeDailyLimit} free messages. The Family plan gives both parents unlimited questions, or Cache will be ready again tomorrow.`, 'free_limit_reached');
    }
    if (!dailyLimitAllowed) {
      response.setHeader('Retry-After', '3600');
      return response.status(429).json({ error: 'You’ve reached today’s message limit. Cache will be ready again tomorrow.' });
    }
    markTiming('limitsMs');

    if (existingChatResponse) {
      const expectedStatus = existingChatResponse.parentMessage.response_status;
      let reclaimRequest = supabase.from('messages')
        .update({
          response_status: 'pending',
          processing_started_at: new Date().toISOString(),
        })
        .eq('id', existingChatResponse.parentMessage.id)
        .eq('response_status', expectedStatus);

      if (expectedStatus === 'pending') {
        reclaimRequest = reclaimRequest.lt(
          'processing_started_at',
          new Date(Date.now() - staleRequestSeconds * 1000).toISOString(),
        );
      }

      const { data: reclaimedParentMessage, error: reclaimError } = await reclaimRequest.select().maybeSingle();
      if (reclaimError) throw reclaimError;
      if (!reclaimedParentMessage) return response.status(202).json({ status: 'processing' });
      parentMessage = reclaimedParentMessage as StoredMessage;
    }

    if (!parentMessage) {
      const { data: createdParentMessage, error: parentMessageError } = await supabase.from('messages').insert({
        conversation_id: conversation.id,
        user_id: userId,
        role: 'parent',
        content: message,
        client_request_id: clientRequestId,
        response_status: 'pending',
        processing_started_at: new Date().toISOString(),
      }).select().single();
      if (parentMessageError || !createdParentMessage) {
        if (parentMessageError?.code === '23505') {
          const duplicateChatResponse = await findChatResponse(conversation.id, clientRequestId);
          if (duplicateChatResponse?.assistantMessage) {
            return response.status(200).json({ parentMessage: duplicateChatResponse.parentMessage, message: duplicateChatResponse.assistantMessage });
          }
          return response.status(202).json({ status: 'processing' });
        }
        throw parentMessageError ?? new Error('Unable to save the message.');
      }
      parentMessage = createdParentMessage as StoredMessage;
    }

    const isContextSummary = isContextSummaryRequest(message);
    const safetyCategory = classifySafetyConcern(message);
    const repliesWithoutModel = isContextSummary || isSimpleGreeting(message) || safetyCategory !== 'none';
    // History and memories are independent reads, so they run together.
    const [historyResult, memoryResult] = await Promise.all([
      supabase.from('messages')
        .select('role, content, created_at')
        .eq('conversation_id', conversation.id)
        .neq('id', parentMessage.id)
        .order('created_at', { ascending: false })
        .limit(historyWindowSize),
      repliesWithoutModel
        ? Promise.resolve({ data: [], error: null })
        : supabase.from('child_memories')
          .select('id, memory_type, content')
          .eq('child_profile_id', profile.id)
          .order('created_at', { ascending: false })
          .limit(12),
    ]);
    const { data: priorMessages, error: historyError } = historyResult;
    if (historyError) throw historyError;
    markTiming('contextMs');

    if (isContextSummary) {
      const { data: assistantMessage, error: assistantMessageError } = await supabase.from('messages').insert({
        conversation_id: conversation.id,
        user_id: userId,
        role: 'assistant',
        content: savedContextResponse(profile),
        in_reply_to: parentMessage.id,
      }).select().single();
      if (assistantMessageError || !assistantMessage) throw assistantMessageError ?? new Error('Unable to save the response.');
      responseSaved = true;
      await markChatRequest(parentMessage.id, 'completed');
      await supabase.from('conversations').update({ updated_at: new Date().toISOString() }).eq('id', conversation.id);
      return response.status(200).json({ parentMessage, message: assistantMessage });
    }

    if (repliesWithoutModel) {
      const { data: assistantMessage, error: assistantMessageError } = await supabase.from('messages').insert({
        conversation_id: conversation.id,
        user_id: userId,
        role: 'assistant',
        content: safetyCategory !== 'none' ? urgentSafetyResponse(safetyCategory) : greetingResponse(profile.nickname),
        in_reply_to: parentMessage.id,
      }).select().single();
      if (assistantMessageError || !assistantMessage) throw assistantMessageError ?? new Error('Unable to save the response.');
      responseSaved = true;
      await markChatRequest(parentMessage.id, 'completed');
      await supabase.from('conversations').update({ updated_at: new Date().toISOString() }).eq('id', conversation.id);
      if (safetyCategory !== 'none') {
        logEvent('safety_handoff', response.locals.requestId, { category: safetyCategory });
        Sentry.captureMessage('safety_handoff', { level: 'info', tags: { category: safetyCategory } });
      }
      return response.status(200).json({ parentMessage, message: assistantMessage });
    }

    const { data: memoryData, error: memoryError } = memoryResult;
    if (memoryError) throw memoryError;
    const availableMemories = (memoryData ?? []) as StoredMemory[];

    for (const item of priorMessages ?? []) {
      if (typeof item.content === 'string') failureSecrets.push(item.content);
    }
    for (const memory of availableMemories) failureSecrets.push(memory.content);
    const historyWindow = [...(priorMessages ?? [])].reverse();
    const history = historyWindow.map((item) => `${item.role === 'parent' ? 'Parent' : 'Cache'}: ${item.content}`).join('\n');
    const conversationSummary = readConversationSummary(conversation);
    if (conversationSummary) failureSecrets.push(conversationSummary.summary);
    const age = formatChildAge(profile.birth_month, profile.birth_year);
    const prompt = buildCoachingPrompt({ profile, age, availableMemories, conversationSummary, history, message });
    failureSecrets.push(prompt, history);
    const generationDeadline = AbortSignal.timeout(generationTimeoutSeconds * 1000);
    const generationRequest = {
      model: geminiModel,
      contents: prompt,
      config: {
        abortSignal: generationDeadline,
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: geminiThinkingLevel },
        responseJsonSchema: {
          type: 'object',
          additionalProperties: false,
          // safetyCategory comes first so a reply is classified before any of it streams.
          required: ['safetyCategory', 'content', 'usedMemoryIds'],
          properties: {
            safetyCategory: { type: 'string', enum: [...SAFETY_CATEGORIES] },
            content: { type: 'string', minLength: 1, maxLength: 8000 },
            usedMemoryIds: { type: 'array', items: { type: 'string' }, maxItems: 12 },
          },
        },
      },
    };

    let generatedText = '';
    let streamedLength = 0;
    let holdStream = false;
    if (wantsStream) {
      response.status(200);
      response.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      response.setHeader('Cache-Control', 'no-cache, no-transform');
      response.setHeader('X-Accel-Buffering', 'no');
      response.flushHeaders();
      streamStarted = true;
    }
    let attemptsUsed = 0;
    let modelUsed = geminiModel;
    const generateOnce = async (model: string) => {
      attemptsUsed += 1;
      modelUsed = model;
      if (!wantsStream) {
        const generated = await gemini.models.generateContent({ ...generationRequest, model });
        generatedText = generated.text ?? '';
        return;
      }
      // Abandon the attempt if Gemini sends nothing in time; an overloaded model
      // can hang for most of the deadline before it answers 503.
      const attemptController = new AbortController();
      let firstResponseTimer: ReturnType<typeof setTimeout> | undefined;
      const firstResponseTimeout = new Promise<never>((_resolve, reject) => {
        firstResponseTimer = setTimeout(() => {
          // Reject first so the race settles on the timeout, not on the abort it causes.
          reject(new FirstResponseTimeoutError(firstResponseTimeoutSeconds));
          attemptController.abort();
        }, firstResponseTimeoutSeconds * 1000);
      });
      const beforeFirstResponse = <T>(promise: Promise<T>) => {
        promise.catch(() => undefined); // The losing side of the race must not become an unhandled rejection.
        return Promise.race([promise, firstResponseTimeout]);
      };
      try {
        const chunks = await beforeFirstResponse(gemini.models.generateContentStream({
          ...generationRequest,
          model,
          config: { ...generationRequest.config, abortSignal: AbortSignal.any([generationDeadline, attemptController.signal]) },
        }));
        const iterator = chunks[Symbol.asyncIterator]();
        let next = await beforeFirstResponse(iterator.next());
        clearTimeout(firstResponseTimer);
        markTiming('firstChunkMs');
        for (; !next.done; next = await iterator.next()) {
          const chunk = next.value;
          generatedText += chunk.text ?? '';
          if (holdStream) continue;
          const partial = extractStreamingReply(generatedText);
          // Stream nothing until the model has classified the message as safe.
          if (partial.safetyCategory !== 'none') {
            if (partial.safetyCategory !== undefined) holdStream = true;
            continue;
          }
          if (hasUnsafeEmergencyDirective(partial.content)) {
            holdStream = true;
            continue;
          }
          if (partial.content.length > streamedLength) {
            markTiming('firstWordMs');
            writeStreamEvent('delta', { text: partial.content.slice(streamedLength) });
            streamedLength = partial.content.length;
          }
        }
      } finally {
        clearTimeout(firstResponseTimer);
      }
    };

    const attemptModels = [
      ...Array(generationRetryDelaysMs.length + 1).fill(geminiModel) as string[],
      ...(geminiFallbackModel && geminiFallbackModel !== geminiModel ? [geminiFallbackModel] : []),
    ];
    for (let attempt = 0; ; attempt += 1) {
      try {
        await generateOnce(attemptModels[attempt]);
        break;
      } catch (error) {
        // Only retry before Gemini has produced anything, so a parent never sees a reply restart.
        const canRetry = attempt < attemptModels.length - 1 && !generatedText && !generationDeadline.aborted && isTransientGeminiError(error);
        if (!canRetry) throw error;
        const failedAttempt = attempt;
        // A model that hung without replying is likely to hang again, so go
        // straight to the fallback model when there is one.
        const fallbackIndex = attemptModels.length - 1;
        if (error instanceof FirstResponseTimeoutError && attemptModels[fallbackIndex] !== geminiModel && attempt < fallbackIndex - 1) {
          attempt = fallbackIndex - 1;
        }
        const delay = attemptModels[attempt + 1] === geminiModel ? generationRetryDelaysMs[failedAttempt] ?? 0 : 0;
        logEvent('chat_generation_retry', response.locals.requestId, {
          attempt: failedAttempt + 1,
          nextModel: attemptModels[attempt + 1],
          ...chatFailureDetails(error, failureSecrets),
        });
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        if (generationDeadline.aborted) throw error;
      }
    }
    markTiming('generatedMs');
    const parsedResponse = parseCoachingResponse(generatedText.trim(), availableMemories);
    if (!parsedResponse) throw new Error('Gemini returned an invalid structured response.');
    const modelSafetyCategory = parsedResponse.safetyCategory;
    const unsafeDirective = hasUnsafeEmergencyDirective(parsedResponse.content);
    const safetyReplacement = modelSafetyCategory !== 'none' || unsafeDirective;
    const assistantContent = modelSafetyCategory !== 'none'
      ? urgentSafetyResponse(modelSafetyCategory)
      : unsafeDirective ? unclassifiedUrgentSafetyResponse() : parsedResponse.content;
    const usedMemories = safetyReplacement ? [] : parsedResponse.usedMemories;
    if (modelSafetyCategory !== 'none') {
      // The keyword detector missed this message; the model's classification caught it.
      logEvent('model_safety_handoff', response.locals.requestId, { category: modelSafetyCategory });
      Sentry.captureMessage('model_safety_handoff', { level: 'warning', tags: { category: modelSafetyCategory } });
    } else if (unsafeDirective) {
      logEvent('generated_response_safety_handoff', response.locals.requestId);
      Sentry.captureMessage('generated_response_safety_handoff', { level: 'warning' });
    }
    const { data: assistantMessage, error: assistantMessageError } = await supabase.rpc('persist_assistant_message_with_memory_uses', {
      p_conversation_id: conversation.id,
      p_user_id: userId,
      p_content: assistantContent,
      p_in_reply_to: parentMessage.id,
      p_memory_suggestion_eligible: !safetyReplacement,
      p_used_memory_ids: usedMemories.flatMap((memory) => memory.memory_id ? [memory.memory_id] : []),
    });
    if (assistantMessageError || !assistantMessage) throw assistantMessageError ?? new Error('Unable to save the response.');
    responseSaved = true;
    await Promise.all([
      markChatRequest(parentMessage.id, 'completed'),
      supabase.from('conversations').update({ updated_at: new Date().toISOString() }).eq('id', conversation.id),
    ]);
    markTiming('savedMs');
    logEvent('chat_timing', response.locals.requestId, {
      ...timing,
      model: modelUsed,
      attempts: attemptsUsed,
      thinkingLevel: geminiThinkingLevel,
      promptChars: prompt.length,
      replyChars: assistantContent.length,
      streamed: streamStarted,
    });
    const result = { parentMessage, message: { ...assistantMessage, used_memories: usedMemories } };
    // Only a full window means older messages exist that the summary may need to absorb.
    const refreshSummary = () => historyWindow.length === historyWindowSize
      ? refreshConversationSummary({
        conversationId: conversation.id,
        userId,
        nickname: profile.nickname,
        previous: conversationSummary,
        windowStartsAt: historyWindow[0].created_at,
        requestId: response.locals.requestId,
      })
      : Promise.resolve();
    if (streamStarted) {
      // The saved message is authoritative: it replaces anything streamed so far.
      writeStreamEvent('done', result);
      // The browser stops reading at "done", so the summary is refreshed before the
      // response ends (serverless functions can freeze once it does) without delaying the reply.
      await refreshSummary();
      return response.end();
    }
    await refreshSummary();
    return response.status(200).json(result);
  } catch (error) {
    if (isCancelledReplyError(error)) {
      // The parent stopped this reply and their message is gone, so it is not saved.
      logEvent('chat_reply_discarded_after_cancel', response.locals.requestId);
      if (streamStarted) return response.end();
      return sendError(response, 409, 'This message was stopped.');
    }
    if (parentMessage && !responseSaved) {
      try {
        await markChatRequest(parentMessage.id, 'failed');
      } catch {
        logEvent('chat_failure_status_update_failed', response.locals.requestId);
      }
    }
    Sentry.captureException(error, { tags: { event: 'chat_request_failed', requestId: response.locals.requestId } });
    logEvent('chat_request_failed', response.locals.requestId, chatFailureDetails(error, failureSecrets));
    const overloaded = isTransientGeminiError(error);
    const failureMessage = overloaded
      ? 'Cache is very busy right now. Your message is still here. Try again in a minute.'
      : 'Cache couldn’t reply just now. Your message is still here. Try again.';
    if (streamStarted) {
      writeStreamEvent('error', { error: failureMessage, requestId: response.locals.requestId });
      return response.end();
    }
    return sendError(response, overloaded ? 503 : 500, failureMessage);
  }
  });
}

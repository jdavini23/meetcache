import type express from 'express';
import * as Sentry from '@sentry/node';
import { cancelBillingPaidBy } from '../billing.js';
import { findHouseholdId } from '../household.js';
import { guideColumns, serializeGuide } from './guides.js';
import { getAuthenticatedUser, logEvent, sendError, uuidPattern } from '../http.js';

// Client-reported product events. Funnel steps that already live in source tables
// (signup, invite, account, profile, messages, memories) are derived in SQL instead.
const clientProductEvents = ['app_session_started', 'memory_manager_opened', 'memory_use_disclosure_opened'] as const;
import type { AppContext } from '../types.js';

export function registerAccountRoutes(app: express.Express, { supabase, billing }: AppContext) {
  app.post('/api/product-events', async (request, response) => {
    const eventName = request.body?.eventName;
    const subjectId = request.body?.subjectId;
    const clientEventId = request.body?.clientEventId;
    if (!clientProductEvents.includes(eventName) || !uuidPattern.test(subjectId) || !uuidPattern.test(clientEventId)) {
      return sendError(response, 400, 'That product event is not supported.');
    }
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;

    try {
      const { error } = await supabase.from('product_events').insert({
        user_id: authenticated.user.id,
        event_name: eventName,
        subject_id: subjectId,
        client_event_id: clientEventId,
      });
      // A retried beacon reuses its client event ID; the unique index makes it a no-op.
      if (error && error.code !== '23505') throw error;
      return response.status(204).send();
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'product_event_failed' } });
      logEvent('product_event_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache could not record that event.');
    }
  });

  app.get('/api/account/export', async (request, response) => {
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;

    try {
      const userId = authenticated.user.id;
      // The child profile and memories are shared with a partner; chats and suggestions are the user's own.
      const householdId = await findHouseholdId(supabase, userId);
      const noRows = Promise.resolve({ data: null, error: null });
      const [profileResult, conversationsResult, messagesResult, memoriesResult, suggestionsResult, memoryUsesResult, productEventsResult, summariesResult, guidesResult] = await Promise.all([
        householdId ? supabase.from('child_profiles').select().eq('household_id', householdId).maybeSingle() : noRows,
        supabase.from('conversations').select().eq('user_id', userId).order('created_at'),
        supabase.from('messages').select().eq('user_id', userId).order('created_at'),
        householdId
          ? supabase.from('child_memories').select('*, child_profiles!inner(household_id)').eq('child_profiles.household_id', householdId).order('created_at')
          : noRows,
        supabase.from('memory_suggestions').select().eq('user_id', userId).order('created_at'),
        supabase.from('memory_message_uses').select().eq('user_id', userId).order('created_at'),
        supabase.from('product_events').select().eq('user_id', userId).order('created_at'),
        supabase.from('conversation_summaries').select().eq('user_id', userId),
        // Care guides belong to the family; links are never exported (only their hashes are stored).
        householdId ? supabase.from('care_guides').select(guideColumns).eq('household_id', householdId).order('created_at') : noRows,
      ]);
      if (profileResult.error || conversationsResult.error || messagesResult.error || memoriesResult.error || suggestionsResult.error || memoryUsesResult.error || productEventsResult.error || summariesResult.error || guidesResult.error) {
        throw profileResult.error ?? conversationsResult.error ?? messagesResult.error ?? memoriesResult.error ?? suggestionsResult.error ?? memoryUsesResult.error ?? productEventsResult.error ?? summariesResult.error ?? guidesResult.error;
      }

      const exportData = {
        format: 'cache-data-export-v1',
        exportedAt: new Date().toISOString(),
        profile: profileResult.data,
        conversations: conversationsResult.data ?? [],
        messages: messagesResult.data ?? [],
        memories: (memoriesResult.data ?? []).map(({ child_profiles: _profile, user_id: addedBy, ...memory }: Record<string, unknown>) => ({ ...memory, added_by_me: addedBy === userId })),
        memorySuggestions: suggestionsResult.data ?? [],
        memoryUses: memoryUsesResult.data ?? [],
        conversationSummaries: summariesResult.data ?? [],
        productEvents: productEventsResult.data ?? [],
        careGuides: (guidesResult.data ?? []).map((guide: Parameters<typeof serializeGuide>[0]) => serializeGuide(guide, userId)),
      };
      logEvent('account_exported', response.locals.requestId);
      response.attachment('cache-data-export.json');
      return response.status(200).json(exportData);
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'account_export_failed' } });
      logEvent('account_export_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache could not prepare your export right now.');
    }
  });

  app.delete('/api/account', async (request, response) => {
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;

    try {
      // Stop charging the leaving parent's card before their account goes away.
      if (billing) await cancelBillingPaidBy(supabase, billing.stripe, authenticated.user.id);
      const { error: revokeError } = await supabase.auth.admin.signOut(authenticated.token, 'global');
      if (revokeError) throw revokeError;
      const { error: deleteError } = await supabase.auth.admin.deleteUser(authenticated.user.id);
      if (deleteError) throw deleteError;
      logEvent('account_deleted', response.locals.requestId);
      return response.status(204).send();
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'account_delete_failed' } });
      logEvent('account_delete_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache could not delete your account right now.');
    }
  });
}

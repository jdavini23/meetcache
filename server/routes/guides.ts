import type express from 'express';
import { createHash } from 'node:crypto';
import * as Sentry from '@sentry/node';
import { databaseErrorCode } from '../errors.js';
import { createInviteToken, findHouseholdId, hashInviteToken, inviteTokenPattern } from '../household.js';
import { getAuthenticatedUser, logEvent, sendError, uuidPattern } from '../http.js';
import type { AppContext } from '../types.js';
import { DEFAULT_APP_URL } from '../config.js';

// Care guides: a parent shares a one-page, no-login guide to their child with a
// grandparent, sitter or teacher. Parents manage guides here; recipients read
// them through GET /api/g/:token.

export const guideBasicsKeys = ['emergency_contacts', 'allergies', 'medications', 'doctor', 'house_rules'] as const;
const profileFields = ['routines', 'challenges', 'parent_notes'] as const;
const durations: Record<string, number | null> = { day: 24 * 60 * 60 * 1000, week: 7 * 24 * 60 * 60 * 1000, never: null };

const guideErrors: Record<string, [number, string]> = {
  invalid_guide: [400, 'Check the guide and try again.'],
  memory_not_found: [400, 'One of those memories was removed. Reload and try again.'],
  household_not_found: [409, 'Set up your child’s profile before sharing a guide.'],
  guide_limit_reached: [429, 'You’ve shared several guides today. Try again tomorrow.'],
  guide_not_found: [404, 'That guide was not found.'],
  guide_revoked: [409, 'This guide is turned off. Share a new one instead.'],
  guide_expired: [409, 'This guide has expired. Share a new one instead.'],
};

const unavailableMessage = 'This guide is no longer shared.';

type GuideItemInput = { memory_id: string; display_text: string } | { profile_field: string; display_text: string };

type GuideRow = {
  id: string;
  user_id: string | null;
  recipient_label: string;
  sender_name: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  basics: Record<string, string>;
  open_count: number;
  last_opened_at: string | null;
  created_at: string;
  updated_at: string;
  care_guide_items?: { memory_id: string | null; profile_field: string | null; section: string; display_text: string; position: number }[];
};

export const guideColumns = 'id, user_id, recipient_label, sender_name, expires_at, revoked_at, basics, open_count, last_opened_at, created_at, updated_at, care_guide_items(memory_id, profile_field, section, display_text, position)';

export function serializeGuide(guide: GuideRow, userId: string) {
  const items = [...(guide.care_guide_items ?? [])].sort((a, b) => a.position - b.position)
    .map(({ memory_id, profile_field, section, display_text }) => ({ memory_id, profile_field, section, display_text }));
  return {
    id: guide.id,
    recipient_label: guide.recipient_label,
    sender_name: guide.sender_name,
    expires_at: guide.expires_at,
    revoked_at: guide.revoked_at,
    basics: guide.basics ?? {},
    open_count: guide.open_count,
    last_opened_at: guide.last_opened_at,
    created_at: guide.created_at,
    updated_at: guide.updated_at,
    created_by_me: guide.user_id === userId,
    items,
  };
}

function text(value: unknown, maxLength: number): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string' || value.length > maxLength) throw new Error('invalid');
  return value.trim();
}

// Validates the parent's request body. Fields left out stay unchanged on edit.
export function parseGuideInput(body: any, { requireAll }: { requireAll: boolean }) {
  try {
    const recipientLabel = text(body?.recipientLabel, 80);
    if (requireAll && !recipientLabel) return null;
    if (recipientLabel !== undefined && !recipientLabel) return null;
    const senderName = text(body?.senderName, 60);

    let basics: Record<string, string> | undefined;
    if (body?.basics !== undefined || requireAll) {
      const raw = body?.basics ?? {};
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
      basics = {};
      for (const [key, value] of Object.entries(raw)) {
        if (!(guideBasicsKeys as readonly string[]).includes(key)) return null;
        const cleaned = text(value, 1000);
        if (cleaned) basics[key] = cleaned;
      }
    }

    let items: GuideItemInput[] | undefined;
    if (body?.items !== undefined || requireAll) {
      const raw = body?.items ?? [];
      if (!Array.isArray(raw) || raw.length > 60) return null;
      items = [];
      for (const item of raw) {
        const displayText = text(item?.text, 2000);
        if (!displayText) return null;
        if (typeof item?.memoryId === 'string' && item.profileField === undefined) {
          if (!uuidPattern.test(item.memoryId)) return null;
          items.push({ memory_id: item.memoryId, display_text: displayText });
        } else if (typeof item?.profileField === 'string' && item.memoryId === undefined) {
          if (!(profileFields as readonly string[]).includes(item.profileField)) return null;
          items.push({ profile_field: item.profileField, display_text: displayText });
        } else {
          return null;
        }
      }
    }

    let expiresAt: string | null | undefined;
    if (body?.duration !== undefined || requireAll) {
      const duration = body?.duration ?? 'day';
      if (typeof duration !== 'string' || !(duration in durations)) return null;
      const milliseconds = durations[duration];
      expiresAt = milliseconds === null ? null : new Date(Date.now() + milliseconds).toISOString();
    }

    return { recipientLabel, senderName, basics, items, expiresAt };
  } catch {
    return null;
  }
}

function clientIp(request: express.Request) {
  const forwarded = request.header('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || request.socket.remoteAddress || 'unknown';
}

function guideUrl(appUrl: string | undefined, token: string) {
  return `${(appUrl ?? DEFAULT_APP_URL).replace(/\/$/, '')}/g/${token}`;
}

export function registerGuidesRoutes(app: express.Express, { supabase, waitlistAlert }: AppContext) {
  const loadGuide = async (guideId: string, householdId: string, userId: string) => {
    const { data, error } = await supabase.from('care_guides').select(guideColumns).eq('id', guideId).eq('household_id', householdId).maybeSingle();
    if (error) throw error;
    return data ? serializeGuide(data, userId) : null;
  };

  app.get('/api/guides', async (request, response) => {
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;
    const userId = authenticated.user.id;

    try {
      const householdId = await findHouseholdId(supabase, userId);
      if (!householdId) return response.status(200).json({ guides: [] });
      const { data, error } = await supabase.from('care_guides').select(guideColumns).eq('household_id', householdId).order('created_at', { ascending: false });
      if (error) throw error;
      return response.status(200).json({ guides: (data ?? []).map((guide: GuideRow) => serializeGuide(guide, userId)) });
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'guides_load_failed' } });
      logEvent('guides_load_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache could not load your guides right now.');
    }
  });

  app.post('/api/guides', async (request, response) => {
    const input = parseGuideInput(request.body, { requireAll: true });
    if (!input) return sendError(response, 400, guideErrors.invalid_guide[1], 'invalid_guide');
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;
    const userId = authenticated.user.id;
    const { token, tokenHash } = createInviteToken();

    try {
      const { data: guideId, error } = await supabase.rpc('create_care_guide', {
        p_user_id: userId,
        p_token_hash: tokenHash,
        p_recipient_label: input.recipientLabel,
        p_sender_name: input.senderName ?? null,
        p_expires_at: input.expiresAt ?? null,
        p_basics: input.basics ?? {},
        p_items: input.items ?? [],
      });
      const code = databaseErrorCode(error, Object.keys(guideErrors));
      if (code) return sendError(response, guideErrors[code][0], guideErrors[code][1], code);
      if (error || !guideId) throw error ?? new Error('The guide was not created.');

      const householdId = await findHouseholdId(supabase, userId);
      const guide = householdId ? await loadGuide(guideId, householdId, userId) : null;
      logEvent('guide_shared', response.locals.requestId, { items: input.items?.length ?? 0 });
      // The link is shown once; only its hash is stored.
      return response.status(201).json({ guide, guideUrl: guideUrl(waitlistAlert.appUrl, token) });
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'guide_create_failed' } });
      logEvent('guide_create_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache could not share the guide right now.');
    }
  });

  app.patch('/api/guides/:id', async (request, response) => {
    const guideId = request.params.id;
    if (!uuidPattern.test(guideId)) return sendError(response, 404, guideErrors.guide_not_found[1], 'guide_not_found');
    const revoke = request.body?.revoked === true;
    const input = revoke ? null : parseGuideInput(request.body, { requireAll: false });
    if (!revoke && !input) return sendError(response, 400, guideErrors.invalid_guide[1], 'invalid_guide');
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;
    const userId = authenticated.user.id;

    try {
      const { error } = await supabase.rpc('update_care_guide', {
        p_user_id: userId,
        p_guide_id: guideId,
        p_recipient_label: input?.recipientLabel ?? null,
        p_sender_name: input?.senderName === undefined ? null : input.senderName ?? '',
        p_basics: input?.basics ?? null,
        p_items: input?.items ?? null,
        p_set_expiry: input?.expiresAt !== undefined,
        p_expires_at: input?.expiresAt ?? null,
        p_revoke: revoke,
      });
      const code = databaseErrorCode(error, Object.keys(guideErrors));
      if (code) return sendError(response, guideErrors[code][0], guideErrors[code][1], code);
      if (error) throw error;

      const householdId = await findHouseholdId(supabase, userId);
      const guide = householdId ? await loadGuide(guideId, householdId, userId) : null;
      logEvent(revoke ? 'guide_revoked' : 'guide_updated', response.locals.requestId);
      return response.status(200).json({ guide });
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'guide_update_failed' } });
      logEvent('guide_update_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache could not update the guide right now.');
    }
  });

  // Replaces a lost link. The old link stops working at once.
  app.post('/api/guides/:id/link', async (request, response) => {
    const guideId = request.params.id;
    if (!uuidPattern.test(guideId)) return sendError(response, 404, guideErrors.guide_not_found[1], 'guide_not_found');
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;
    const userId = authenticated.user.id;
    const { token, tokenHash } = createInviteToken();

    try {
      const { error } = await supabase.rpc('rotate_care_guide_link', { p_user_id: userId, p_guide_id: guideId, p_token_hash: tokenHash });
      const code = databaseErrorCode(error, Object.keys(guideErrors));
      if (code) return sendError(response, guideErrors[code][0], guideErrors[code][1], code);
      if (error) throw error;

      const householdId = await findHouseholdId(supabase, userId);
      const guide = householdId ? await loadGuide(guideId, householdId, userId) : null;
      logEvent('guide_link_rotated', response.locals.requestId);
      return response.status(201).json({ guide, guideUrl: guideUrl(waitlistAlert.appUrl, token) });
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'guide_link_rotate_failed' } });
      logEvent('guide_link_rotate_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache could not make a new link right now.');
    }
  });

  // The recipient's view. No login: the token is the credential, so every
  // response is uncached, unindexed and sends no referrer.
  app.get('/api/g/:token', async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Robots-Tag', 'noindex, nofollow');
    response.setHeader('Referrer-Policy', 'no-referrer');
    const token = request.params.token;
    if (!inviteTokenPattern.test(token)) return sendError(response, 404, unavailableMessage, 'guide_unavailable');
    const tokenHash = hashInviteToken(token);
    const ipHash = createHash('sha256').update(clientIp(request)).digest('hex').slice(0, 32);

    try {
      const [tokenLimit, ipLimit] = await Promise.all([
        supabase.rpc('consume_guide_rate_limit', { p_key: `token:${tokenHash.slice(0, 32)}`, p_max_requests: 60, p_window_seconds: 3600 }),
        supabase.rpc('consume_guide_rate_limit', { p_key: `ip:${ipHash}`, p_max_requests: 120, p_window_seconds: 3600 }),
      ]);
      if (tokenLimit.error) throw tokenLimit.error;
      if (ipLimit.error) throw ipLimit.error;
      if (!tokenLimit.data || !ipLimit.data) {
        response.setHeader('Retry-After', '3600');
        return sendError(response, 429, 'This guide has been opened a lot in the last hour. Try again later.', 'rate_limited');
      }

      const { data, error } = await supabase.rpc('open_care_guide', { p_token_hash: tokenHash });
      if (error) throw error;
      if (!data) return sendError(response, 404, unavailableMessage, 'guide_unavailable');
      logEvent('guide_opened', response.locals.requestId);
      return response.status(200).json({ guide: data });
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'guide_open_failed' } });
      logEvent('guide_open_failed', response.locals.requestId);
      return sendError(response, 500, 'This guide could not load right now. Try again in a minute.');
    }
  });
}

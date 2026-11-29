import type express from 'express';
import * as Sentry from '@sentry/node';
import { secretsMatch } from '../errors.js';
import { waitlistAlertEmail, waitlistInviteEmail } from '../email.js';
import { logEvent, optionalText, sendError } from '../http.js';
import type { AppContext } from '../types.js';

export function registerWebhooksRoutes(app: express.Express, { supabase, waitlistAlert }: AppContext) {
  // Called by the Supabase waitlist trigger (pg_net) after each signup.
  app.post('/api/webhooks/waitlist-signup', async (request, response) => {
    const requestId = response.locals.requestId;
    const { secret, resendApiKey, to, from = 'Cache <onboarding@resend.dev>', fetchImpl = fetch } = waitlistAlert;
    if (!secret || !resendApiKey || !to) return sendError(response, 503, 'Waitlist alerts are not configured.');
    if (!secretsMatch(request.header('x-waitlist-alert-secret'), secret)) return sendError(response, 401, 'Invalid webhook secret.');

    const email = optionalText(request.body?.email, 320);
    if (!email || !email.includes('@')) return sendError(response, 400, 'A signup email is required.');

    let total: number | null = null;
    try {
      const { count, error } = await supabase.from('waitlist').select('id', { count: 'exact', head: true });
      if (!error && typeof count === 'number') total = count;
    } catch {
      // The count is a nice-to-have; never block the alert on it.
    }

    const message = waitlistAlertEmail({
      email,
      source: optionalText(request.body?.source, 40),
      utmSource: optionalText(request.body?.utm_source, 100),
      utmMedium: optionalText(request.body?.utm_medium, 100),
      utmCampaign: optionalText(request.body?.utm_campaign, 100),
      total,
    });

    try {
      const resendResponse = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `waitlist-signup-${email}`,
        },
        body: JSON.stringify({ from, to: [to], subject: message.subject, text: message.text }),
      });
      if (!resendResponse.ok) throw new Error(`Resend responded with ${resendResponse.status}`);
      logEvent('waitlist_alert_sent', requestId);
      return response.status(202).json({ status: 'sent' });
    } catch (error) {
      logEvent('waitlist_alert_failed', requestId);
      Sentry.captureException(error, { tags: { event: 'waitlist_alert_failed' } });
      return sendError(response, 502, 'Could not send the waitlist alert.');
    }
  });

  // Called by the Supabase waitlist trigger (pg_net) when access_granted_at is first set.
  app.post('/api/webhooks/waitlist-approved', async (request, response) => {
    const requestId = response.locals.requestId;
    const {
      secret,
      resendApiKey,
      inviteFrom = 'Cache <hello@meetcache.com>',
      inviteReplyTo,
      appUrl = 'https://www.meetcache.com',
      fetchImpl = fetch,
    } = waitlistAlert;
    if (!secret || !resendApiKey) return sendError(response, 503, 'Waitlist invites are not configured.');
    if (!secretsMatch(request.header('x-waitlist-alert-secret'), secret)) return sendError(response, 401, 'Invalid webhook secret.');

    const email = optionalText(request.body?.email, 320)?.toLowerCase();
    if (!email || !email.includes('@')) return sendError(response, 400, 'An approved email is required.');

    const message = waitlistInviteEmail(email, appUrl);
    try {
      const resendResponse = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `waitlist-invite-${email}`,
        },
        body: JSON.stringify({
          from: inviteFrom,
          to: [email],
          subject: message.subject,
          text: message.text,
          html: message.html,
          ...(inviteReplyTo ? { reply_to: inviteReplyTo } : {}),
        }),
      });
      if (!resendResponse.ok) throw new Error(`Resend responded with ${resendResponse.status}`);
    } catch (error) {
      logEvent('waitlist_invite_failed', requestId);
      Sentry.captureException(error, { tags: { event: 'waitlist_invite_failed' } });
      return sendError(response, 502, 'Could not send the waitlist invite.');
    }

    try {
      const { error } = await supabase.from('waitlist').update({ invite_sent_at: new Date().toISOString() }).eq('email', email);
      if (error) throw error;
    } catch (error) {
      // The invite went out; failing to record it should not report the send as failed.
      Sentry.captureException(error, { tags: { event: 'waitlist_invite_record_failed' } });
    }
    logEvent('waitlist_invite_sent', requestId);
    return response.status(202).json({ status: 'sent' });
  });
}

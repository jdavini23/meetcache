import type express from 'express';
import * as Sentry from '@sentry/node';
import { getAuthenticatedUser, logEvent, optionalText, sendError } from '../http.js';
import type { AppContext } from '../types.js';

// Founder admin API behind /admin. Every route checks the signed-in user's email
// against ADMIN_EMAILS and answers 404 to anyone else, so the page's existence
// isn't advertised. The data comes from service-role-only SQL functions
// (20261214120000_add_admin_backend.sql) that return counts and dates, never chat
// or memory content.

async function requireAdmin(request: express.Request, response: express.Response, { supabase, adminEmails }: AppContext) {
  if (adminEmails.length === 0) {
    sendError(response, 404, 'Not found.');
    return null;
  }
  const authenticated = await getAuthenticatedUser(request, response, supabase);
  if (!authenticated) return null;
  const email = authenticated.user.email?.toLowerCase();
  // A confirmed email only: an unconfirmed account could carry any address.
  if (!email || !authenticated.user.email_confirmed_at || !adminEmails.includes(email)) {
    logEvent('admin_denied', response.locals.requestId);
    sendError(response, 404, 'Not found.');
    return null;
  }
  return email;
}

function adminFailure(response: express.Response, event: string, error: unknown) {
  Sentry.captureException(error, { tags: { event } });
  logEvent(event, response.locals.requestId);
  return sendError(response, 500, 'The admin data could not be loaded.');
}

function lookupEmail(value: unknown) {
  const email = optionalText(value, 320)?.toLowerCase();
  return email && email.includes('@') ? email : null;
}

export function registerAdminRoutes(app: express.Express, context: AppContext) {
  const { supabase, billing, dailyLimitMax } = context;

  app.use('/api/admin', (_request, response, next) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/admin/overview', async (request, response) => {
    const adminEmail = await requireAdmin(request, response, context);
    if (!adminEmail) return;
    try {
      const [funnel, waitlist] = await Promise.all([
        supabase.rpc('admin_funnel'),
        supabase.rpc('admin_waitlist', { p_limit: 500 }),
      ]);
      if (funnel.error) throw funnel.error;
      if (waitlist.error) throw waitlist.error;
      return response.json({ adminEmail, funnel: funnel.data ?? {}, waitlist: waitlist.data ?? [] });
    } catch (error) {
      return adminFailure(response, 'admin_overview_failed', error);
    }
  });

  app.post('/api/admin/waitlist/grant', async (request, response) => {
    const adminEmail = await requireAdmin(request, response, context);
    if (!adminEmail) return;
    const email = lookupEmail(request.body?.email);
    if (!email) return sendError(response, 400, 'A waitlist email is required.');
    try {
      const { data, error } = await supabase.rpc('admin_grant_waitlist_access', { p_admin_email: adminEmail, p_email: email });
      if (error) throw error;
      if (data === 'not_found') return sendError(response, 404, 'That email is not on the waitlist.', 'not_found');
      logEvent('admin_waitlist_granted', response.locals.requestId, { alreadyGranted: data === 'already_granted' });
      // Setting access_granted_at fires the invite email from the database trigger.
      return response.json({ status: data });
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'admin_grant_failed' } });
      logEvent('admin_grant_failed', response.locals.requestId);
      return sendError(response, 500, 'Access could not be granted.');
    }
  });

  app.get('/api/admin/family', async (request, response) => {
    const adminEmail = await requireAdmin(request, response, context);
    if (!adminEmail) return;
    const email = lookupEmail(request.query.email);
    if (!email) return sendError(response, 400, 'Search by a full email address.');
    try {
      const { data, error } = await supabase.rpc('admin_family_lookup', { p_admin_email: adminEmail, p_email: email });
      if (error) throw error;
      if (!data?.waitlist && !data?.account) return sendError(response, 404, 'No waitlist entry or account has that email.', 'not_found');
      return response.json({ family: data });
    } catch (error) {
      return adminFailure(response, 'admin_family_failed', error);
    }
  });

  app.get('/api/admin/usage', async (request, response) => {
    const adminEmail = await requireAdmin(request, response, context);
    if (!adminEmail) return;
    const days = Math.min(Math.max(Number.parseInt(String(request.query.days ?? '14'), 10) || 14, 1), 90);
    const includeInternal = request.query.includeInternal === 'true';
    // The cap a free family hits today. With billing off every family gets dailyLimitMax.
    const dailyCap = billing ? Math.min(billing.freeDailyLimit, dailyLimitMax) : dailyLimitMax;
    try {
      const { data, error } = await supabase.rpc('admin_chat_usage', { p_days: days, p_daily_cap: dailyCap, p_include_internal: includeInternal });
      if (error) throw error;
      return response.json({ usage: data });
    } catch (error) {
      return adminFailure(response, 'admin_usage_failed', error);
    }
  });
}

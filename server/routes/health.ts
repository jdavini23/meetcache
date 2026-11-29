import type express from 'express';
import * as Sentry from '@sentry/node';
import { logEvent, sendError } from '../http.js';
import type { AppContext } from '../types.js';

export function registerHealthRoutes(app: express.Express, { supabase }: AppContext) {
  app.get('/healthz', (_request, response) => response.status(200).json({ status: 'ok' }));

  app.get('/readyz', async (_request, response) => {
    try {
      const { error } = await supabase.from('child_profiles').select('id').limit(1);
      if (error) throw error;
      return response.status(200).json({ status: 'ready' });
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'readiness_failed' } });
      logEvent('readiness_failed', response.locals.requestId);
      return sendError(response, 503, 'Cache is not ready.');
    }
  });
}

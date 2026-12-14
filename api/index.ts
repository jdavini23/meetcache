// Vercel serverless entry. Wraps the same Express app that server.ts runs locally.
// Env vars come from the Vercel project settings, not .env.local.
import type { IncomingMessage, ServerResponse } from 'node:http';
import * as Sentry from '@sentry/node';
import { appOptionsFromEnv, createApp, initServerSentry } from '../server.js';

// Initialize before the rest of the app is built.
const sentryEnabled = initServerSentry();

const app = createApp(appOptionsFromEnv());

// Serverless instances can freeze as soon as the response ends, dropping queued
// Sentry events. Flush them before the response is finished.
export default function handler(request: IncomingMessage, response: ServerResponse) {
  if (sentryEnabled) {
    const end = response.end.bind(response) as (...args: unknown[]) => ServerResponse;
    response.end = ((...args: unknown[]) => {
      Sentry.flush(2000).catch(() => undefined).finally(() => end(...args));
      return response;
    }) as ServerResponse['end'];
  }
  return app(request as never, response as never);
}

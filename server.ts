import dotenv from 'dotenv';
import express from 'express';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { geminiThinkingLevelFromEnv, initServerSentry, positiveInteger, required, waitlistAlertFromEnv } from './server/config.js';
import { logEvent } from './server/http.js';
import { billingFromEnv } from './server/billing.js';
import { registerAccountRoutes } from './server/routes/account.js';
import { registerBillingRoutes } from './server/routes/billing.js';
import { registerChatRoutes } from './server/routes/chat.js';
import { registerGuidesRoutes } from './server/routes/guides.js';
import { registerHealthRoutes } from './server/routes/health.js';
import { registerHouseholdRoutes } from './server/routes/household.js';
import { registerMemoriesRoutes } from './server/routes/memories.js';
import { registerWebhooksRoutes } from './server/routes/webhooks.js';
import type { AppDependencies } from './server/types.js';

// Public surface used by the Vercel function (api/index.ts) and the tests.
export { geminiThinkingLevelFromEnv, initServerSentry, waitlistAlertFromEnv } from './server/config.js';
export { partnerInviteEmail, waitlistAlertEmail, waitlistInviteEmail } from './server/email.js';
export { billingFromEnv } from './server/billing.js';
export { billingReturnBase } from './server/routes/billing.js';
export { FirstResponseTimeoutError, isTransientGeminiError } from './server/errors.js';
export { parseMemorySuggestions } from './server/memory.js';
export { parseGuideInput } from './server/routes/guides.js';
export { isContextSummaryRequest, isSimpleGreeting, isStalePendingRequest, isUrgentSafetyConcern, parseCoachingResponse } from './server/coaching.js';
export { readConversationSummary, summaryPrompt } from './server/summary.js';
export type { WaitlistAlertConfig } from './server/types.js';

export function createApp({
  supabase,
  gemini,
  geminiModel,
  geminiFallbackModel,
  geminiThinkingLevel = ThinkingLevel.LOW,
  generationRetryDelaysMs = [1000, 2000],
  rateLimitMax = 10,
  rateLimitWindowSeconds = 60,
  dailyLimitMax = 100,
  staleRequestSeconds = 90,
  // Keep below the Vercel function limit (60s) so a slow reply fails cleanly
  // and is marked failed instead of being killed mid-request.
  generationTimeoutSeconds = 45,
  firstResponseTimeoutSeconds = 15,
  waitlistAlert = {},
  billing,
}: AppDependencies) {
  const context = {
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
    waitlistAlert,
    billing,
  };
  const app = express();
  // Don't advertise the framework in every response.
  app.disable('x-powered-by');
  app.use((_request, response, next) => {
    const requestId = randomUUID();
    response.locals.requestId = requestId;
    response.setHeader('X-Request-ID', requestId);
    next();
  });
  // Stripe signs the exact bytes it sends, so its webhook gets the raw body.
  app.use('/api/webhooks/stripe', express.raw({ type: '*/*', limit: '1mb' }));
  // A care guide can carry up to 60 reworded items, so it gets a larger body limit.
  app.use('/api/guides', express.json({ limit: '256kb' }));
  app.use(express.json({ limit: '20kb' }));

  registerHealthRoutes(app, context);
  registerWebhooksRoutes(app, context);
  registerMemoriesRoutes(app, context);
  registerAccountRoutes(app, context);
  registerHouseholdRoutes(app, context);
  registerBillingRoutes(app, context);
  registerGuidesRoutes(app, context);
  registerChatRoutes(app, context);

  return app;
}

function startServer() {
  dotenv.config();
  dotenv.config({ path: '.env.local', override: true });
  const supabaseUrl = required('SUPABASE_URL');
  const serviceRoleKey = required('SUPABASE_SERVICE_ROLE_KEY');
  const geminiApiKey = required('GEMINI_API_KEY');
  const geminiModel = process.env.GEMINI_MODEL || 'gemini-3.6-flash';
  const geminiFallbackModel = process.env.GEMINI_FALLBACK_MODEL || undefined;
  const geminiThinkingLevel = geminiThinkingLevelFromEnv(process.env.GEMINI_THINKING_LEVEL);
  const rateLimitMax = positiveInteger(process.env.CHAT_RATE_LIMIT_MAX, 10);
  const rateLimitWindowSeconds = positiveInteger(process.env.CHAT_RATE_LIMIT_WINDOW_SECONDS, 60);
  const dailyLimitMax = positiveInteger(process.env.CHAT_DAILY_LIMIT_MAX, 100);
  const staleRequestSeconds = positiveInteger(process.env.CHAT_REQUEST_STALE_SECONDS, 90);
  const generationTimeoutSeconds = positiveInteger(process.env.CHAT_GENERATION_TIMEOUT_SECONDS, 45);
  const firstResponseTimeoutSeconds = positiveInteger(process.env.CHAT_FIRST_RESPONSE_TIMEOUT_SECONDS, 15);
  initServerSentry();
  const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const gemini = new GoogleGenAI({ apiKey: geminiApiKey });
  const app = createApp({
    supabase,
    gemini,
    geminiModel,
    geminiFallbackModel,
    geminiThinkingLevel,
    rateLimitMax,
    rateLimitWindowSeconds,
    dailyLimitMax,
    staleRequestSeconds,
    generationTimeoutSeconds,
    firstResponseTimeoutSeconds,
    waitlistAlert: waitlistAlertFromEnv(),
    billing: billingFromEnv(),
  });
  const port = Number(process.env.PORT ?? 3000);

  if (process.env.NODE_ENV === 'production') {
  const distPath = path.resolve(process.cwd(), 'dist');
  // extensions: serves each prerendered page (dist/privacy.html, dist/toddler-bedtime.html) at its clean path.
  app.use(express.static(distPath, { extensions: ['html'] }));
  app.get('*', (_request, response) => response.sendFile(path.join(distPath, 'index.html')));
  }

  app.listen(port, () => logEvent('server_started', 'startup', { port }));
}

if (!process.env.VITEST && !process.env.VERCEL) startServer();

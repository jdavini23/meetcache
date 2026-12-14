import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI } from '@google/genai';
import { billingFromEnv } from './billing.js';
import { adminEmailsFromEnv, geminiThinkingLevelFromEnv, positiveInteger, required, waitlistAlertFromEnv } from './config.js';
import type { AppDependencies } from './types.js';

// Turns environment variables into createApp options. Shared by the local server
// (server.ts) and the Vercel function (api/index.ts) so they can't drift apart.
export function appOptionsFromEnv(env: NodeJS.ProcessEnv = process.env): AppDependencies {
  const requireEnv = (name: string) => required(name, env);
  return {
    supabase: createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
    gemini: new GoogleGenAI({ apiKey: requireEnv('GEMINI_API_KEY') }),
    geminiModel: env.GEMINI_MODEL || 'gemini-3.6-flash',
    geminiFallbackModel: env.GEMINI_FALLBACK_MODEL || undefined,
    geminiThinkingLevel: geminiThinkingLevelFromEnv(env.GEMINI_THINKING_LEVEL),
    rateLimitMax: positiveInteger(env.CHAT_RATE_LIMIT_MAX, 10),
    rateLimitWindowSeconds: positiveInteger(env.CHAT_RATE_LIMIT_WINDOW_SECONDS, 60),
    dailyLimitMax: positiveInteger(env.CHAT_DAILY_LIMIT_MAX, 100),
    staleRequestSeconds: positiveInteger(env.CHAT_REQUEST_STALE_SECONDS, 90),
    generationTimeoutSeconds: positiveInteger(env.CHAT_GENERATION_TIMEOUT_SECONDS, 45),
    firstResponseTimeoutSeconds: positiveInteger(env.CHAT_FIRST_RESPONSE_TIMEOUT_SECONDS, 15),
    waitlistAlert: waitlistAlertFromEnv(env),
    billing: billingFromEnv(env),
    adminEmails: adminEmailsFromEnv(env.ADMIN_EMAILS),
  };
}

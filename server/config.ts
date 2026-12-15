import * as Sentry from '@sentry/node';
import { ThinkingLevel } from '@google/genai';
import type { WaitlistAlertConfig } from './types.js';

// Defaults used when APP_URL or WAITLIST_INVITE_FROM are not set.
export const DEFAULT_APP_URL = 'https://www.meetcache.com';
export const DEFAULT_INVITE_FROM = 'Cache <hello@meetcache.com>';

export const required = (name: string, env: NodeJS.ProcessEnv = process.env) => {
  const value = env[name];
  if (!value) throw new Error(`${name} must be configured.`);
  return value;
};

export function positiveInteger(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

// GEMINI_THINKING_LEVEL (minimal, low, medium or high) sets how much Gemini
// thinks before a chat reply. Less thinking starts the reply sooner. Anything
// else keeps the default, low.
export function geminiThinkingLevelFromEnv(value: string | undefined): ThinkingLevel {
  switch (value?.trim().toLowerCase()) {
    case 'minimal': return ThinkingLevel.MINIMAL;
    case 'medium': return ThinkingLevel.MEDIUM;
    case 'high': return ThinkingLevel.HIGH;
    default: return ThinkingLevel.LOW;
  }
}

// Shared by the local server and the Vercel function. Returns whether Sentry is on.
export function initServerSentry(env: NodeJS.ProcessEnv = process.env) {
  const dsn = env.SENTRY_DSN;
  if (!dsn) return false;
  Sentry.init({
    dsn,
    environment: env.SENTRY_ENVIRONMENT ?? env.VERCEL_ENV ?? env.NODE_ENV ?? 'development',
    sendDefaultPii: false,
    beforeSend(event) {
      if (event.request) {
        event.request.data = undefined;
        event.request.headers = {};
        event.request.cookies = undefined;
        // Care guide tokens are credentials carried in the path.
        if (event.request.url) event.request.url = event.request.url.replace(/\/g\/[^/?#]+/, '/g/[token]');
      }
      if (event.transaction) event.transaction = event.transaction.replace(/\/g\/[^/?#\s]+/, '/g/[token]');
      event.user = undefined;
      return event;
    },
    beforeBreadcrumb(breadcrumb) {
      if (breadcrumb.category === 'http') return null;
      return breadcrumb;
    },
  });
  return true;
}

export function waitlistAlertFromEnv(env: NodeJS.ProcessEnv = process.env): WaitlistAlertConfig {
  return {
    secret: env.WAITLIST_ALERT_SECRET || undefined,
    resendApiKey: env.RESEND_API_KEY || undefined,
    to: env.WAITLIST_ALERT_TO || undefined,
    from: env.WAITLIST_ALERT_FROM || undefined,
    inviteFrom: env.WAITLIST_INVITE_FROM || undefined,
    inviteReplyTo: env.WAITLIST_INVITE_REPLY_TO || undefined,
    appUrl: env.APP_URL || undefined,
  };
}

// ADMIN_EMAILS: comma-separated emails allowed into /admin. Empty turns the admin API off.
export function adminEmailsFromEnv(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.includes('@'));
}

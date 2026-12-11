import type { BeforeSendEvent } from '@vercel/analytics/react';

const KEPT_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign'];

// Magic-link sign-ins land on /app with auth codes in the query string or hash,
// so analytics only ever sees the path plus campaign tags. Guide tokens are
// stripped from the path.
export function redactAnalyticsUrl(event: BeforeSendEvent): BeforeSendEvent {
  const url = new URL(event.url);
  const kept = new URLSearchParams();
  for (const key of KEPT_PARAMS) {
    const value = url.searchParams.get(key);
    if (value) kept.set(key, value.slice(0, 100));
  }
  url.search = kept.toString();
  url.hash = '';
  // Care guide links are credentials; analytics sees only that a guide was opened.
  if (url.pathname.startsWith('/g/')) url.pathname = '/g/[token]';
  return { ...event, url: url.toString() };
}

// Error reports carry the page URL. On /app that can hold a magic-link session
// (access and refresh tokens in the hash), a partner invite token and an email
// address in the query, and a care guide token in the path. Error reports only
// need the path, so everything else is dropped.
export function redactErrorReportUrl(value: string): string {
  try {
    const url = new URL(value);
    url.search = '';
    url.hash = '';
    if (url.pathname.startsWith('/g/')) url.pathname = '/g/[token]';
    return url.toString();
  } catch {
    // Relative or malformed: keep only the path, never a query or fragment.
    return value.split(/[?#]/)[0].replace(/\/g\/[^/]+/, '/g/[token]');
  }
}

import type { BeforeSendEvent } from '@vercel/analytics/react';

const KEPT_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign'];

// Magic-link sign-ins land on /app with auth codes in the query string or hash,
// so analytics only ever sees the path plus campaign tags.
export function redactAnalyticsUrl(event: BeforeSendEvent): BeforeSendEvent {
  const url = new URL(event.url);
  const kept = new URLSearchParams();
  for (const key of KEPT_PARAMS) {
    const value = url.searchParams.get(key);
    if (value) kept.set(key, value.slice(0, 100));
  }
  url.search = kept.toString();
  url.hash = '';
  return { ...event, url: url.toString() };
}

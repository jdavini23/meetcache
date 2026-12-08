import { describe, expect, it } from 'vitest';
import { redactAnalyticsUrl } from './analytics';

describe('redactAnalyticsUrl', () => {
  it('drops auth codes and hashes but keeps campaign tags', () => {
    const event = redactAnalyticsUrl({
      type: 'pageview',
      url: 'https://www.meetcache.com/app?code=secret-code&utm_source=threads&email=a@b.co#access_token=token'
    });
    expect(event.url).toBe('https://www.meetcache.com/app?utm_source=threads');
  });

  it('hides care guide tokens in the path', () => {
    expect(redactAnalyticsUrl({ type: 'pageview', url: `https://www.meetcache.com/g/${'a'.repeat(43)}` }).url).toBe('https://www.meetcache.com/g/[token]');
  });

  it('leaves a plain path unchanged', () => {
    expect(redactAnalyticsUrl({ type: 'pageview', url: 'https://www.meetcache.com/' }).url).toBe('https://www.meetcache.com/');
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import { initMetaPixel, isPixelPage, trackMetaLead } from './metaPixel';

afterEach(() => {
  delete window.fbq;
  delete window._fbq;
  document.head.querySelectorAll('script[src*="fbevents"]').forEach((el) => el.remove());
});

describe('isPixelPage', () => {
  it('allows marketing pages and keeps the app, guides and privacy page out', () => {
    expect(isPixelPage('/')).toBe(true);
    expect(isPixelPage('/instagram')).toBe(true);
    expect(isPixelPage('/tiktok')).toBe(true);
    expect(isPixelPage('/app')).toBe(false);
    expect(isPixelPage('/app/chat')).toBe(false);
    expect(isPixelPage('/g/abc')).toBe(false);
    expect(isPixelPage('/privacy')).toBe(false);
  });
});

describe('initMetaPixel', () => {
  it('does nothing without a pixel id', () => {
    expect(initMetaPixel(undefined, '/')).toBe(false);
    expect(window.fbq).toBeUndefined();
  });

  it('does nothing inside the app', () => {
    expect(initMetaPixel('1234567890', '/app')).toBe(false);
    expect(window.fbq).toBeUndefined();
  });

  it('rejects a malformed id', () => {
    expect(initMetaPixel('abc', '/')).toBe(false);
  });

  it('queues init, PageView and Lead without autoConfig or user data', () => {
    expect(initMetaPixel('1234567890', '/')).toBe(true);
    trackMetaLead();
    expect(window.fbq!.queue).toEqual([
      ['set', 'autoConfig', false, '1234567890'],
      ['init', '1234567890'],
      ['track', 'PageView'],
      ['track', 'Lead', { content_name: 'waitlist' }],
    ]);
    expect(document.head.querySelector('script[src="https://connect.facebook.net/en_US/fbevents.js"]')).not.toBeNull();
  });
});

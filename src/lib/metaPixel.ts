// Meta (Facebook/Instagram) ads measurement. Loads only when VITE_META_PIXEL_ID
// is set, and only on public marketing pages: never inside the app, care guides
// or the privacy page, so Meta never sees anything about a family or child.
// No advanced matching: Meta gets page views and a "Lead" when someone joins
// the waitlist, never the email address.

type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...args: unknown[]) => void; queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown };

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

const EXCLUDED_PREFIXES = ['/app', '/g/', '/privacy'];

export function isPixelPage(pathname: string) {
  const path = pathname.toLowerCase();
  // Same prefix matching as App.tsx's routing, so anything the app renders stays excluded.
  return !EXCLUDED_PREFIXES.some((prefix) => path.startsWith(prefix));
}

export function initMetaPixel(pixelId = import.meta.env.VITE_META_PIXEL_ID as string | undefined, pathname = window.location.pathname) {
  if (!pixelId || !/^\d{5,20}$/.test(pixelId) || !isPixelPage(pathname) || window.fbq) return false;

  // Meta's standard loader, without document.write and with a typed stub.
  const fbq: Fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue!.push(args);
  } as Fbq;
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = '2.0';
  fbq.queue = [];
  window.fbq = fbq;
  window._fbq = fbq;

  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://connect.facebook.net/en_US/fbevents.js';
  document.head.appendChild(script);

  // Stop the pixel from scraping button text and form fields on its own.
  fbq('set', 'autoConfig', false, pixelId);
  fbq('init', pixelId);
  fbq('track', 'PageView');
  return true;
}

// A new waitlist signup. Duplicates and bot (honeypot) submissions don't count.
export function trackMetaLead() {
  window.fbq?.('track', 'Lead', { content_name: 'waitlist' });
}

import { afterEach, describe, expect, it } from 'vitest';
import { applyPageMeta, pageJsonLd, pageMetaFor, PUBLIC_PAGES, sitemapXml } from './seo';
import { INTENT_PAGES } from './intentPages';

describe('pageMetaFor', () => {
  it('uses the www home page as the landing canonical', () => {
    expect(pageMetaFor('/')).toEqual({ canonical: 'https://www.meetcache.com/', noindex: false });
  });

  it('gives the privacy page its own canonical and title', () => {
    expect(pageMetaFor('/privacy')).toMatchObject({ canonical: 'https://www.meetcache.com/privacy', title: 'Privacy policy | Cache, the parenting app', noindex: false });
    expect(pageMetaFor('/privacy').description).toMatch(/download or permanently delete/);
  });

  it('keeps the signed-in app out of the index', () => {
    expect(pageMetaFor('/app').noindex).toBe(true);
    expect(pageMetaFor('/app/settings').noindex).toBe(true);
    expect(pageMetaFor('/apple').noindex).toBe(false);
  });

  it('keeps care guide links out of the index', () => {
    expect(pageMetaFor(`/g/${'a'.repeat(43)}`)).toMatchObject({ canonical: 'https://www.meetcache.com/', noindex: true });
  });
});

describe('intent pages', () => {
  it('gives each guide page its own canonical, title and description within result limits', () => {
    for (const page of INTENT_PAGES) {
      const meta = pageMetaFor(page.path);
      expect(meta).toMatchObject({ canonical: `https://www.meetcache.com${page.path}`, title: page.title, noindex: false });
      expect(page.title.length).toBeLessThanOrEqual(60);
      expect(page.description.length).toBeLessThanOrEqual(160);
      expect(page.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(pageMetaFor('/toddler-bedtime/').canonical).toBe('https://www.meetcache.com/toddler-bedtime');
  });

  it('lists every public page, and only those, in the sitemap', () => {
    const xml = sitemapXml();
    expect(PUBLIC_PAGES.map((page) => page.path)).toEqual(['/', '/privacy', ...INTENT_PAGES.map((page) => page.path)]);
    for (const page of PUBLIC_PAGES) expect(xml).toContain(`<loc>https://www.meetcache.com${page.path}</loc>`);
    expect(xml).not.toContain('/app');
    expect(xml.match(/<lastmod>/g)).toHaveLength(PUBLIC_PAGES.length);
  });

  it('describes guide pages with FAQ and breadcrumb structured data', () => {
    const data = pageJsonLd('/big-emotions') as { '@graph': { '@type': string }[] };
    expect(data['@graph'].map((node) => node['@type'])).toEqual(['WebPage', 'BreadcrumbList', 'FAQPage']);
    expect(pageJsonLd('/app')).toBeNull();
  });

  it('adds the app and the landing FAQ to the home page structured data', () => {
    const data = pageJsonLd('/', [{ question: 'Q?', answer: 'A.' }]) as { '@graph': Record<string, unknown>[] };
    expect(data['@graph'][0]).toMatchObject({ '@type': 'WebApplication', offers: { price: '0' } });
    expect(data['@graph'][1]).toMatchObject({ '@type': 'FAQPage', mainEntity: [{ name: 'Q?', acceptedAnswer: { text: 'A.' } }] });
  });
});

describe('applyPageMeta', () => {
  afterEach(() => {
    document.head.innerHTML = '';
  });

  it('writes one canonical link and toggles the robots tag', () => {
    applyPageMeta('/app');
    applyPageMeta('/app');
    expect(document.head.querySelectorAll('link[rel="canonical"]')).toHaveLength(1);
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow');

    applyPageMeta('/privacy');
    expect(document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href).toBe('https://www.meetcache.com/privacy');
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
  });
});

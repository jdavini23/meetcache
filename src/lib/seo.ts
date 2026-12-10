import { INTENT_PAGES, intentPageFor } from './intentPages';

export const SITE_ORIGIN = 'https://www.meetcache.com';

const PRIVACY_DESCRIPTION =
  'How Cache stores the child context and conversations you share, and how to download or permanently delete your data.';

interface PageMeta {
  canonical: string;
  title?: string;
  description?: string;
  noindex: boolean;
}

export function pageMetaFor(pathname: string): PageMeta {
  if (pathname === '/app' || pathname.startsWith('/app/')) {
    return { canonical: `${SITE_ORIGIN}/app`, title: 'Cache', noindex: true };
  }
  // Care guide links carry their token in the path; never index or canonicalize them.
  if (pathname.startsWith('/g/')) {
    return { canonical: `${SITE_ORIGIN}/`, title: 'Care guide | Cache', noindex: true };
  }
  if (pathname === '/privacy') {
    return { canonical: `${SITE_ORIGIN}/privacy`, title: 'Privacy policy | Cache, the parenting app', description: PRIVACY_DESCRIPTION, noindex: false };
  }
  const intentPage = intentPageFor(pathname);
  if (intentPage) {
    return { canonical: `${SITE_ORIGIN}${intentPage.path}`, title: intentPage.title, description: intentPage.description, noindex: false };
  }
  return { canonical: `${SITE_ORIGIN}/`, noindex: false };
}

/** Every public, indexable page: what the prerender writes and the sitemap lists. */
export const PUBLIC_PAGES: { path: string; lastmod: string }[] = [
  { path: '/', lastmod: '2026-12-10' },
  { path: '/privacy', lastmod: '2026-12-10' },
  ...INTENT_PAGES.map((page) => ({ path: page.path, lastmod: page.updated }))
];

export function sitemapXml(): string {
  const urls = PUBLIC_PAGES.map(
    (page) => `  <url>\n    <loc>${SITE_ORIGIN}${page.path}</loc>\n    <lastmod>${page.lastmod}</lastmod>\n  </url>`
  ).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

function faqPageJsonLd(items: { question: string; answer: string }[]) {
  return {
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer }
    }))
  };
}

/**
 * Extra structured data for a page, added at build time beside the site-wide
 * WebSite/Organization block in index.html (home) or on its own (other pages).
 * homeFaq is the landing FAQ as plain text, passed in by the prerender.
 */
export function pageJsonLd(pathname: string, homeFaq: { question: string; answer: string }[] = []): object | null {
  if (pathname === '/') {
    return {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebApplication',
          '@id': `${SITE_ORIGIN}/#app`,
          name: 'Cache',
          url: `${SITE_ORIGIN}/`,
          description: 'A parenting app for two parents of kids ages 1 to 6. It remembers what works for your child and shares it with your partner.',
          applicationCategory: 'LifestyleApplication',
          operatingSystem: 'Web browser',
          browserRequirements: 'Requires JavaScript.',
          publisher: { '@id': `${SITE_ORIGIN}/#organization` },
          // Free during the beta; update when paid plans go live.
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }
        },
        ...(homeFaq.length ? [{ ...faqPageJsonLd(homeFaq), '@id': `${SITE_ORIGIN}/#faq` }] : [])
      ]
    };
  }
  const page = intentPageFor(pathname);
  if (!page) return null;
  const url = `${SITE_ORIGIN}${page.path}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': url,
        url,
        name: page.title,
        description: page.description,
        dateModified: page.updated,
        isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
        about: { '@id': `${SITE_ORIGIN}/#app` }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Cache', item: `${SITE_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: page.linkLabel, item: url }
        ]
      },
      faqPageJsonLd(page.faq)
    ]
  };
}

function upsert<T extends HTMLElement>(selector: string, create: () => T): T {
  const existing = document.head.querySelector<T>(selector);
  if (existing) return existing;
  const element = create();
  document.head.appendChild(element);
  return element;
}

export function applyPageMeta(pathname: string = window.location.pathname): void {
  const meta = pageMetaFor(pathname);

  const canonical = upsert('link[rel="canonical"]', () => {
    const link = document.createElement('link');
    link.rel = 'canonical';
    return link;
  });
  canonical.href = meta.canonical;

  if (meta.title) document.title = meta.title;
  if (meta.description) {
    document.head.querySelector('meta[name="description"]')?.setAttribute('content', meta.description);
  }

  const existingRobots = document.head.querySelector('meta[name="robots"]');
  if (meta.noindex) {
    const robots = upsert('meta[name="robots"]', () => {
      const tag = document.createElement('meta');
      tag.name = 'robots';
      return tag;
    });
    robots.content = 'noindex, nofollow';
  } else {
    existingRobots?.remove();
  }
}

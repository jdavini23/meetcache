import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import App from './App';
import { FAQ_ITEMS } from './components/FAQ';

export { pageMetaFor, pageJsonLd, PUBLIC_PAGES, sitemapXml } from './lib/seo';

/** The landing FAQ as plain text, for FAQPage structured data. */
export function homeFaqText(): { question: string; answer: string }[] {
  return FAQ_ITEMS.map((item) => ({
    question: item.question,
    answer: renderToStaticMarkup(<>{item.answer}</>)
      .replace(/<[^>]+>/g, '')
      .replace(/&#x27;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
  }));
}

/**
 * Renders a public page to static HTML at build time, so crawlers that do not
 * run JavaScript (and Google's first pass) see the page's real content.
 * The browser still mounts the app with createRoot, which replaces this markup.
 */
export function render(pathname: string): string {
  return renderToString(<App pathname={pathname} />);
}

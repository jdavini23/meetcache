import { renderToString } from 'react-dom/server';
import App from './App';

export { pageMetaFor } from './lib/seo';

/**
 * Renders a public page to static HTML at build time, so crawlers that do not
 * run JavaScript (and Google's first pass) see the page's real content.
 * The browser still mounts the app with createRoot, which replaces this markup.
 */
export function render(pathname: string): string {
  return renderToString(<App pathname={pathname} />);
}

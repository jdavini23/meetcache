// Writes the server-rendered markup of every public page into the built HTML:
// dist/index.html for the landing page and dist/<path>.html for the others
// (PUBLIC_PAGES in src/lib/seo.ts), each with its own title, description,
// canonical and structured data in the static <head>. Also writes the sitemap.
import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const ssrDir = path.join(root, '.prerender');

const { render, pageMetaFor, pageJsonLd, PUBLIC_PAGES, sitemapXml, homeFaqText } = await import(pathToFileURL(path.join(ssrDir, 'prerender.js')).href);
const template = await readFile(path.join(dist, 'index.html'), 'utf8');

function escapeAttr(value) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function replaceOnce(html, pattern, replacement, label) {
  const found = typeof pattern === 'string' ? html.includes(pattern) : pattern.test(html);
  if (!found) throw new Error(`prerender: ${label} not found in dist/index.html`);
  return html.replace(pattern, replacement);
}

function jsonLdScript(data) {
  // Escape "<" so text inside the JSON can never close the script element.
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

function pageHtml(pathname) {
  const meta = pageMetaFor(pathname);
  let html = replaceOnce(template, '<div id="root"></div>', `<div id="root">${render(pathname)}</div>`, 'root element');
  const jsonLd = pageJsonLd(pathname, pathname === '/' ? homeFaqText() : []);
  if (pathname === '/') {
    return jsonLd ? replaceOnce(html, '</head>', `    ${jsonLdScript(jsonLd)}\n  </head>`, 'head end') : html;
  }

  html = replaceOnce(html, /<link rel="canonical" href="[^"]*"\s*\/?>/, `<link rel="canonical" href="${meta.canonical}" />`, 'canonical');
  html = replaceOnce(html, /<meta property="og:url" content="[^"]*"\s*\/?>/, `<meta property="og:url" content="${meta.canonical}" />`, 'og:url');
  if (meta.title) {
    const title = escapeAttr(meta.title);
    html = replaceOnce(html, /<title>[^<]*<\/title>/, `<title>${title}</title>`, 'title');
    html = replaceOnce(html, /<meta property="og:title" content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${title}" />`, 'og:title');
    html = replaceOnce(html, /<meta name="twitter:title" content="[^"]*"\s*\/?>/, `<meta name="twitter:title" content="${title}" />`, 'twitter:title');
  }
  if (meta.description) {
    const description = escapeAttr(meta.description);
    html = replaceOnce(html, /<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${description}" />`, 'description');
    html = replaceOnce(html, /<meta property="og:description" content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${description}" />`, 'og:description');
    html = replaceOnce(html, /<meta name="twitter:description" content="[^"]*"\s*\/?>/, `<meta name="twitter:description" content="${description}" />`, 'twitter:description');
  }
  // The structured data describes the site and organization; it belongs on the home page only.
  html = html.replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/, '');
  if (jsonLd) html = replaceOnce(html, '</head>', `    ${jsonLdScript(jsonLd)}\n  </head>`, 'head end');
  return html;
}

const written = [];
for (const { path: pathname } of PUBLIC_PAGES) {
  const file = pathname === '/' ? 'index.html' : `${pathname.slice(1)}.html`;
  await writeFile(path.join(dist, file), pageHtml(pathname));
  written.push(file);
}
await writeFile(path.join(dist, 'sitemap.xml'), sitemapXml());
await rm(ssrDir, { recursive: true, force: true });
console.log(`prerender: wrote ${written.map((file) => `dist/${file}`).join(', ')} and dist/sitemap.xml`);

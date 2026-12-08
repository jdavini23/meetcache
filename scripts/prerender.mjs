// Writes the server-rendered markup of the public pages into the built HTML:
// dist/index.html for the landing page and dist/privacy.html for /privacy,
// each with its own title, description and canonical in the static <head>.
import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const ssrDir = path.join(root, '.prerender');

const { render, pageMetaFor } = await import(pathToFileURL(path.join(ssrDir, 'prerender.js')).href);
const template = await readFile(path.join(dist, 'index.html'), 'utf8');

function escapeAttr(value) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function replaceOnce(html, pattern, replacement, label) {
  const found = typeof pattern === 'string' ? html.includes(pattern) : pattern.test(html);
  if (!found) throw new Error(`prerender: ${label} not found in dist/index.html`);
  return html.replace(pattern, replacement);
}

function pageHtml(pathname) {
  const meta = pageMetaFor(pathname);
  let html = replaceOnce(template, '<div id="root"></div>', `<div id="root">${render(pathname)}</div>`, 'root element');
  if (pathname === '/') return html;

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
  return html;
}

await writeFile(path.join(dist, 'privacy.html'), pageHtml('/privacy'));
await writeFile(path.join(dist, 'index.html'), pageHtml('/'));
await rm(ssrDir, { recursive: true, force: true });
console.log('prerender: wrote dist/index.html and dist/privacy.html');

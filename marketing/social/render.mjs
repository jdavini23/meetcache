// Renders the social carousels in posts.json to PNGs for TikTok (1080x1920) and
// Instagram (1080x1350), and writes captions.md alongside them.
//
//   node marketing/social/render.mjs            # every post
//   node marketing/social/render.mjs 05-bedtime # one post
//
// Output goes to marketing/social/out/ (git-ignored). Set CHROMIUM_PATH to use a
// specific Chromium build; otherwise Playwright's bundled browser is used.
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, 'out');
const { domain, links = {}, posts } = JSON.parse(readFileSync(join(here, 'posts.json'), 'utf8'));
// Each platform gets its own short link (meetcache.com/tiktok) so signups are
// attributed even when the link is typed in. Captions use {link} for it.
const linkFor = (format) => links[format] ?? domain;
const fillLink = (text, format) => text.replaceAll('{link}', linkFor(format));
// The C. app icon sits beside the wordmark: ink tile on light slides, cream tile on dark ones.
const svgUri = (file) => `data:image/svg+xml;base64,${readFileSync(join(here, '../../public', file)).toString('base64')}`;
const brandIcon = { light: svgUri('logo-tile-dark.svg'), dark: svgUri('favicon.svg') };

// TikTok keeps text clear of the top tabs, the right-hand action rail and the
// caption/buttons along the bottom. Instagram only needs a comfortable margin.
const formats = {
  tiktok: { width: 1080, height: 1920, pad: '350px 160px 440px 84px', bar: '250px 160px auto 84px', zoom: 1, safe: { top: 240, bottom: 1480, right: 920 } },
  instagram: { width: 1080, height: 1350, pad: '210px 96px 120px 96px', bar: '100px 96px auto 96px', zoom: 0.86, safe: { top: 60, bottom: 1290, right: 1020 } },
};

const escapeHtml = (value = '') => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// *text* marks the accent phrase in a headline.
const rich = (value = '') => escapeHtml(value).replace(/\*(.+?)\*/g, '<em>$1</em>');

const css = (f) => `
  :root { --cream:#faf6f0; --ink:#2b2622; --terracotta:#c9603f; --sage:#6d7d63; --white:#fff; }
  * { box-sizing:border-box; margin:0; padding:0; }
  body { background:#ddd; font-family:Inter, system-ui, sans-serif; color:var(--ink); }
  .slide { width:${f.width}px; height:${f.height}px; position:relative; overflow:hidden; background:var(--cream); padding:${f.pad}; display:flex; flex-direction:column; margin-bottom:40px; }
  .slide.dark { background:var(--ink); color:var(--cream); }
  .content { zoom:${f.zoom}; display:flex; flex-direction:column; flex:1; min-height:0; position:relative; }
  .bar { position:absolute; inset:${f.bar}; display:flex; justify-content:space-between; align-items:center; height:48px; }
  .brand { font-family:Fraunces, Georgia, serif; font-size:36px; font-weight:500; display:flex; align-items:center; gap:14px; }
  .brand img { width:48px; height:48px; display:block; }
  .brand i, em { color:var(--terracotta); }
  .dots { display:flex; gap:10px; }
  .dots span { width:12px; height:12px; border-radius:50%; background:rgba(43,38,34,.15); }
  .dark .dots span { background:rgba(250,246,240,.2); }
  .dots span.on { background:var(--terracotta); }
  .blob { position:absolute; border-radius:50%; }
  .eyebrow { font-size:26px; letter-spacing:.2em; text-transform:uppercase; font-weight:700; color:var(--sage); }
  .dark .eyebrow { color:#a9b89f; }
  h1 { font-family:Fraunces, Georgia, serif; font-weight:500; letter-spacing:-.02em; line-height:1.06; text-wrap:balance; }
  h1 em { font-style:italic; font-weight:400; }
  .sub { font-family:Fraunces, Georgia, serif; font-size:56px; line-height:1.2; margin-top:44px; opacity:.88; }
  .body { font-size:36px; line-height:1.45; opacity:.72; margin-top:44px; max-width:860px; }
  .note { font-size:26px; opacity:.5; margin-top:auto; }
  .bubble { border-radius:34px; padding:30px 38px; font-size:36px; line-height:1.45; max-width:840px; }
  .label { font-size:20px; letter-spacing:.16em; text-transform:uppercase; font-weight:700; opacity:.55; margin-bottom:10px; }
  .chip { display:inline-flex; align-items:center; gap:14px; background:var(--white); border:2px solid rgba(109,125,99,.22); border-radius:999px; padding:18px 28px; font-size:32px; font-weight:500; }
  .chip::before { content:""; width:12px; height:12px; border-radius:50%; background:var(--sage); }
  .num { font-family:Fraunces, Georgia, serif; font-size:220px; line-height:.9; color:var(--terracotta); font-style:italic; font-weight:400; }
  .row { display:flex; gap:28px; align-items:flex-start; }
  .tick { flex:none; width:64px; height:64px; border-radius:20px; background:rgba(109,125,99,.14); color:var(--sage); display:grid; place-items:center; font-size:34px; font-weight:700; }
  .item-title { font-size:40px; font-weight:600; line-height:1.25; }
  .item-body { font-size:31px; line-height:1.4; opacity:.68; margin-top:8px; }
  .cta { display:inline-flex; background:var(--terracotta); color:#fff; border-radius:28px; padding:34px 48px; font-size:56px; font-weight:600; letter-spacing:-.01em; }
`;

const blobs = (theme, i) => {
  const warm = theme === 'dark' ? 'rgba(201,96,63,.22)' : 'rgba(201,96,63,.12)';
  const cool = theme === 'dark' ? 'rgba(109,125,99,.18)' : 'rgba(109,125,99,.12)';
  return i % 2
    ? `<div class="blob" style="width:640px;height:640px;left:-260px;top:-220px;background:${cool}"></div><div class="blob" style="width:560px;height:560px;right:-200px;bottom:-160px;background:${warm}"></div>`
    : `<div class="blob" style="width:780px;height:780px;right:-300px;top:-260px;background:${warm}"></div><div class="blob" style="width:600px;height:600px;left:-280px;bottom:-140px;background:${cool}"></div>`;
};

const slideBody = {
  cover: (s) => `
    ${s.bubbles ? `<div style="display:flex;flex-direction:column;gap:22px">${s.bubbles.map((b, k) => {
      // kind "ask" is the parent's message (right); every "answer" shares one style so
      // replies read as a pair. Without a kind, bubbles fade and step in, like a thread.
      if (b.kind === 'ask') return `<div class="bubble" style="background:var(--cream);color:var(--ink);align-self:flex-end;border-bottom-right-radius:10px"><div class="label">${escapeHtml(b.label)}</div>${escapeHtml(b.text)}</div>`;
      if (b.kind === 'answer') return `<div class="bubble" style="background:rgba(250,246,240,.12);border:2px solid rgba(250,246,240,.22);color:var(--cream);align-self:flex-start;border-bottom-left-radius:10px"><div class="label">${escapeHtml(b.label)}</div>${escapeHtml(b.text)}</div>`;
      const shades = [['var(--cream)', 'var(--ink)'], ['rgba(250,246,240,.55)', 'var(--ink)'], ['rgba(250,246,240,.22)', 'rgba(250,246,240,.9)']][k] ?? ['rgba(250,246,240,.15)', 'var(--cream)'];
      return `<div class="bubble" style="background:${shades[0]};color:${shades[1]};align-self:flex-start;border-bottom-left-radius:10px;margin-left:${k * 60}px"><div class="label">${escapeHtml(b.label)}</div>${escapeHtml(b.text)}</div>`;
    }).join('')}</div>` : ''}
    <div style="margin-block:${s.bubbles ? '90px 0' : 'auto'}">
      ${s.eyebrow ? `<p class="eyebrow">${escapeHtml(s.eyebrow)}</p>` : ''}
      <h1 style="font-size:${s.bubbles ? 110 : 112}px;margin-top:${s.eyebrow ? 40 : 0}px">${rich(s.title)}</h1>
      ${s.sub ? `<p class="sub">${rich(s.sub)}</p>` : ''}
    </div>`,
  statement: (s) => `
    <div style="margin-block:auto">
      ${s.eyebrow ? `<p class="eyebrow" style="margin-bottom:36px">${escapeHtml(s.eyebrow)}</p>` : ''}
      <h1 style="font-size:100px">${rich(s.title)}</h1>
      ${s.sub ? `<p class="sub">${rich(s.sub)}</p>` : ''}
      ${s.body ? `<p class="body">${rich(s.body)}</p>` : ''}
    </div>
    ${s.note ? `<p class="note">${escapeHtml(s.note)}</p>` : ''}`,
  tip: (s) => `
    <div style="margin-block:auto">
      <p class="eyebrow">Tip ${s.n} of ${s.total}</p>
      <p class="num" style="margin-top:36px">${s.n}</p>
      <h1 style="font-size:84px;margin-top:28px">${rich(s.title)}</h1>
      <p class="body">${rich(s.body)}</p>
    </div>`,
  list: (s) => `
    ${s.eyebrow ? `<p class="eyebrow">${escapeHtml(s.eyebrow)}</p>` : ''}
    <h1 style="font-size:92px;margin-top:28px">${rich(s.title)}</h1>
    <div style="display:flex;flex-direction:column;gap:56px;margin-top:84px">
      ${s.items.map((item) => `<div class="row"><div class="tick">✓</div><div><p class="item-title">${escapeHtml(item.title)}</p>${item.body ? `<p class="item-body">${escapeHtml(item.body)}</p>` : ''}</div></div>`).join('')}
    </div>
    ${s.note ? `<p class="note">${escapeHtml(s.note)}</p>` : ''}`,
  chat: (s) => `
    ${s.eyebrow ? `<p class="eyebrow">${escapeHtml(s.eyebrow)}</p>` : ''}
    <h1 style="font-size:88px;margin-top:28px">${rich(s.title)}</h1>
    <div style="display:flex;flex-wrap:wrap;gap:16px;margin-top:60px">${s.chips.map((c) => `<span class="chip">${escapeHtml(c)}</span>`).join('')}</div>
    <div class="bubble" style="margin-top:44px;align-self:flex-end;background:var(--white);border:2px solid rgba(43,38,34,.08);border-bottom-right-radius:10px">${escapeHtml(s.parent)}</div>
    <div class="bubble" style="margin-top:22px;background:#eef0ea;border:2px solid rgba(109,125,99,.18);border-bottom-left-radius:10px"><div class="label" style="color:var(--sage);opacity:1">Cache</div>${escapeHtml(s.reply)}</div>
    ${s.note ? `<p style="font-size:24px;opacity:.45;margin-top:22px">${escapeHtml(s.note)}</p>` : ''}`,
  cta: (s, link) => `
    <div style="margin-block:auto">
      ${s.quote ? `<p style="font-family:Fraunces,Georgia,serif;font-size:56px;line-height:1.3;margin-bottom:80px">${escapeHtml(s.quote)}</p>` : ''}
      <h1 style="font-size:88px">${rich(s.title)}</h1>
      ${s.body ? `<p class="body" style="margin-top:32px">${rich(s.body)}</p>` : ''}
      <p style="font-size:32px;opacity:.65;margin-top:60px">Join the waitlist at</p>
      <div style="margin-top:18px"><span class="cta">${escapeHtml(link)}</span></div>
      <p style="font-size:28px;opacity:.6;margin-top:28px">Email only. Invites go out as spots open.</p>
    </div>`,
};

function postHtml(post, f, link) {
  const total = post.slides.length;
  const slides = post.slides.map((s, i) => {
    const theme = s.theme ?? 'light';
    const render = slideBody[s.type];
    if (!render) throw new Error(`${post.id}: unknown slide type "${s.type}"`);
    return `<section class="slide ${theme}" id="s${i + 1}">${blobs(theme, i)}
      <div class="bar"><span class="brand"><img src="${brandIcon[theme === 'dark' ? 'dark' : 'light']}" alt=""><span>Cache<i>.</i></span></span><div class="dots">${Array.from({ length: total }, (_, k) => `<span class="${k === i ? 'on' : ''}"></span>`).join('')}</div></div>
      <div class="content">${render(s, link)}</div></section>`;
  }).join('');
  return `<!doctype html><html><head><meta charset="utf-8">
    <link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300..900;1,9..144,300..900&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
    <style>${css(f)}</style></head><body>${slides}</body></html>`;
}

const only = process.argv[2];
const selected = only ? posts.filter((p) => p.id === only) : posts;
if (!selected.length) throw new Error(`No post with id "${only}"`);

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const problems = [];
for (const [name, f] of Object.entries(formats)) {
  const page = await browser.newPage({ viewport: { width: f.width + 100, height: f.height + 80 }, deviceScaleFactor: 1 });
  for (const post of selected) {
    const dir = join(outDir, name, post.id);
    mkdirSync(dir, { recursive: true });
    await page.setContent(postHtml(post, f, linkFor(name)), { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const fonts = await page.evaluate(() => [...document.fonts].filter((x) => x.status === 'loaded').map((x) => x.family));
    if (!fonts.includes('Fraunces') || !fonts.includes('Inter')) problems.push(`${name}/${post.id}: brand fonts did not load`);
    for (let i = 1; i <= post.slides.length; i++) {
      const el = page.locator(`#s${i}`);
      const outside = await el.evaluate((node, safe) => {
        const box = node.getBoundingClientRect();
        // Measure every line of every text node, so a headline with an accent or a
        // bubble with a label is checked line by line, not just its innermost element.
        const found = [];
        for (const content of node.querySelectorAll('.content')) {
          const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
          for (let text = walker.nextNode(); text; text = walker.nextNode()) {
            if (!text.textContent.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(text);
            const out = [...range.getClientRects()].some((r) => r.width && (r.top - box.top < safe.top || r.bottom - box.top > safe.bottom || r.right - box.left > safe.right));
            if (out) found.push(text.textContent.trim().slice(0, 40));
          }
        }
        return found;
      }, f.safe);
      if (outside.length) problems.push(`${name}/${post.id} slide ${i}: outside safe area: ${outside.join(' | ')}`);
      await el.screenshot({ path: join(dir, `${post.id}-${i}.png`) });
    }
  }
  await page.close();
}
await browser.close();

const captions = selected.map((p) => [
  `## ${p.id}: ${p.title} (${p.suggestedDay})`, '',
  '### TikTok', '', fillLink(p.captions.tiktok, 'tiktok'), '',
  '### TikTok pinned comment', '', fillLink(p.captions.pinned, 'tiktok'), '',
  '### Instagram', '', fillLink(p.captions.instagram, 'instagram'), '',
  '### Instagram pinned comment', '', fillLink(p.captions.pinned, 'instagram'), '',
].join('\n')).join('\n');
writeFileSync(join(outDir, 'captions.md'), `# Cache social posts\n\n${captions}`);

console.log(`Rendered ${selected.length} post(s) × ${Object.keys(formats).length} formats to ${outDir}`);
if (problems.length) {
  console.error(`\n${problems.length} layout problem(s):\n- ${problems.join('\n- ')}`);
  process.exitCode = 1;
}

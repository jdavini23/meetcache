// Renders the Pinterest pins in pins.json at 1000x1500 (2:3), the printable
// bedtime chart as a letter-size PDF, and pins.md / pins.csv with each pin's
// title, description, alt text, board and tagged link.
//
//   node marketing/pinterest/render.mjs                  # everything
//   node marketing/pinterest/render.mjs bedtime-routine  # one pin
//
// Output goes to marketing/pinterest/out/ (git-ignored). Fonts load from Google
// Fonts, so it needs a network connection. Set CHROMIUM_PATH to use a specific
// Chromium build.
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const outDir = join(here, 'out');
const { site, utm, boards, pins } = JSON.parse(readFileSync(join(here, 'pins.json'), 'utf8'));

const W = 1000, H = 1500;
// Keep text off the bottom-right corner, where Pinterest puts its own buttons on close-up.
const SAFE = { top: 60, bottom: 1440, left: 60, right: 940 };

const linkFor = (pin) => `${site}${pin.path}?${new URLSearchParams({ ...utm, utm_content: pin.id })}`;
const shortUrl = (pin) => `meetcache.com${pin.path}`;
const svgUri = (file) => `data:image/svg+xml;base64,${readFileSync(join(root, 'public', file)).toString('base64')}`;
const brandIcon = { light: svgUri('logo-tile-dark.svg'), dark: svgUri('favicon.svg') };

const esc = (v = '') => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rich = (v = '') => esc(v).replace(/\*(.+?)\*/g, '<em>$1</em>');

// Lucide icons (already a dependency) for the printable's step tiles.
async function icon(name, size = 56, color = 'currentColor') {
  const mod = await import(pathToFileURL(join(root, 'node_modules/lucide-react/dist/esm/icons', `${name}.js`)).href);
  const inner = mod.__iconNode.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).filter(([k]) => k !== 'key').map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
}

const FONTS = `<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght,SOFT,WONK@0,9..144,300..900,0..100,0..1;1,9..144,300..900,0..100,0..1&family=Inter:wght@400;500;600;700&family=Caveat:wght@500;700&display=swap" rel="stylesheet">`;

const BASE_CSS = `
  :root { --cream:#faf6f0; --ink:#2b2622; --terracotta:#c9603f; --sage:#6d7d63; --white:#fff; }
  * { box-sizing:border-box; margin:0; padding:0; }
  body { font-family:Inter, system-ui, sans-serif; color:var(--ink); background:#ddd; }
  .serif, h1 { font-family:Fraunces, Georgia, serif; font-variation-settings:"SOFT" 100, "WONK" 1; }
  em { color:var(--terracotta); font-style:italic; font-weight:400; }
  .hand { font-family:Caveat, cursive; }
`;

const PIN_CSS = `
  .pin { width:${W}px; height:${H}px; position:relative; overflow:hidden; background:var(--cream); padding:150px 84px 210px; display:flex; flex-direction:column; margin-bottom:40px; }
  .pin.dark { background:var(--ink); color:var(--cream); }
  .blob { position:absolute; border-radius:50%; }
  .bar { position:absolute; top:64px; left:84px; right:84px; display:flex; align-items:center; justify-content:space-between; }
  .brand { font-family:Fraunces, Georgia, serif; font-size:34px; font-weight:500; display:flex; align-items:center; gap:12px; }
  .brand img { width:44px; height:44px; }
  .brand i { color:var(--terracotta); }
  .eyebrow { font-family:Caveat, cursive; font-size:44px; font-weight:700; color:var(--sage); transform:rotate(-2deg); transform-origin:left; }
  .dark .eyebrow { color:#b3c2a9; }
  h1 { font-weight:500; letter-spacing:-.02em; line-height:1.06; text-wrap:balance; }
  .sub { font-family:Fraunces, Georgia, serif; font-size:44px; line-height:1.28; margin-top:44px; opacity:.86; text-wrap:pretty; }
  .note { font-size:32px; line-height:1.4; opacity:.62; padding-top:36px; }
  .foot { position:absolute; left:84px; right:84px; bottom:72px; display:flex; align-items:center; gap:18px; }
  .url { display:inline-flex; align-items:center; gap:14px; background:var(--terracotta); color:#fff; border-radius:999px; padding:22px 34px; font-size:30px; font-weight:600; }
  .url svg { flex:none; }
  .foot .lead { font-size:28px; opacity:.6; }
  .steps, .pairs, .lines, table { margin-block:auto !important; }
  .steps { display:flex; flex-direction:column; }
  .step { display:flex; gap:30px; align-items:center; padding:30px 0; border-top:2px solid rgba(43,38,34,.1); }
  .step:last-child { border-bottom:2px solid rgba(43,38,34,.1); }
  .n { flex:none; width:76px; height:76px; border-radius:22px; background:rgba(109,125,99,.14); color:var(--sage); display:grid; place-items:center; font-family:Fraunces, Georgia, serif; font-size:44px; font-style:italic; }
  .st { font-size:48px; font-weight:600; line-height:1.2; }
  .sb { font-size:34px; line-height:1.38; opacity:.66; margin-top:6px; }
  .pairs { display:flex; flex-direction:column; gap:30px; }
  .pair { display:grid; grid-template-columns:1fr 64px 1fr; align-items:center; }
  .pair .l { background:var(--white); border:2px solid rgba(43,38,34,.08); border-radius:28px; padding:30px 30px; font-size:37px; line-height:1.3; opacity:.8; }
  .pair .r { background:#eef0ea; border:2px solid rgba(109,125,99,.22); border-radius:28px; padding:30px 30px; font-size:37px; line-height:1.3; font-weight:600; }
  .pair .arrow { text-align:center; color:var(--terracotta); font-size:40px; }
  .cols { display:grid; grid-template-columns:1fr 64px 1fr; font-family:Caveat, cursive; font-size:40px; font-weight:700; color:var(--sage); margin-top:56px; }
  .say { margin-top:44px; background:var(--ink); color:var(--cream); border-radius:30px; padding:30px 36px; font-family:Fraunces, Georgia, serif; font-size:40px; line-height:1.3; }
  .say small { display:block; font-family:Caveat, cursive; font-size:34px; color:#b3c2a9; margin-bottom:6px; }
  .lines { display:flex; flex-direction:column; gap:22px; }
  .bubble { background:var(--white); border:2px solid rgba(43,38,34,.08); border-radius:32px; padding:24px 34px 28px; font-family:Fraunces, Georgia, serif; font-size:40px; line-height:1.3; max-width:800px; border-bottom-left-radius:10px; }
  .bubble:nth-child(even) { align-self:flex-end; background:#eef0ea; border-color:rgba(109,125,99,.22); border-bottom-left-radius:32px; border-bottom-right-radius:10px; }
  .bubble small { display:block; font-family:Caveat, cursive; font-size:34px; font-weight:700; color:var(--sage); margin-bottom:2px; }
  table { width:100%; border-collapse:separate; border-spacing:0; font-size:36px; line-height:1.3; }
  th { text-align:left; padding:0 18px 18px; font-family:Caveat, cursive; font-size:44px; font-weight:700; }
  th.c { color:var(--terracotta); }
  td { padding:34px 18px; border-top:2px solid rgba(43,38,34,.1); vertical-align:top; }
  td.k { font-weight:600; width:200px; padding-left:0; }
  td.o { opacity:.6; }
  td.c { background:rgba(109,125,99,.1); font-weight:600; }
  tr:first-child td.c { border-top-left-radius:24px; border-top-right-radius:24px; }
  tr:last-child td.c { border-bottom-left-radius:24px; border-bottom-right-radius:24px; }
  .sheet { margin-top:56px; align-self:center; width:640px; transform:rotate(-2.5deg); box-shadow:0 30px 60px rgba(43,38,34,.18); border-radius:6px; overflow:hidden; }
  .sheet img { display:block; width:100%; }
  .badge { position:absolute; right:56px; top:560px; width:210px; height:210px; border-radius:50%; background:var(--terracotta); color:#fff; display:grid; place-items:center; text-align:center; font-family:Caveat, cursive; font-size:46px; font-weight:700; line-height:1; transform:rotate(8deg); }
`;

const ARROW = '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>';

const blobs = (dark, i) => {
  const warm = dark ? 'rgba(201,96,63,.24)' : 'rgba(201,96,63,.12)';
  const cool = dark ? 'rgba(109,125,99,.2)' : 'rgba(109,125,99,.13)';
  return i % 2
    ? `<div class="blob" style="width:620px;height:620px;left:-280px;top:-240px;background:${cool}"></div><div class="blob" style="width:560px;height:560px;right:-240px;bottom:-200px;background:${warm}"></div>`
    : `<div class="blob" style="width:700px;height:700px;right:-300px;top:-280px;background:${warm}"></div><div class="blob" style="width:560px;height:560px;left:-260px;bottom:-200px;background:${cool}"></div>`;
};

const body = {
  headline: (p) => `<div style="margin-block:auto">
      <p class="eyebrow">${esc(p.eyebrow)}</p>
      <h1 style="font-size:96px;margin-top:36px">${rich(p.headline)}</h1>
      ${p.sub ? `<p class="sub">${rich(p.sub)}</p>` : ''}</div>`,
  steps: (p) => `<p class="eyebrow">${esc(p.eyebrow)}</p>
      <h1 style="font-size:${p.items.length > 4 && p.items[0].body ? 80 : 92}px;margin-top:28px">${rich(p.headline)}</h1>
      <div class="steps" style="${p.items[0].body ? '' : 'margin-top:50px'}">${p.items.map((it, k) => `<div class="step" style="${it.body ? '' : 'padding:18px 0'}"><div class="n">${k + 1}</div><div><p class="st">${esc(it.title)}</p>${it.body ? `<p class="sb">${esc(it.body)}</p>` : ''}</div></div>`).join('')}</div>
      ${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}`,
  swap: (p) => `<p class="eyebrow">${esc(p.eyebrow)}</p>
      <h1 style="font-size:92px;margin-top:28px">${rich(p.headline)}</h1>
      <div style="margin-block:auto"><div class="cols" style="margin-top:0"><span>${esc(p.leftLabel)}</span><span></span><span>${esc(p.rightLabel)}</span></div>
      <div class="pairs" style="margin:20px 0 0 !important">${p.pairs.map((x) => `<div class="pair"><div class="l">${esc(x.left)}</div><div class="arrow">→</div><div class="r">${esc(x.right)}</div></div>`).join('')}</div>
      ${p.say ? `<div class="say"><small>Then, calmly</small>“${esc(p.say)}”</div>` : ''}</div>`,
  script: (p) => `<p class="eyebrow">${esc(p.eyebrow)}</p>
      <h1 style="font-size:84px;margin-top:28px">${rich(p.headline)}</h1>
      <div class="lines">${p.lines.map((l) => `<div class="bubble"><small>${esc(l.label)}</small>${esc(l.text)}</div>`).join('')}</div>
      ${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}`,
  compare: (p) => `<p class="eyebrow">${esc(p.eyebrow)}</p>
      <h1 style="font-size:92px;margin-top:28px">${rich(p.headline)}</h1>
      <table><tr><th></th><th>${esc(p.leftLabel)}</th><th class="c">${esc(p.rightLabel)}</th></tr>
      ${p.rows.map((r) => `<tr><td class="k">${esc(r.label)}</td><td class="o">${esc(r.left)}</td><td class="c">${esc(r.right)}</td></tr>`).join('')}</table>
      <p class="note">Both are useful. Cache is free while in beta.</p>`,
  printable: (p, extra) => `<p class="eyebrow">${esc(p.eyebrow)}</p>
      <h1 style="font-size:92px;margin-top:28px">${rich(p.headline)}</h1>
      ${p.sub ? `<p class="sub" style="margin-top:20px;font-size:40px">${rich(p.sub)}</p>` : ''}
      <div class="sheet"><img src="${extra.sheet}" alt=""></div>
      <div class="badge">Free<br>to print</div>`,
};

function pinHtml(p, i, extra) {
  const dark = p.theme === 'dark';
  const render = body[p.type];
  if (!render) throw new Error(`${p.id}: unknown pin type "${p.type}"`);
  return `<section class="pin ${dark ? 'dark' : ''}" id="${p.id}">${blobs(dark, i)}
    <div class="bar"><span class="brand"><img src="${brandIcon[dark ? 'dark' : 'light']}" alt=""><span>Cache<i>.</i></span></span></div>
    <div style="display:flex;flex-direction:column;flex:1;min-height:0;position:relative">${render(p, extra)}</div>
    <div class="foot"><span class="url">${esc(shortUrl(p))} ${ARROW}</span></div>
  </section>`;
}

// ---- Printable: letter size (8.5x11in), two pages: filled-in example + blank ----
const STEPS = [
  { icon: 'bath', label: 'Bath' },
  { icon: 'shirt', label: 'Pajamas' },
  { icon: 'sparkles', label: 'Teeth' },
  { icon: 'book-open', label: 'Two books' },
  { icon: 'music', label: 'One song' },
  { icon: 'moon', label: 'Lights out' },
];

async function chartHtml() {
  const tiles = async (filled) => (await Promise.all(STEPS.map(async (s, k) => `
    <div class="tile">
      <div class="num">${k + 1}</div>
      <div class="ic">${filled ? await icon(s.icon, 64, '#6d7d63') : ''}</div>
      <div class="lab">${filled ? esc(s.label) : ''}</div>
      <div class="line"></div>
      <div class="tick"></div>
    </div>`))).join('');
  const page = async (filled) => `<section class="page">
    <header><span class="brand">Cache<i>.</i></span><span class="hand tag">${filled ? 'Our bedtime routine' : 'Our bedtime routine (blank)'}</span></header>
    <h1>Bedtime, <em>step by step</em></h1>
    <p class="lede">Same steps, same order, whoever is on duty tonight.</p>
    <div class="grid">${await tiles(filled)}</div>
    <div class="fill">
      <div><span class="k">Lights out at</span><span class="blank short"></span></div>
      <div><span class="k">When they stall, we say</span><span class="blank"></span></div>
      <div><span class="k">What helps when it falls apart</span><span class="blank"></span></div>
      <div><span class="k">Agreed by</span><span class="blank mid"></span><span class="k" style="margin-left:14px">and</span><span class="blank mid"></span></div>
    </div>
    <footer>Tick each step as you go. ${filled ? 'Change the steps to fit your family; the blank page is on the back.' : 'Draw or write your own steps in each box.'}<span>Made by Cache · meetcache.com</span></footer>
  </section>`;
  return `<!doctype html><html><head><meta charset="utf-8">${FONTS}<style>${BASE_CSS}
    @page { size: letter; margin: 0; }
    body { background:#fff; }
    .page { width:8.5in; height:11in; padding:0.55in 0.6in; display:flex; flex-direction:column; background:var(--cream); page-break-after:always; position:relative; overflow:hidden; }
    .page::before { content:""; position:absolute; width:5in; height:5in; border-radius:50%; right:-2.2in; top:-2.2in; background:rgba(201,96,63,.1); }
    .page::after { content:""; position:absolute; width:4in; height:4in; border-radius:50%; left:-1.8in; bottom:-1.8in; background:rgba(109,125,99,.1); }
    header { display:flex; justify-content:space-between; align-items:center; position:relative; }
    .brand { font-family:Fraunces, Georgia, serif; font-size:20px; font-weight:500; }
    .brand i { color:var(--terracotta); font-style:normal; }
    .tag { font-size:24px; color:var(--sage); font-weight:700; }
    h1 { font-size:46px; font-weight:500; letter-spacing:-.02em; margin-top:22px; position:relative; }
    .lede { font-size:15px; opacity:.7; margin-top:6px; position:relative; }
    .grid { display:grid; grid-template-columns:repeat(3, 1fr); gap:14px; margin-top:24px; position:relative; }
    .tile { background:#fff; border:1.5px solid rgba(43,38,34,.12); border-radius:20px; height:2.55in; padding:14px 16px; display:flex; flex-direction:column; align-items:center; position:relative; }
    .num { position:absolute; top:10px; left:14px; font-family:Fraunces, Georgia, serif; font-style:italic; font-size:22px; color:var(--terracotta); }
    .tick { position:absolute; top:12px; right:12px; width:24px; height:24px; border:2px solid rgba(43,38,34,.3); border-radius:7px; }
    .ic { margin-top:30px; width:96px; height:96px; border-radius:24px; background:rgba(109,125,99,.12); display:grid; place-items:center; }
    .lab { font-family:Fraunces, Georgia, serif; font-size:24px; font-weight:500; margin-top:14px; min-height:30px; }
    .line { margin-top:auto; width:100%; border-bottom:1.5px dashed rgba(43,38,34,.3); height:26px; }
    .fill { margin-top:22px; display:flex; flex-direction:column; gap:16px; position:relative; }
    .fill div { display:flex; align-items:flex-end; gap:10px; font-size:15px; }
    .k { font-weight:600; white-space:nowrap; }
    .blank { flex:1; border-bottom:1.5px solid rgba(43,38,34,.35); height:22px; }
    .blank.short { flex:none; width:1.6in; }
    .blank.mid { flex:none; width:2.1in; }
    footer { margin-top:auto; font-size:11.5px; opacity:.6; display:flex; justify-content:space-between; gap:20px; position:relative; }
  </style></head><body>${await page(true)}${await page(false)}</body></html>`;
}

// ---- Run ----
const only = process.argv[2];
const selected = only ? pins.filter((p) => p.id === only) : pins;
if (!selected.length) throw new Error(`No pin with id "${only}"`);
mkdirSync(join(outDir, 'pins'), { recursive: true });

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const problems = [];

// Printable first: the PDF, plus a PNG of page 1 that the printable pin shows.
const chart = await browser.newPage({ viewport: { width: 816, height: 1056 }, deviceScaleFactor: 2 });
await chart.setContent(await chartHtml(), { waitUntil: 'networkidle' });
await chart.evaluate(() => document.fonts.ready);
await chart.pdf({ path: join(outDir, 'bedtime-routine-chart.pdf'), format: 'Letter', printBackground: true });
const sheetPng = await chart.locator('.page').first().screenshot({ path: join(outDir, 'bedtime-routine-chart-preview.png') });
const sheet = `data:image/png;base64,${sheetPng.toString('base64')}`;
await chart.close();

const page = await browser.newPage({ viewport: { width: W + 80, height: H + 80 }, deviceScaleFactor: 1 });
for (const [i, p] of selected.entries()) {
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8">${FONTS}<style>${BASE_CSS}${PIN_CSS}</style></head><body>${pinHtml(p, i, { sheet })}</body></html>`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const fonts = await page.evaluate(() => [...document.fonts].filter((x) => x.status === 'loaded').map((x) => x.family));
  if (!fonts.includes('Fraunces') || !fonts.includes('Inter')) problems.push(`${p.id}: brand fonts did not load`);
  const el = page.locator(`#${p.id}`);
  // Every line of text must sit inside the safe area and clear of the footer link.
  const outside = await el.evaluate((node, safe) => {
    const box = node.getBoundingClientRect();
    const footTop = node.querySelector('.foot').getBoundingClientRect().top - box.top;
    const found = [];
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      if (!t.textContent.trim() || t.parentElement.closest('.foot')) continue;
      const range = document.createRange();
      range.selectNodeContents(t);
      if ([...range.getClientRects()].some((r) => r.width && (r.top - box.top < safe.top || r.bottom - box.top > Math.min(safe.bottom, footTop - 16) || r.left - box.left < safe.left || r.right - box.left > safe.right))) found.push(t.textContent.trim().slice(0, 40));
    }
    return found;
  }, SAFE);
  if (outside.length) problems.push(`${p.id}: text outside the safe area: ${outside.join(' | ')}`);
  await el.screenshot({ path: join(outDir, 'pins', `${String(pins.indexOf(p) + 1).padStart(2, '0')}-${p.id}.png`) });
}
await browser.close();

// Copy sheet for scheduling: one block per pin, plus a CSV for bulk upload tools.
const md = [`# Pinterest pins, batch 1`, '', '## Boards', '', ...boards.map((b) => `- **${b.name}**: ${b.description}`), '', '## Pins', ''];
for (const [i, p] of pins.entries()) {
  md.push(`### ${String(i + 1).padStart(2, '0')}. ${p.id}${p.hold ? ' (hold)' : ''}`, '');
  if (p.hold) md.push(`> ${p.hold}`, '');
  md.push(`- **Image:** pins/${String(i + 1).padStart(2, '0')}-${p.id}.png`, `- **Board:** ${p.board}`, `- **Title:** ${p.title}`, `- **Link:** ${linkFor(p)}`, `- **Alt text:** ${p.alt}`, '', p.description, '');
}
writeFileSync(join(outDir, 'pins.md'), md.join('\n'));
const csvCell = (v) => `"${String(v).replace(/"/g, '""')}"`;
writeFileSync(join(outDir, 'pins.csv'), [['file', 'board', 'title', 'description', 'link', 'alt_text', 'hold'].join(','),
  ...pins.map((p, i) => [`${String(i + 1).padStart(2, '0')}-${p.id}.png`, p.board, p.title, p.description, linkFor(p), p.alt, p.hold ? 'yes' : ''].map(csvCell).join(','))].join('\n'));

if (problems.length) {
  console.error(`Rendered with problems:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`Rendered ${selected.length} pin(s), the printable chart and pins.md/pins.csv to ${outDir}`);

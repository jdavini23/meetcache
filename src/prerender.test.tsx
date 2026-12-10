import { describe, expect, it } from 'vitest';
import { homeFaqText, render } from './prerender';

describe('render', () => {
  it('puts the landing page headline in the static HTML', () => {
    expect(render('/')).toMatch(/<h1[^>]*id="hero-headline"/);
  });

  it('renders the privacy page, not the landing page, for /privacy', () => {
    const html = render('/privacy');
    expect(html).toContain('Privacy and your data');
    expect(html).not.toContain('hero-headline');
  });

  it('renders a guide page with its own headline and links back to the landing page', () => {
    const html = render('/toddler-bedtime');
    expect(html).toMatch(/<h1[^>]*id="intent-headline"[^>]*>Toddler bedtime battles/);
    expect(html).not.toContain('hero-headline');
    expect(html).toContain('href="/#faq"');
    expect(html).toContain('href="/cache-vs-chatgpt"');
  });

  it('turns the landing FAQ into plain text for structured data', () => {
    const faq = homeFaqText();
    expect(faq.length).toBeGreaterThan(5);
    for (const item of faq) expect(item.answer).not.toMatch(/<|&#x27;/);
    expect(faq.find((item) => item.question === 'What happens to what I share?')?.answer).toContain('privacy page');
  });
});

import { describe, expect, it } from 'vitest';
import { render } from './prerender';

describe('render', () => {
  it('puts the landing page headline in the static HTML', () => {
    expect(render('/')).toMatch(/<h1[^>]*id="hero-headline"/);
  });

  it('renders the privacy page, not the landing page, for /privacy', () => {
    const html = render('/privacy');
    expect(html).toContain('Privacy and your data');
    expect(html).not.toContain('hero-headline');
  });
});

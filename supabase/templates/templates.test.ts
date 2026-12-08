import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const magicLink = readFileSync(resolve(__dirname, 'magic_link.html'), 'utf8');

describe('magic link email template', () => {
  it('links to the Supabase confirmation URL from the button and the fallback', () => {
    expect(magicLink.match(/href="\{\{ \.ConfirmationURL \}\}"/g)).toHaveLength(2);
  });

  it('only uses template variables Supabase provides', () => {
    const variables = new Set(magicLink.match(/\{\{\s*\.[A-Za-z]+\s*\}\}/g));
    expect([...variables].sort()).toEqual(['{{ .ConfirmationURL }}', '{{ .Email }}']);
  });

  it('keeps the care disclaimer and the ignore-if-unrequested note', () => {
    expect(magicLink).toContain('not medical, mental-health, or emergency care');
    expect(magicLink).toContain('Didn’t ask to sign in?');
  });
});

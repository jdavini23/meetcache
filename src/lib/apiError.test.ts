import { describe, expect, it } from 'vitest';
import { readApiError } from './apiError';

describe('readApiError', () => {
  it('returns the server message and code', async () => {
    const response = new Response(JSON.stringify({ error: 'Too many notes.', code: 'memory_limit' }), { status: 409 });
    await expect(readApiError(response, 'fallback')).resolves.toEqual({ message: 'Too many notes.', code: 'memory_limit' });
  });

  it('falls back when the body is not JSON', async () => {
    await expect(readApiError(new Response('<html>502</html>', { status: 502 }), 'Try again.')).resolves.toEqual({ message: 'Try again.', code: undefined });
  });

  it('falls back when the error is missing or not text', async () => {
    await expect(readApiError(new Response(JSON.stringify({ error: { nested: true } }), { status: 500 }), 'Try again.')).resolves.toEqual({ message: 'Try again.', code: undefined });
  });
});

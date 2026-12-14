import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { createApp, createClient, GoogleGenAI } = vi.hoisted(() => ({
  createApp: vi.fn((_options: unknown) => vi.fn()),
  createClient: vi.fn(() => ({ supabase: true })),
  GoogleGenAI: vi.fn(function (this: Record<string, unknown>, options: unknown) { this.options = options; }),
}));

vi.mock('@supabase/supabase-js', () => ({ createClient }));
vi.mock('@google/genai', async (importOriginal) => ({ ...(await importOriginal<typeof import('@google/genai')>()), GoogleGenAI }));
vi.mock('../server.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../server.js')>()), createApp }));

const baseEnv = {
  SUPABASE_URL: 'https://db.test',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role',
  GEMINI_API_KEY: 'gemini-key',
};

// Locks in how the Vercel function turns environment variables into app options.
describe('Vercel entry (api/index.ts)', () => {
  const saved = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    createApp.mockClear();
    createClient.mockClear();
    for (const key of Object.keys(process.env)) {
      if (/^(SUPABASE|GEMINI|CHAT_|RESEND|WAITLIST|APP_URL|STRIPE|BILLING|SENTRY)/.test(key)) delete process.env[key];
    }
  });

  afterEach(() => {
    process.env = { ...saved };
  });

  it('builds the app with defaults when only the required variables are set', async () => {
    Object.assign(process.env, baseEnv);
    await import('./index.js');
    expect(createClient).toHaveBeenCalledWith('https://db.test', 'service-role', { auth: { persistSession: false, autoRefreshToken: false } });
    expect(createApp).toHaveBeenCalledTimes(1);
    const options = createApp.mock.calls[0][0] as Record<string, unknown>;
    expect(options).toMatchObject({
      geminiModel: 'gemini-3.6-flash',
      geminiFallbackModel: undefined,
      geminiThinkingLevel: 'LOW',
      rateLimitMax: 10,
      rateLimitWindowSeconds: 60,
      dailyLimitMax: 100,
      staleRequestSeconds: 90,
      generationTimeoutSeconds: 45,
      firstResponseTimeoutSeconds: 15,
      billing: undefined,
    });
    expect((options.gemini as { options: unknown }).options).toEqual({ apiKey: 'gemini-key' });
  });

  it('reads every tunable from the environment and ignores bad numbers', async () => {
    Object.assign(process.env, baseEnv, {
      GEMINI_MODEL: 'gemini-x',
      GEMINI_FALLBACK_MODEL: 'gemini-y',
      GEMINI_THINKING_LEVEL: 'high',
      CHAT_RATE_LIMIT_MAX: '5',
      CHAT_RATE_LIMIT_WINDOW_SECONDS: '30',
      CHAT_DAILY_LIMIT_MAX: 'not-a-number',
      CHAT_REQUEST_STALE_SECONDS: '-4',
      CHAT_GENERATION_TIMEOUT_SECONDS: '40',
      CHAT_FIRST_RESPONSE_TIMEOUT_SECONDS: '12',
      APP_URL: 'https://app.test',
      RESEND_API_KEY: 're_x',
    });
    await import('./index.js');
    expect(createApp.mock.calls[0][0]).toMatchObject({
      geminiModel: 'gemini-x',
      geminiFallbackModel: 'gemini-y',
      geminiThinkingLevel: 'HIGH',
      rateLimitMax: 5,
      rateLimitWindowSeconds: 30,
      dailyLimitMax: 100,
      staleRequestSeconds: 90,
      generationTimeoutSeconds: 40,
      firstResponseTimeoutSeconds: 12,
      waitlistAlert: expect.objectContaining({ appUrl: 'https://app.test', resendApiKey: 're_x' }),
    });
  });

  it('refuses to start without a required variable', async () => {
    Object.assign(process.env, { ...baseEnv, GEMINI_API_KEY: '' });
    await expect(import('./index.js')).rejects.toThrow(/GEMINI_API_KEY/);
  });
});

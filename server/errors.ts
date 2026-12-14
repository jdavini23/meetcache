import { timingSafeEqual } from 'node:crypto';

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : null;
}

export function firstHttpStatus(candidates: unknown[]) {
  for (const candidate of candidates) {
    if (typeof candidate === 'number' && Number.isInteger(candidate) && candidate >= 100 && candidate <= 599) return candidate;
  }
  return undefined;
}

export function firstProviderCode(candidates: unknown[]) {
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && /^[A-Za-z0-9_.-]{1,64}$/.test(candidate)) return candidate;
  }
  return undefined;
}

export function sanitizeFailureMessage(raw: string, secrets: string[]) {
  let message = raw;
  const unique = [...new Set(secrets.filter((secret) => secret.length >= 4))].sort((left, right) => right.length - left.length);
  for (const secret of unique) message = message.split(secret).join('[redacted]');
  message = message
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted]')
    .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\b/g, '[redacted]');
  return message.slice(0, 300);
}

export function chatFailureDetails(error: unknown, secrets: string[]): Record<string, string | number | boolean> {
  const record = asRecord(error);
  const nested = asRecord(record?.error);
  const cause = asRecord(record?.cause);
  const responseRecord = asRecord(record?.response);
  const rawMessage = typeof record?.message === 'string' && record.message
    ? record.message
    : typeof nested?.message === 'string' && nested.message
      ? nested.message
      : error instanceof Error && error.message
        ? error.message
        : 'Unknown error';
  const details: Record<string, string | number | boolean> = {
    errorName: (typeof record?.name === 'string' && record.name ? record.name : 'Error').slice(0, 80),
    errorMessage: sanitizeFailureMessage(rawMessage, secrets),
  };
  const status = firstHttpStatus([
    record?.status,
    record?.statusCode,
    record?.code,
    nested?.code,
    nested?.status,
    cause?.status,
    cause?.code,
    responseRecord?.status,
  ]);
  if (status !== undefined) details.status = status;
  const code = firstProviderCode([record?.code, nested?.status, nested?.code, cause?.code]);
  if (code !== undefined) details.code = code;
  return details;
}

// Thrown when a Gemini attempt has not started replying in time. An overloaded
// model can hang for 30 seconds before answering 503, so the attempt is cut
// short and the next one gets the remaining time.
export class FirstResponseTimeoutError extends Error {
  constructor(seconds: number) {
    super(`Gemini did not start replying within ${seconds} seconds.`);
    this.name = 'FirstResponseTimeoutError';
  }
}

// Gemini answers a temporary overload with 429, 500, 503 or 504. These are worth
// retrying, as is an attempt that never started replying; anything else (bad
// request, our own overall deadline) is not.
export function isTransientGeminiError(error: unknown) {
  if (error instanceof FirstResponseTimeoutError) return true;
  const record = asRecord(error);
  if (!record || record.name === 'AbortError') return false;
  const nested = asRecord(record.error);
  const status = firstHttpStatus([record.status, record.code, nested?.code, nested?.status]);
  if (status !== undefined) return [429, 500, 502, 503, 504].includes(status);
  const text = `${typeof record.message === 'string' ? record.message : ''} ${typeof nested?.status === 'string' ? nested.status : ''}`;
  return /\b(UNAVAILABLE|RESOURCE_EXHAUSTED|DEADLINE_EXCEEDED|high demand|overloaded)\b/i.test(text);
}

export function secretsMatch(provided: string | undefined, expected: string) {
  if (!provided) return false;
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  return providedBuffer.length === expectedBuffer.length && timingSafeEqual(providedBuffer, expectedBuffer);
}

// Supabase RPCs raise named errors (for example household_full); returns the first of codes found in the message.
export function databaseErrorCode(error: { message?: string } | null | undefined, codes: string[]) {
  return codes.find((code) => error?.message?.includes(code));
}

import type express from 'express';

export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function logEvent(event: string, requestId: string, details: Record<string, string | number | boolean> = {}) {
  console.info(JSON.stringify({ event, requestId, ...details }));
}

export function optionalText(value: unknown, maxLength: number) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, maxLength) : null;
}

export function sendError(response: express.Response, status: number, error: string, code?: string) {
  return response.status(status).json({ error, ...(code ? { code } : {}), requestId: response.locals.requestId });
}

export async function getAuthenticatedUser(request: express.Request, response: express.Response, supabase: any) {
  const token = request.header('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) {
    sendError(response, 401, 'Authentication is required.');
    return null;
  }

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    sendError(response, 401, 'Your session has expired. Please sign in again.');
    return null;
  }

  return { token, user: data.user };
}

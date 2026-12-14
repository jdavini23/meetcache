// Reads the { error, code } body the API sends with a failed response.
// Falls back to a friendly message when the body is missing or not JSON.
export async function readApiError(response: Response, fallback: string): Promise<{ message: string; code?: string }> {
  const body = await response.json().catch(() => null) as { error?: unknown; code?: unknown } | null;
  return {
    message: typeof body?.error === 'string' ? body.error : fallback,
    code: typeof body?.code === 'string' ? body.code : undefined,
  };
}

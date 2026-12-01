/**
 * Extract human-readable error message from Axios/NestJS API error responses.
 * Handles the platform HttpExceptionFilter envelope:
 *   { success: false, error: { code, message, details } }
 * as well as legacy/standard { message } shapes.
 */
export function getApiErrorMessage(err: unknown, fallback: string): string {
  const anyErr = err as any;
  const rawMessage =
    anyErr?.response?.data?.error?.message ??
    anyErr?.response?.data?.message ??
    anyErr?.message;

  if (Array.isArray(rawMessage)) {
    const joined = rawMessage.filter((item) => typeof item === 'string' && item.trim()).join('. ');
    if (joined) return joined;
  }

  if (typeof rawMessage === 'string' && rawMessage.trim()) {
    // Avoid surfacing raw Axios status summary when server body exists
    if (!/^Request failed with status code \d+$/i.test(rawMessage.trim())) {
      return rawMessage.trim();
    }
  }

  return fallback;
}

/**
 * Determine whether an API error represents a deletion restriction / conflict / permission denial.
 */
export function isDeleteRestrictionError(err: unknown): boolean {
  const anyErr = err as any;
  const status = anyErr?.response?.status;
  const code = String(anyErr?.response?.data?.error?.code || '').toUpperCase();

  if (status === 400 || status === 403 || status === 409 || status === 422) {
    return true;
  }

  if (
    code.includes('CONFLICT') ||
    code.includes('BAD_REQUEST') ||
    code.includes('FORBIDDEN') ||
    code.includes('RESTRICT') ||
    code === 'P2003'
  ) {
    return true;
  }

  return false;
}

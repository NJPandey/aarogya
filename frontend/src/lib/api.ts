import { getLocalApiHandler, type ApiOptions } from './local-api-bridge';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * Same-origin API client. Next.js rewrites `/api/*` to the NestJS service.
 * On session expiry we broadcast an event so AuthProvider can return to login.
 */
export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const local = getLocalApiHandler();
  if (local) {
    try {
      return await local<T>(path, options);
    } catch (cause) {
      // The browser-local engine throws AppError-shaped objects. Normalise
      // them to the same ApiError the fetch path produces.
      const localError = cause as {
        status?: unknown;
        code?: unknown;
        message?: unknown;
        details?: unknown;
      };
      if (typeof localError?.status === 'number') {
        const error = new ApiError(
          localError.status,
          typeof localError.code === 'string' ? localError.code : 'REQUEST_FAILED',
          typeof localError.message === 'string'
            ? localError.message
            : `Request failed with status ${localError.status}.`,
          localError.details,
        );
        const isCredentialAttempt =
          path.startsWith('/auth/login') || path.startsWith('/auth/demo');
        if (error.status === 401 && !isCredentialAttempt && typeof window !== 'undefined') {
          window.dispatchEvent(new Event('aarogya:unauthorized'));
        }
        throw error;
      }
      throw cause;
    }
  }

  const hasBody = options.body !== undefined;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: hasBody ? { 'Content-Type': 'application/json' } : undefined,
      body: hasBody ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
    throw new ApiError(0, 'NETWORK_ERROR', 'We couldn’t reach the clinic server. Check your connection and try again.');
  }

  const text = await response.text();
  let payload: any = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const error = new ApiError(
      response.status,
      payload?.error?.code ?? 'REQUEST_FAILED',
      payload?.error?.message ?? `Request failed with status ${response.status}.`,
      payload?.error?.details,
    );
    const isCredentialAttempt =
      path.startsWith('/auth/login') || path.startsWith('/auth/demo');
    if (response.status === 401 && !isCredentialAttempt && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('aarogya:unauthorized'));
    }
    throw error;
  }
  return payload as T;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const details = error.details;
    if (Array.isArray(details) && details.length > 0) {
      const first = details[0] as { message?: string };
      if (first?.message) return `${error.message} ${first.message}`;
    }
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}

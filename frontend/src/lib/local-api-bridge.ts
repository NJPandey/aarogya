export interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

export type LocalApiHandler = <T>(path: string, options: ApiOptions) => Promise<T>;

let handler: LocalApiHandler | null = null;

/**
 * The Next/Docker build never connects this bridge, so `api()` performs real
 * same-origin fetch calls. The Vite GitHub Pages entry registers a local
 * sql.js-backed handler before rendering the app.
 */
export function registerLocalApiHandler(next: LocalApiHandler | null): void {
  handler = next;
}

export function getLocalApiHandler(): LocalApiHandler | null {
  return handler;
}

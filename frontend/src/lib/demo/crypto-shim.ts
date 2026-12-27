/** Browser implementation of the only node:crypto API backend services use. */
export function randomUUID(): string {
  return globalThis.crypto.randomUUID();
}

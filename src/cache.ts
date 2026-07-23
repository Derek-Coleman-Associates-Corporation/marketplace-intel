/** Tiny in-memory TTL cache. Distro secdb blobs are megabytes; re-fetching
 * them per tool call would make an agent loop miserable. */
const store = new Map<string, { at: number; value: unknown }>();

export const DEFAULT_TTL_MS = 15 * 60 * 1000;

export async function cached<T>(
  key: string,
  fn: () => Promise<T>,
  ttlMs: number = DEFAULT_TTL_MS,
): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const value = await fn();
  store.set(key, { at: Date.now(), value });
  return value;
}

export function cacheClear(): void {
  store.clear();
}

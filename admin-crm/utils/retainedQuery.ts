/**
 * The last value each query painted, so returning to a tab shows what it showed before
 * instead of an empty frame.
 *
 * Retention is bound to the API cache epoch: when cached business data is dropped (a
 * mutation, a socket invalidation, a sign-out) the retained values are worthless too, and
 * a stale one must never be painted again. Keyed by a caller-supplied string that names
 * the question, not the URL, so a view can keep its own vocabulary.
 *
 * Reading is pure, because the hook reads during render. Stale entries are not removed on
 * read; the bound evicts them, and a fresh write replaces them.
 */
const MAX_RETAINED = 40;

const retained = new Map<string, { epoch: number; value: unknown }>();

export function readRetained<T>(key: string, epoch: number): T | null {
  const entry = retained.get(key);
  if (!entry || entry.epoch !== epoch) return null;
  return entry.value as T;
}

export function writeRetained(key: string, value: unknown, epoch: number) {
  retained.delete(key);
  retained.set(key, { epoch, value });
  while (retained.size > MAX_RETAINED) {
    const oldest = retained.keys().next().value;
    if (oldest === undefined) break;
    retained.delete(oldest);
  }
}

export function retainedCount() {
  return retained.size;
}

export function clearRetained() {
  retained.clear();
}

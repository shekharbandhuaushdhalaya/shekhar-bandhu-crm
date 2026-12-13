/** Errors reach these hooks as `unknown`: fetch wrappers reject with plain objects, not always Error. */
export function messageOf(error: unknown, fallback: string): string {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message ? message : fallback;
}

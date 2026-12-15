/** A reference the API may return populated or as a bare id. */
export type Populated<T> = string | T;

export function populated<T>(value: Populated<T> | null | undefined): T | null {
  return value && typeof value === 'object' ? value : null;
}

export function refId<T extends { _id?: string }>(value: Populated<T> | null | undefined): string {
  const ref = populated(value);
  if (ref) return ref._id || '';
  return typeof value === 'string' ? value : '';
}

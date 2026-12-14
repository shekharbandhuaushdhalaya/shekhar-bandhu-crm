/**
 * Stable React key for a list row. Falls back to the position only when the item
 * carries no identity of its own, so reordering a fetched list cannot re-associate
 * row state (an open editor, a checkbox) with a different record.
 */
export function rowKey(item: unknown, position: number): string {
  const record = item as { id?: unknown; _id?: unknown; key?: unknown } | null | undefined;
  const value = record?.id ?? record?._id ?? record?.key;
  return value === undefined || value === null || value === '' ? String(position) : String(value);
}

/** The list routes answer with a bare array, a `{ data, page, totalPages }` page, or a named
 *  key (`{ customers: [...] }`) depending on the route's age; callers only need the rows. */
export type PagedPayload<T> = T[] | {
  data?: T[];
  page?: number;
  totalPages?: number;
  pagination?: { page?: number; pages?: number };
  [key: string]: unknown;
};

export const LIST_PAGE_LIMIT = 100;

export function rowsFrom<T>(payload: PagedPayload<T>, key?: string): T[] {
  if (Array.isArray(payload)) return payload;
  const named = key ? payload[key] : undefined;
  if (Array.isArray(named)) return named as T[];
  return Array.isArray(payload.data) ? payload.data : [];
}

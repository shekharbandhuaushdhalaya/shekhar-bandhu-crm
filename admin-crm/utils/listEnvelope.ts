// The API has three list envelopes in the wild and they are all legitimate
// history, not design: `{ data, total, page, limit, totalPages }` (invoices,
// contacts, raw materials), `{ items, total, page, limit, totalPages }`
// (parts of manufacturing) and `{ data, pagination: { page, limit, total,
// pages } }` (challans). Endpoints also answer with a bare array when no page
// is asked for. Normalising here keeps every caller from learning the
// difference.

export type PaginationEnvelope = {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
  pages?: number;
};

export type ListEnvelope<T> =
  | T[]
  | {
      data?: T[];
      items?: T[];
      total?: number;
      page?: number;
      limit?: number;
      totalPages?: number;
      pagination?: PaginationEnvelope;
    };

export type NormalizedPage<T> = {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

function positiveInt(value: unknown, fallback: number): number {
  const parsed = Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function toRows<T>(value: ListEnvelope<T> | null | undefined): T[] {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  if (Array.isArray(value.data)) return value.data;
  if (Array.isArray(value.items)) return value.items;
  return [];
}

export function toPage<T>(value: ListEnvelope<T> | null | undefined, page = 1, limit = 50): NormalizedPage<T> {
  const rows = toRows(value);
  const requestedPage = positiveInt(page, 1);
  const requestedLimit = positiveInt(limit, 50);

  if (Array.isArray(value) || !value) {
    return {
      data: rows,
      total: rows.length,
      page: requestedPage,
      limit: requestedLimit,
      totalPages: Math.max(1, Math.ceil(rows.length / requestedLimit)),
    };
  }

  const nested = value.pagination || {};
  const resolvedLimit = positiveInt(nested.limit ?? value.limit, requestedLimit);
  const resolvedPage = positiveInt(nested.page ?? value.page, requestedPage);
  const total = positiveInt(nested.total ?? value.total, rows.length);
  const reportedPages = nested.pages ?? value.totalPages;
  const totalPages = positiveInt(reportedPages, Math.max(1, Math.ceil(total / resolvedLimit)));

  return { data: rows, total, page: resolvedPage, limit: resolvedLimit, totalPages };
}

/**
 * Merge a fetched page onto the rows already on screen. A first page replaces, because the
 * underlying record set may have changed; a later page appends, so a list that is being
 * read top to bottom does not reshuffle while the reader is in it.
 */
export function mergePage<T>(current: T[] | null, page: number, rowsForPage: T[]): T[] {
  if (page <= 1 || !current) return rowsForPage;
  return [...current, ...rowsForPage];
}

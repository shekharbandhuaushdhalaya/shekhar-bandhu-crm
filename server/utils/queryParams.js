/**
 * The query names every route accepts, and the older names it still honours.
 *
 * A caller should be able to send `from`, `to` and `search` to any endpoint. Routes that grew up
 * with `startDate`, `dateFrom`, `q` or `query` keep reading those too, so nothing that works today
 * stops working; what changes is that the canonical name is understood as well.
 *
 * See docs/API_CONVENTIONS.md for the table and for the decisions still open.
 */

const DATE_FROM_NAMES = ['from', 'startDate', 'dateFrom'];
const DATE_TO_NAMES = ['to', 'endDate', 'dateTo'];
const SEARCH_NAMES = ['search', 'q', 'query', 'name'];

/** The first of `names` present in the query with a non-empty value, or undefined. */
function firstQueryValue(query, names) {
  for (const name of names) {
    const value = query?.[name];
    if (value === undefined || value === null) continue;
    if (typeof value === 'string' && value.trim() === '') continue;
    return value;
  }
  return undefined;
}

/**
 * { from, to } from whichever names the caller used.
 *
 * Validation stays with the route: some endpoints require both ends, some allow one, and that
 * difference is a property of the endpoint rather than of the name.
 */
function readDateRange(query) {
  return {
    from: firstQueryValue(query, DATE_FROM_NAMES),
    to: firstQueryValue(query, DATE_TO_NAMES),
  };
}

/** The search term from whichever name the caller used. */
function readSearch(query) {
  return firstQueryValue(query, SEARCH_NAMES);
}

/** Whether the caller asked for a page at all. */
function hasPagination(query) {
  return query?.page !== undefined || query?.limit !== undefined;
}

/** { page, limit, skip, paginated } with the bounding each list endpoint was already doing. */
function readPagination(query, { defaultLimit = 50, maxLimit = 100 } = {}) {
  const requestedPage = Number.parseInt(query?.page, 10);
  const requestedLimit = Number.parseInt(query?.limit, 10);
  const page = Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const limit =
    Number.isFinite(requestedLimit) && requestedLimit > 0
      ? Math.min(maxLimit, requestedLimit)
      : Math.min(maxLimit, defaultLimit);
  return { page, limit, skip: (page - 1) * limit, paginated: hasPagination(query) };
}

module.exports = {
  DATE_FROM_NAMES,
  DATE_TO_NAMES,
  SEARCH_NAMES,
  firstQueryValue,
  readDateRange,
  readSearch,
  hasPagination,
  readPagination,
};

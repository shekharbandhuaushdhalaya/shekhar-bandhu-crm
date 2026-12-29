/**
 * One place that reads a query string.
 *
 * Routes used to parse `req.query` by hand: `Math.max(1, Number.parseInt(req.query.page, 10) || 1)`
 * in twenty-five files, a stricter spelling in a few, `new Date(req.query.from)` wherever a date was
 * wanted. The differences were not decisions — they were copies. This module is the copy.
 *
 * `readSearch` and `readDateRange` live in `./queryParams`, which also holds the older names every
 * route still honours; they are re-exported here so a route has one import for its query.
 */
const { readSearch, readDateRange, hasPagination } = require('./queryParams');

const int = value => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * A positive page and a bounded limit, clamped rather than refused.
 *
 * This is what most list endpoints already did, spelled the same way: a bad `page` is page 1 and a
 * bad `limit` is the default, because a listing screen that sends nothing must still get a page.
 */
function readPagination(query, { defaultLimit = 50, maxLimit = 100 } = {}) {
  const requestedPage = int(query?.page);
  const requestedLimit = int(query?.limit);
  const page = requestedPage && requestedPage > 0 ? requestedPage : 1;
  const limit = requestedLimit && requestedLimit > 0
    ? Math.min(maxLimit, requestedLimit)
    : Math.min(maxLimit, defaultLimit);
  return { page, limit, skip: (page - 1) * limit, paginated: hasPagination(query) };
}

/**
 * The same two numbers, refused instead of clamped.
 *
 * A few endpoints would rather fail than quietly serve page 1 to a caller who asked for page -3;
 * they return the error message as a 400. `error` is null when the values are acceptable.
 */
function readStrictPagination(query, { defaultLimit = 50, maxLimit = 100 } = {}) {
  const rawPage = query?.page;
  const rawLimit = query?.limit;
  const page = rawPage === undefined ? 1 : Number(rawPage);
  const limit = rawLimit === undefined ? defaultLimit : Number(rawLimit);
  const acceptable = Number.isSafeInteger(page) && page >= 1
    && Number.isSafeInteger(limit) && limit >= 1 && limit <= maxLimit;
  return {
    page,
    limit,
    skip: acceptable ? (page - 1) * limit : 0,
    error: acceptable ? null : `Pagination must use a positive page and a limit from 1 to ${maxLimit}`,
  };
}

/**
 * A bounded integer from whichever of `names` the caller used, or `fallback` when absent or
 * unusable. Used for the window parameters that are not pagination: `days`, `months`, `top`.
 */
function readInt(query, names, { fallback = null, min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const name = names.find(candidate => query?.[candidate] !== undefined);
  if (!name) return fallback;
  const parsed = int(query[name]);
  if (parsed === null) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

/** A value from a fixed set, or `fallback`. Case-sensitive on purpose: the sets are literals. */
function readEnum(query, names, allowed, { fallback = null } = {}) {
  const name = names.find(candidate => query?.[candidate] !== undefined);
  if (!name) return fallback;
  const value = String(query[name]);
  return allowed.includes(value) ? value : fallback;
}

/** `true`, `false`, or `undefined` when the caller said nothing usable. */
function readBoolean(query, names = []) {
  const name = names.find(candidate => query?.[candidate] !== undefined);
  if (!name) return undefined;
  const value = String(query[name]).toLowerCase();
  if (['true', '1', 'yes'].includes(value)) return true;
  if (['false', '0', 'no'].includes(value)) return false;
  return undefined;
}

module.exports = {
  readSearch,
  readDateRange,
  hasPagination,
  readPagination,
  readStrictPagination,
  readInt,
  readEnum,
  readBoolean,
};

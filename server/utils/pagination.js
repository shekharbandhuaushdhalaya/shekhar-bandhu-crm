'use strict';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 1000;
const ERROR_CODE = 'INVALID_PAGINATION';

function paginationError(field, message) {
  const error = new Error(message);
  error.status = 400;
  error.statusCode = 400;
  error.code = ERROR_CODE;
  error.field = field;
  return error;
}

function positiveInteger(value, field, fallback) {
  if (value === undefined || value === null) return fallback;

  let parsed;
  if (typeof value === 'number') {
    parsed = value;
  } else if (typeof value === 'string' && /^\\d+$/.test(value.trim())) {
    parsed = Number(value.trim());
  } else {
    throw paginationError(field, `${field} must be a positive whole number`);
  }

  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw paginationError(field, `${field} must be a positive whole number`);
  }
  return parsed;
}

/**
 * Parse optional page/limit parameters without silently coercing malformed
 * values. The result is suitable for Mongoose .skip()/.limit() calls.
 *
 * @param {Record<string, unknown>} query Express query object.
 * @param {{ defaultLimit?: number, maxLimit?: number }} options Bounds.
 * @returns {{ limit: number, skip: number, page: number }}
 * @throws {Error} With status/statusCode 400 and code INVALID_PAGINATION.
 */
function parsePagination(query = {}, options = {}) {
  const defaultLimit = options.defaultLimit ?? DEFAULT_LIMIT;
  const maxLimit = options.maxLimit ?? MAX_LIMIT;
  if (!Number.isSafeInteger(defaultLimit) || defaultLimit < 1 ||
      !Number.isSafeInteger(maxLimit) || maxLimit < 1 || defaultLimit > maxLimit) {
    throw new TypeError('Pagination defaults must be positive safe integers and defaultLimit must not exceed maxLimit');
  }

  if (!query || typeof query !== 'object' || Array.isArray(query)) {
    throw paginationError('query', 'Pagination query must be an object');
  }

  const limit = positiveInteger(query.limit, 'limit', defaultLimit);
  if (limit > maxLimit) {
    throw paginationError('limit', `limit must not exceed ${maxLimit}`);
  }
  const page = positiveInteger(query.page, 'page', 1);
  const skip = (page - 1) * limit;
  if (!Number.isSafeInteger(skip)) {
    throw paginationError('page', 'page is too large for the requested limit');
  }
  return { limit, skip, page };
}

module.exports = {
  DEFAULT_LIMIT,
  MAX_LIMIT,
  ERROR_CODE,
  parsePagination
};

/**
 * A stand-in for a mongoose query that supports any chained method.
 *
 * Route code legitimately chains in different orders (`.limit(n).lean()`,
 * `.select(...).limit(n).lean()`, `.sort(...).lean()`), so a mock that implements one
 * order breaks the moment a `.limit()` is added to the query. Every method here returns
 * the same object, and the object is thenable, so any chain resolves to the rows.
 */
function queryResult(value) {
  const query = {};
  for (const method of ['select', 'sort', 'populate', 'session', 'lean', 'limit', 'skip', 'collation', 'distinct']) {
    query[method] = jest.fn(() => query);
  }
  query.then = (onFulfilled, onRejected) => Promise.resolve(value).then(onFulfilled, onRejected);
  query.catch = onRejected => Promise.resolve(value).catch(onRejected);
  return query;
}

module.exports = { queryResult };

/**
 * Adds a no-op `limit()` to a mocked query.
 *
 * Routes now bound their reads, and the bound is applied directly to the `find()` result,
 * so a mock written as `{ lean: ... }` or `{ select: ... }` needs one more method. Wrapping
 * keeps the test's own shape and assertions instead of rewriting every literal.
 */
function withLimit(query) {
  if (query && typeof query === 'object' && typeof query.limit !== 'function') {
    query.limit = () => query;
  }
  return query;
}

module.exports = { queryResult, withLimit };

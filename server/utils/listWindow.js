const { parsePagination } = require('./pagination');

// Pagination used to be opt-in: a client that omitted page/limit got the whole
// collection, so the endpoint's memory use grew with the firm's history even
// though the screen only ever showed a page. It is now the default, and a client
// that does not ask for a page still gets a window - plus X-Total-Count, so the
// truncation is visible instead of silent.
function parseListWindow(query = {}, options = {}) {
  const paginated = query.page !== undefined || query.limit !== undefined;
  return { ...parsePagination(query, options), paginated };
}

// Returns null after answering 400, so a handler reads as two lines:
//   const window = readListWindow(req, res, { defaultLimit: 50, maxLimit: 100 });
//   if (!window) return;
function readListWindow(req, res, options = {}) {
  try {
    return parseListWindow(req.query, options);
  } catch (error) {
    if (error && error.code === 'INVALID_PAGINATION') {
      res.status(400).json({
        error: error.message,
        code: 'INVALID_PAGINATION',
        ...(error.field ? { field: error.field } : {}),
      });
      return null;
    }
    throw error;
  }
}

// `key` keeps each endpoint's existing envelope: some answer `{ items }`, some
// `{ data }`. A client that did not ask for a page still receives a bare array.
function sendList(res, { items, total, window, key = 'items' }) {
  res.set('X-Total-Count', String(total));
  if (!window.paginated) return res.json(items);
  return res.json({
    [key]: items,
    total,
    page: window.page,
    limit: window.limit,
    totalPages: Math.ceil(total / window.limit),
  });
}

module.exports = { parseListWindow, readListWindow, sendList };

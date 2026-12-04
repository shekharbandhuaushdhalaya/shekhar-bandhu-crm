function normalizeInvoicePagination(page, limit) {
  const parsedPage = typeof page === 'string' && /^\\d+$/.test(page)
    ? Number.parseInt(page, 10)
    : Number.NaN;
  const isPaginated = Number.isSafeInteger(parsedPage) && parsedPage > 0;

  const parsedLimit = typeof limit === 'string' && /^\\d+$/.test(limit)
    ? Number.parseInt(limit, 10)
    : 50;
  const limitNum = Number.isSafeInteger(parsedLimit)
    ? Math.min(100, Math.max(1, parsedLimit))
    : 50;

  return {
    isPaginated,
    pageNum: isPaginated ? parsedPage : null,
    limitNum
  };
}

module.exports = { normalizeInvoicePagination };

/**
 * Feed every document matching `baseQuery` to `onPage`, one page at a time.
 *
 * For a read that must see every row — a reconciliation, not a list — a cap gives a
 * wrong answer. Paging gives the right answer without holding the collection in memory.
 *
 * Pages are cut on `_id` rather than `skip`: a skip costs the database a walk over every
 * row before the page, so the last page of a large collection is the slowest one.
 */
async function eachPage(baseQuery, onPage, { pageSize = 1000 } = {}) {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1) throw new Error('pageSize must be a positive integer');
  let lastId = null;
  for (;;) {
    let query = baseQuery.clone().sort({ _id: 1 }).limit(pageSize).lean();
    if (lastId) query = query.where('_id').gt(lastId);
    const page = await query;
    if (!page.length) return;
    await onPage(page);
    if (page.length < pageSize) return;
    lastId = page[page.length - 1]._id;
  }
}

module.exports = { eachPage };

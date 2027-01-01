const fs = require('fs');
const path = require('path');
const { measure } = require('../scripts/measure-unbounded-reads');

// A find() on a collection that grows with every transaction reads more rows as
// the firm ages: the endpoint gets slower each month and eventually exhausts
// memory. New reads must either window the result or say why they cannot, with
// an `unbounded-ok: <reason>` comment on the line above.
//
// The count is split in two because the fixes are not interchangeable. A *list*
// read is fixed by a cap. A *totals* read is not: the handler sums the rows, so
// a cap returns a smaller, wrong number with no error — the failure mode is a
// wrong balance on a statement, which is worse than a slow page. The two buckets
// therefore have separate baselines, and capping a totals read does not make its
// number go down until the sum moves into the database.
const BASELINE = path.join(__dirname, 'unboundedReadBaseline.json');

describe('unbounded read ratchet', () => {
  const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));

  for (const bucket of ['list', 'totals']) {
    test(`no route adds an unbounded ${bucket} read on a growing collection`, () => {
      const current = measure().buckets[bucket];
      const offenders = Object.entries(current)
        .filter(([file, count]) => count > (baseline[bucket].per[file] || 0))
        .map(([file, count]) => `${file}: ${count} (baseline ${baseline[bucket].per[file] || 0})`);
      expect(offenders).toEqual([]);
    });

    test(`the ${bucket} baseline is pruned when a read is fixed`, () => {
      const current = measure().buckets[bucket];
      const stale = Object.entries(baseline[bucket].per)
        .filter(([file, count]) => (current[file] || 0) < count)
        .map(([file, count]) => `${file}: baseline ${count}, now ${current[file] || 0}`);
      expect(stale).toEqual([]);
    });
  }

  test('the list bucket is empty and stays empty', () => {
    // Every list read on a growing collection is now windowed or carries a
    // reason. This is the end state, not a target: a new list read fails here
    // rather than quietly joining a baseline.
    expect(measure().sites.filter(site => site.bucket === 'list')).toEqual([]);
  });

  test('every remaining totals read carries a written reason', () => {
    // The totals bucket cannot reach zero: a reconciliation has to compare every
    // movement, and a commission ledger has to cover every order. What it can do
    // is stop growing. So the assertion is not a number - it is that each site
    // still in the bucket says, in the code, why a cap would be wrong.
    const { sites } = measure();
    const unreasoned = sites
      .filter(site => site.bucket === 'totals')
      .filter(site => {
        const lines = fs.readFileSync(path.join(__dirname, '..', site.file), 'utf8').split('\n');
        const context = lines.slice(Math.max(0, site.line - 7), site.line).join('\n');
        return !/totals-ok:\s*\S/.test(context);
      })
      .map(site => `${site.file}:${site.line}`);
    expect(unreasoned).toEqual([]);
  });

  test('both buckets are empty, and the classifier can still tell them apart', () => {
    const { buckets } = measure();
    // The end state: every hot-collection read in `routes/` is windowed, paged, or
    // computed by the database. A new unbounded one lands in a bucket and fails above.
    expect(buckets.list).toEqual({});
    expect(buckets.totals).toEqual({});

    // A guard on the classifier, not on the code: if it ever filed every read as a list
    // read, the totals baseline would empty out and nobody would notice.
    const { isTotalsHandler, isTotalsMarked } = require('../scripts/measure-unbounded-reads');
    expect(isTotalsHandler('const rows = await Payment.find(match).lean(); const total = rows.reduce((sum, row) => sum + row.amount, 0);')).toBe(true);
    expect(isTotalsHandler('const rows = await Payment.find(match).limit(25).lean(); res.json(rows);')).toBe(false);
    expect(isTotalsMarked('// totals-ok: a reconciliation reads every movement')).toBe(true);
  });

  test('a cursor handed to eachPage is bounded, and is not counted', () => {
    // Two sites sat in the totals bucket for months because the cursor and the call
    // that pages it are separate statements. The count read as debt that nobody could
    // pay, so the number stopped meaning anything.
    const { isPaged } = require('../scripts/measure-unbounded-reads');
    const assigned = [
      "const movements = Payment.find({ status: 'paid' });",
      'await eachPage(movements, page => collector.add(page));',
    ].join('\n');
    expect(isPaged(assigned, { index: assigned.indexOf('Payment.find(') })).toBe(true);

    const inline = 'await eachPage(Payment.find({}), page => collector.add(page));';
    expect(isPaged(inline, { index: inline.indexOf('Payment.find(') })).toBe(true);

    const unread = "const movements = Payment.find({ status: 'paid' });";
    expect(isPaged(unread, { index: unread.indexOf('Payment.find(') })).toBe(false);
  });
});

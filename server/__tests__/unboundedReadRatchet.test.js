const fs = require('fs');
const path = require('path');
const { measure } = require('../scripts/measure-unbounded-reads');

// A find() on a collection that grows with every transaction reads more rows as
// the firm ages: the endpoint gets slower each month and eventually exhausts
// memory. New reads must either window the result or say why they cannot, with
// an `unbounded-ok: <reason>` comment on the line above.
const BASELINE = path.join(__dirname, 'unboundedReadBaseline.json');

describe('unbounded read ratchet', () => {
  const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));

  test('no route adds an unbounded read on a growing collection', () => {
    const current = measure();
    const offenders = Object.entries(current)
      .filter(([file, count]) => count > (baseline[file] || 0))
      .map(([file, count]) => `${file}: ${count} (baseline ${baseline[file] || 0})`);

    expect(offenders).toEqual([]);
  });

  test('the baseline is pruned when a read is windowed', () => {
    const current = measure();
    const stale = Object.entries(baseline)
      .filter(([file, count]) => (current[file] || 0) < count)
      .map(([file, count]) => `${file}: baseline ${count}, now ${current[file] || 0}`);

    expect(stale).toEqual([]);
  });
});

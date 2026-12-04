const test = require('node:test');
const assert = require('node:assert/strict');
const { getDashboardDateBounds } = require('../.test-dist/utils/dashboardDateRanges.js');

test('last-month range includes the entire final calendar day', () => {
  const { from, to } = getDashboardDateBounds('lastMonth', new Date('2026-12-04T12:00:00.000Z'));
  assert.equal(from, new Date(2026, 10, 1, 0, 0, 0, 0).toISOString());
  assert.equal(to, new Date(2026, 11, 0, 23, 59, 59, 999).toISOString());
  assert.equal(new Date(to).getHours(), 23);
  assert.equal(new Date(to).getMinutes(), 59);
});

test('this-month and this-quarter ranges end at the supplied current instant', () => {
  const now = new Date('2026-12-04T12:34:56.000Z');
  assert.deepEqual(getDashboardDateBounds('thisMonth', now), {
    from: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(),
    to: now.toISOString(),
  });
  assert.deepEqual(getDashboardDateBounds('thisQuarter', now), {
    from: new Date(now.getFullYear(), 9, 1).toISOString(),
    to: now.toISOString(),
  });
});

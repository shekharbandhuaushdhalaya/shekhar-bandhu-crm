const test = require('node:test');
const assert = require('node:assert/strict');

const {
  readRetained,
  writeRetained,
  retainedCount,
  clearRetained,
} = require('../.test-dist/utils/retainedQuery.js');

test.beforeEach(() => clearRetained());

test('a retained value is returned while the cache epoch is unchanged', () => {
  writeRetained('trial-balance::', { rows: 3 }, 7);
  assert.deepEqual(readRetained('trial-balance::', 7), { rows: 3 });
});

test('an invalidated cache epoch discards the retained value instead of painting stale numbers', () => {
  writeRetained('trial-balance::', { rows: 3 }, 7);
  assert.equal(readRetained('trial-balance::', 8), null);
});

test('a stale entry does not shadow the fresh answer written under the same key', () => {
  writeRetained('profit-and-loss::', { netProfitMinor: 100 }, 1);
  assert.equal(readRetained('profit-and-loss::', 2), null);
  writeRetained('profit-and-loss::', { netProfitMinor: 250 }, 2);
  assert.deepEqual(readRetained('profit-and-loss::', 2), { netProfitMinor: 250 });
  assert.equal(retainedCount(), 1);
});

test('keys name the question, so two periods are retained separately', () => {
  writeRetained('balance-sheet:2026-03-31', { totalMinor: 1 }, 1);
  writeRetained('balance-sheet:2026-04-30', { totalMinor: 2 }, 1);
  assert.deepEqual(readRetained('balance-sheet:2026-03-31', 1), { totalMinor: 1 });
  assert.deepEqual(readRetained('balance-sheet:2026-04-30', 1), { totalMinor: 2 });
});

test('retention is bounded so a long session cannot keep every report it ever opened', () => {
  for (let index = 0; index < 45; index += 1) writeRetained(`key-${index}`, index, 1);
  assert.equal(retainedCount(), 40);
  assert.equal(readRetained('key-0', 1), null);
  assert.equal(readRetained('key-44', 1), 44);
});

test('writing an existing key keeps it once and moves it to the recent end', () => {
  writeRetained('journals', 1, 1);
  writeRetained('journals', 2, 1);
  assert.equal(retainedCount(), 1);
  assert.equal(readRetained('journals', 1), 2);
});

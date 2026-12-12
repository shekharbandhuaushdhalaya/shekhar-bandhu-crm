const test = require('node:test');
const assert = require('node:assert/strict');

const { toRows, toPage } = require('../.test-dist/utils/listEnvelope.js');

test('a bare array is its own page', () => {
  assert.deepEqual(toRows([1, 2]), [1, 2]);
  assert.deepEqual(toPage([1, 2], 2, 1), { data: [1, 2], total: 2, page: 2, limit: 1, totalPages: 2 });
});

test('the data envelope is read from the top level', () => {
  const envelope = { data: ['a'], total: 41, page: 3, limit: 20, totalPages: 3 };
  assert.deepEqual(toRows(envelope), ['a']);
  assert.deepEqual(toPage(envelope), { data: ['a'], total: 41, page: 3, limit: 20, totalPages: 3 });
});

test('the items envelope used by manufacturing reads the same', () => {
  const envelope = { items: ['x', 'y'], total: 2, page: 1, limit: 50, totalPages: 1 };
  assert.deepEqual(toRows(envelope), ['x', 'y']);
  assert.equal(toPage(envelope).total, 2);
});

test('the nested pagination envelope used by challans is normalised', () => {
  const envelope = { data: ['c'], pagination: { page: 4, limit: 30, total: 91, pages: 4 } };
  assert.deepEqual(toPage(envelope, 1, 50), { data: ['c'], total: 91, page: 4, limit: 30, totalPages: 4 });
});

test('missing counters fall back to what the rows prove', () => {
  assert.deepEqual(toPage({ data: [1, 2, 3] }, 1, 2), { data: [1, 2, 3], total: 3, page: 1, limit: 2, totalPages: 2 });
});

test('null, undefined and empty payloads yield an empty page rather than throwing', () => {
  assert.deepEqual(toRows(null), []);
  assert.deepEqual(toPage(undefined).data, []);
  assert.deepEqual(toPage({}).data, []);
});

test('junk counters do not become NaN', () => {
  const page = toPage({ data: [1], total: 'nope', page: '0', limit: -3, totalPages: null });
  assert.equal(page.total, 1);
  assert.equal(page.page, 1);
  assert.equal(page.limit, 50);
  assert.equal(page.totalPages, 1);
});

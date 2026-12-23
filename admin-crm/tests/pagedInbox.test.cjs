const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { mergePage } = require('../.test-dist/utils/listEnvelope.js');

const inbox = path.join(__dirname, '..', 'app', 'approval-centre', 'decisions.tsx');
const screen = fs.readFileSync(inbox, 'utf8');

test('a first page replaces whatever was on screen', () => {
  assert.deepEqual(mergePage(['a', 'b'], 1, ['c']), ['c']);
  assert.deepEqual(mergePage(null, 1, ['c']), ['c']);
});

test('a later page appends, so rows above the reader keep their place', () => {
  assert.deepEqual(mergePage(['a', 'b'], 2, ['c', 'd']), ['a', 'b', 'c', 'd']);
});

test('the inbox asks for one page at a time instead of a hundred rows at once', () => {
  assert.match(screen, /listDecisions\(status, \{ page: nextPage, limit: PAGE_SIZE \}\)/);
  assert.match(screen, /const PAGE_SIZE = \d+;/);
});

test('the inbox says how many requests it has shown, and offers the rest', () => {
  assert.match(screen, /Showing \$\{rows\.length\} of \$\{total\}/);
  assert.match(screen, /label="Load more"/);
  assert.match(screen, /rows\.length < total/);
});

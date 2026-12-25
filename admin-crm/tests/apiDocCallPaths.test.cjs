const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const script = path.join(__dirname, '..', 'scripts', 'list-unused-api-functions.js');
const { collect } = require(script);

const rows = collect().rows;

test('every listed call is a verb and a path', () => {
  for (const row of rows) {
    assert.match(row.call, /^(GET|POST|PUT|PATCH|DELETE) \/./, `${row.domain}:${row.name} reads "${row.call}"`);
  }
});

test('a query helper never becomes a path parameter', () => {
  // `/leads${query}` used to print as `GET /leads:id`, a route that does not exist.
  for (const row of rows) {
    assert.doesNotMatch(row.call, /[A-Za-z0-9]:id/, `${row.domain}:${row.name} invents a path segment: "${row.call}"`);
  }
});

test('a real path parameter still prints', () => {
  const withId = rows.filter((row) => row.call.includes('/:id'));
  assert.ok(withId.length > 0, 'no listed function keeps a path parameter');
});

test('the document on disk matches the code', () => {
  assert.doesNotThrow(() => execFileSync(process.execPath, [script, '--check'], { cwd: path.join(__dirname, '..'), stdio: 'pipe' }));
});

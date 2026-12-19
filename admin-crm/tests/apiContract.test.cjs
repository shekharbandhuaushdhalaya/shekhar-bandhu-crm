const test = require('node:test');
const assert = require('node:assert/strict');

const { check, normaliseClientPath, routeAnswers } = require('../scripts/api-contract.cjs');

// Floors, not exact counts: the check is worthless if a parser silently returns nothing, and a
// "0 unmatched" over an empty call list would pass forever.
const MIN_SERVER_ROUTES = 500;
const MIN_CLIENT_CALLS = 300;

test('every request the client makes is answered by a mounted server route', () => {
  const { routes, calls, unmatched, dynamic } = check();

  assert.ok(
    routes.length >= MIN_SERVER_ROUTES,
    `parsed only ${routes.length} server routes; the router walker is probably broken`
  );
  assert.ok(
    calls.length >= MIN_CLIENT_CALLS,
    `parsed only ${calls.length} client calls; the domain scanner is probably broken`
  );

  const report = unmatched.map(call => `${call.method} ${call.path} (${call.file}:${call.line})`);
  assert.deepEqual(report, [], 'client calls with no server route');

  // The unverifiable set is small and known: paths built from a variable.
  assert.ok(dynamic.length <= 5, `too many unverifiable paths: ${dynamic.map(c => c.path).join(', ')}`);
});

test('a client placeholder does not borrow a literal sibling route', () => {
  // `/customers/${id}` must not be satisfied by `/customers/export-csv`; that is exactly the shape
  // of the six 404s this check was written to find.
  const call = { method: 'GET', path: '/customers/:param' };
  assert.equal(routeAnswers({ method: 'GET', path: '/api/customers/export-csv' }, call), false);
  assert.equal(routeAnswers({ method: 'GET', path: '/api/customers/:id' }, call), true);
  assert.equal(routeAnswers({ method: 'POST', path: '/api/customers/:id' }, call), false);
});

test('path normalisation keeps segments and drops query helpers', () => {
  assert.equal(normaliseClientPath('/challans/${id}'), '/challans/:param');
  assert.equal(normaliseClientPath('/challans/${id}?page=1'), '/challans/:param');
  assert.equal(normaliseClientPath('/customers${query}'), '/customers');
  assert.equal(normaliseClientPath('/accounting/accounts${rangeQuery(from, to, { type })}'), '/accounting/accounts');
  assert.equal(normaliseClientPath('/journal-entries/${encodeURIComponent(entryId)}/reverse'), '/journal-entries/:param/reverse');
  assert.equal(normaliseClientPath('/'), '/');
});

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(
  path.join(__dirname, '../routes/manufacturing/batchProductions/readViews.js'),
  'utf8'
);

function routeSource(pathFragment) {
  const start = source.indexOf(pathFragment);
  if (start < 0) throw new Error('Route source was not found: ' + pathFragment);
  const nextRoute = source.indexOf('\nrouter.', start + pathFragment.length);
  return source.slice(start, nextRoute < 0 ? source.length : nextRoute);
}

describe('batch traceability read batching', () => {
  test('genealogy resolves all raw-material lots with one bounded bulk read', () => {
    const genealogy = routeSource("router.get('/:id/genealogy'");
    expect(genealogy).toMatch(/loadRawMaterialEntriesById\(/);
    expect(genealogy).not.toMatch(/RawMaterialEntry\.findById\(/);
  });

  test('BMR resolves lot and pharmacopoeia evidence through the batched read service', () => {
    const bmr = routeSource("router.get('/:id/bmr-report'");
    expect(bmr).toMatch(/loadBmrTraceabilityReadData\(/);
    expect(bmr).not.toMatch(/RawMaterialEntry\.findById\(/);
    expect(bmr).not.toMatch(/PharmacopoeiaEntry\.findOne\(/);
  });

  test('finished-batch genealogy search resolves lot evidence in one bulk read', () => {
    const search = routeSource("router.get('/genealogy/search'");
    expect(search).toMatch(/loadRawMaterialEntriesById\(/);
    expect(search).not.toMatch(/RawMaterialEntry\.findById\(/);
  });
});

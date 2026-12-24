/**
 * C5: the stocktake screen exists, speaks the API's language, and refuses to start a count it
 * cannot post.
 *
 * The arithmetic lives in features/stocktakes/stocktakeCopy.ts, so the interesting cases are
 * plain function calls; the screen and route are checked for the wiring a screenshot cannot.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const compiled = require('../.test-dist/features/stocktakes/stocktakeCopy.js');

test('a variance is written with its sign, never as a bare number', () => {
  assert.equal(compiled.formatVariance(3), '+3');
  assert.equal(compiled.formatVariance(-2), '−2');
  assert.equal(compiled.formatVariance(0), 'No difference');
  assert.equal(compiled.formatVariance(NaN), 'No difference');
});

test('the headline counts the drafts that already differ', () => {
  const stocktakes = [
    { status: 'draft', totalVarianceBoxes: 0 },
    { status: 'draft', totalVarianceBoxes: -4 },
    { status: 'completed', totalVarianceBoxes: 2 },
    { status: 'cancelled', totalVarianceBoxes: 0 },
  ];
  const summary = compiled.summarise(stocktakes);
  assert.deepEqual(summary, { drafts: 2, completed: 1, draftsWithVariance: 1 });
  assert.match(compiled.headline(summary), /2 counting, 1 with a difference/);
});

test('an empty list says so instead of counting zeroes', () => {
  assert.equal(compiled.headline(compiled.summarise([])), 'No stocktakes yet');
});

test('a completed count says the books agree when nothing moved', () => {
  const line = compiled.describeCount({ items: [{}, {}, {}], totalVarianceBoxes: 0 });
  assert.equal(line, '3 lines counted, books agree');
  assert.equal(compiled.describeCount({ items: [{}], totalVarianceBoxes: 1 }), '1 line counted, +1 against the books');
});

test('the form refuses a count it could not post, in form order', () => {
  const line = (over) => ({ ...compiled.emptyLine, ...over });
  assert.match(compiled.draftProblem('', [line({ productId: 'p', countedQty: '1' })]), /Choose the warehouse/);
  assert.match(compiled.draftProblem('w', [line({})]), /at least one product/);
  assert.match(compiled.draftProblem('w', [line({ productId: 'p', countedQty: '' })]), /quantity actually counted/);
  assert.match(compiled.draftProblem('w', [line({ productId: 'p', countedQty: '-1' })]), /quantity actually counted/);
  assert.match(
    compiled.draftProblem('w', [line({ productId: 'p', batchNo: 'B1', countedQty: '1' }), line({ productId: 'p', batchNo: 'b1', countedQty: '2' })]),
    /listed twice/,
  );
  assert.equal(compiled.draftProblem('w', [line({ productId: 'p', batchNo: 'B1', countedQty: '1' }), line({ productId: 'p', batchNo: 'B2', countedQty: '0' })]), '');
});

test('the payload keeps the counted zero a person entered', () => {
  const input = compiled.toStocktakeInput('w1', 'Main', [
    { productId: 'p1', productName: 'Chyawanprash', batchNo: ' B7 ', expectedQty: '10', countedQty: '0' },
    { productId: '', productName: '', batchNo: '', expectedQty: '', countedQty: '' },
  ], '  monthly  ');
  assert.equal(input.notes, 'monthly');
  assert.deepEqual(input.items, [
    { productId: 'p1', productName: 'Chyawanprash', batchNo: 'B7', expectedQty: 10, countedQty: 0 },
  ]);
});

test('the screen loads, completes and filters through the typed client', () => {
  const screen = read('screens/integrated/RouteScreen_stocktakes.tsx');
  assert.match(screen, /api\.getStocktakes/);
  assert.match(screen, /api\.completeStocktake\(stocktake\._id\)/);
  assert.match(screen, /can\('inventory:create'\)/);
  assert.match(screen, /can\('inventory:edit'\)/);
  assert.match(screen, /status: 'draft'|stocktake\.status === 'draft'/);
});

test('the route and the navigation entry point at the screen', () => {
  const route = read('app/stocktakes/index.tsx');
  assert.match(route, /RouteScreen_stocktakes/);
  const routes = read('constants/routes.ts');
  assert.match(routes, /path: '\/stocktakes'/);
  assert.match(routes, /permission: 'inventory:view'/);
  assert.match(routes, /'\/stocktakes'/);
});

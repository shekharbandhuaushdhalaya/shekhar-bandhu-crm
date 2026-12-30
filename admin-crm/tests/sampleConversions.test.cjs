/**
 * C8: the sample conversion screen exists, and repeats the server's own arithmetic.
 *
 * `GET /api/sample-conversions` computes the conversion rate with one `$group` over the filter and
 * also returns the record count; a client that recomputed a friendlier rate — or took the
 * denominator from the page it happens to hold — would disagree with the report managers read. The model's `no_conversion` status is in the enum and no route
 * sets it: the screen says so rather than hiding the filter.
 *
 * Pure functions live in features/sampleConversions/sampleCopy.ts.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const copy = require('../.test-dist/features/sampleConversions/sampleCopy.js');

const today = new Date(2026, 4, 10);
const record = (overrides) => ({
  _id: 's1',
  mrId: 'm1',
  mrName: 'Ravi',
  doctorId: 'd1',
  doctorName: 'Dr Mehta',
  productId: 'p1',
  productName: 'Dolo 650',
  samplesQtyGiven: 4,
  givenDate: new Date(2026, 4, 10).toISOString(),
  conversionStatus: 'pending',
  prescriptionOrderAmount: 0,
  ...overrides,
});

test('every status the model accepts is offered a label', () => {
  assert.deepEqual(copy.CONVERSION_STATUSES.map((row) => row.value), ['pending', 'converted', 'no_conversion']);
  assert.equal(copy.statusLabel('converted'), 'Converted');
  assert.equal(copy.statusLabel('weird'), 'Pending');
  assert.equal(copy.statusTone('converted'), 'success');
  assert.equal(copy.statusTone('no_conversion'), 'neutral');
});

test('age is counted in whole days and never goes negative', () => {
  assert.equal(copy.ageLabel(new Date(2026, 4, 10), today), 'today');
  assert.equal(copy.ageLabel(new Date(2026, 4, 9), today), 'yesterday');
  assert.equal(copy.ageLabel(new Date(2026, 3, 28), today), '12 days ago');
  assert.equal(copy.ageLabel(new Date(2026, 5, 1), today), 'today');
});

test('the headline shows the rate with the denominator the server used', () => {
  const list = { records: [record(), record({ _id: 's2', conversionStatus: 'converted' })], total: 2, totalSamplesGiven: 8, totalConverted: 1, conversionRatePercent: 50, totalPrescriptionRevenue: 1500 };
  assert.equal(copy.headline(list, (value) => `₹${value}`), '50.0% converted (1 of 2 converted), ₹1500 in prescriptions');
  const noRevenue = { ...list, totalPrescriptionRevenue: 0 };
  assert.equal(copy.headline(noRevenue, (value) => `₹${value}`), '50.0% converted (1 of 2 converted)');
  assert.equal(copy.headline({ records: [], total: 0, totalSamplesGiven: 0, totalConverted: 0, conversionRatePercent: 0, totalPrescriptionRevenue: 0 }, (v) => String(v)), 'No samples recorded for this filter');
  assert.equal(copy.headline(null, (v) => String(v)), 'No samples recorded for this filter');
});

test('the denominator is every record the filter matched, not the page on screen', () => {
  // 25 of 80 converted, and page one draws two of them: the rate must read 80, because a
  // rate over the visible page would change as the reader scrolls.
  const page = {
    records: [record(), record({ _id: 's2', conversionStatus: 'converted' })],
    total: 80,
    totalSamplesGiven: 320,
    totalConverted: 25,
    conversionRatePercent: 31.3,
    totalPrescriptionRevenue: 0,
  };
  assert.equal(copy.headline(page, (value) => `₹${value}`), '31.3% converted (25 of 80 converted)');
});

test('the row says the product, how many, and how long ago', () => {
  assert.equal(copy.describeRecord(record(), today), 'Dolo 650 · 4 samples · given today');
  assert.equal(copy.describeRecord(record({ samplesQtyGiven: 1, givenDate: new Date(2026, 4, 8).toISOString() }), today), 'Dolo 650 · 1 sample · given 2 days ago');
});

test('a sample record is refused without rep, doctor, product, or a positive count', () => {
  const draft = { mrId: 'm1', mrName: 'Ravi', doctorId: 'd1', doctorName: 'Dr', productId: 'p1', productName: 'Dolo', samplesQty: '2' };
  assert.equal(copy.sampleProblem(draft), '');
  assert.match(copy.sampleProblem({ ...draft, mrId: '' }), /medical representative/);
  assert.match(copy.sampleProblem({ ...draft, doctorId: '' }), /doctor/);
  assert.match(copy.sampleProblem({ ...draft, productId: '' }), /product/);
  assert.match(copy.sampleProblem({ ...draft, samplesQty: '0' }), /at least one/);
  assert.match(copy.sampleProblem({ ...draft, samplesQty: 'many' }), /at least one/);
  assert.deepEqual(copy.toSampleInput(draft), {
    mrId: 'm1', mrName: 'Ravi', doctorId: 'd1', doctorName: 'Dr', productId: 'p1', productName: 'Dolo', samplesQtyGiven: 2,
  });
});

test('a conversion worth nothing is refused, because the server would take it', () => {
  assert.match(copy.convertProblem(''), /cannot be told apart/);
  assert.match(copy.convertProblem('0'), /above zero/);
  assert.match(copy.convertProblem('-5'), /above zero/);
  assert.equal(copy.convertProblem('450'), '');
});

test('the screen names the one status no route can produce', () => {
  const screen = read('screens/integrated/RouteScreen_sample-conversions.tsx');
  assert.match(screen, /Samples/);
  assert.match(screen, /can\('mr:create'\)/);
  assert.match(screen, /can\('mr:edit'\)/);
  assert.match(screen, /api\.getSampleConversions\(/);
  assert.match(read('features/sampleConversions/ConvertSampleModal.tsx'), /api\.convertSample\(/);

  const serverCopy = read('../server/routes/crm/sampleConversions.js');
  assert.match(serverCopy, /conversionStatus:'pending'|conversionStatus: 'pending'/);
  assert.doesNotMatch(serverCopy, /no_conversion/);

  const clientCopy = read('features/sampleConversions/sampleCopy.ts');
  assert.match(clientCopy, /no route ever sets it/);
});

test('the route and the nav entry exist under Field', () => {
  assert.match(read('app/sample-conversions/index.tsx'), /RouteScreen_sample-conversions/);
  const routes = read('constants/routes.ts');
  assert.match(routes, /path: '\/sample-conversions', title: 'Samples'/);
  assert.match(routes, /navigationGroup: 'field'/);
});

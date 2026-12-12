const test = require('node:test');
const assert = require('node:assert/strict');

const {
  lineSubtotal,
  rowTotal,
  withDiscountPercent,
  withMrp,
  withNetRate,
} = require('../.test-dist/utils/invoiceLineModel.js');

test('typing an MRP keeps the discount and re-derives the net rate', () => {
  const line = withMrp({ discountPercent: 20 }, '100');
  assert.equal(line.mrp, 100);
  assert.equal(line.rate, 80);
  assert.equal(line.rateText, '80');
});

test('typing an MRP with no discount makes the rate equal the MRP', () => {
  const line = withMrp({}, '50');
  assert.equal(line.rate, 50);
});

test('clearing the MRP leaves the last net rate alone', () => {
  const line = withMrp({ rate: 42 }, '');
  assert.equal(line.mrp, 0);
  assert.equal(line.rate, 42);
});

test('typing a discount re-derives the rate from MRP', () => {
  const line = withDiscountPercent({ mrp: 200 }, '12.5');
  assert.equal(line.discountPercent, 12.5);
  assert.equal(line.rate, 175);
});

test('a discount without MRP falls back to the current rate as the base', () => {
  const line = withDiscountPercent({ rate: 100 }, '10');
  assert.equal(line.rate, 90);
});

test('typing a net rate back-solves the discount to one decimal', () => {
  const line = withNetRate({ mrp: 300 }, '200');
  assert.equal(line.rate, 200);
  assert.equal(line.discountPercent, 33.3);
  assert.equal(line.discountText, '33.3');
});

test('a net rate above MRP leaves the discount untouched', () => {
  const line = withNetRate({ mrp: 100, discountPercent: 10 }, '120');
  assert.equal(line.rate, 120);
  assert.equal(line.discountPercent, 10);
});

test('a line subtotal multiplies boxes, rate and packing', () => {
  assert.equal(lineSubtotal(3, 100, 12), 3600);
  assert.equal(lineSubtotal(3, 100), 300);
  assert.equal(lineSubtotal('', '', ''), 0);
});

test('a purchase row only carries GST when the mode is taxable', () => {
  assert.deepEqual(rowTotal(2, 100, 18, true), { base: 200, tax: 36, total: 236 });
  assert.deepEqual(rowTotal(2, 100, 18, false), { base: 200, tax: 0, total: 200 });
});

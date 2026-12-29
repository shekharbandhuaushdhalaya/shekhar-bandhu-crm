const test = require('node:test');
const assert = require('node:assert/strict');

const {
  addCharges,
  invoiceTotals,
  isGstActive,
  isIntraStateSupply,
  lineAmounts,
  splitTax,
  sumLines,
} = require('../.test-dist/utils/invoiceMath.js');

test('a line multiplies quantity in pieces by the net rate', () => {
  const line = lineAmounts({ qtyPcs: 10, rate: 12.5, gstRate: 12, mrp: 20 }, true);
  assert.equal(line.base, 125);
  assert.equal(line.tax, 15);
  assert.equal(line.mrpValue, 200);
  assert.equal(line.discount, 75);
});

test('a line without MRP reports the net value and no discount', () => {
  const line = lineAmounts({ qtyPcs: 4, rate: 50, gstRate: 5 }, true);
  assert.equal(line.mrpValue, 200);
  assert.equal(line.discount, 0);
});

test('a line outside a GST mode carries no tax', () => {
  assert.equal(lineAmounts({ qtyPcs: 2, rate: 100, gstRate: 18 }, false).tax, 0);
  assert.equal(isGstActive('composition'), false);
  assert.equal(isGstActive('pakka'), true);
});

test('line totals sum base, tax, MRP value and discount independently', () => {
  const totals = sumLines([
    lineAmounts({ qtyPcs: 2, rate: 100, gstRate: 18, mrp: 130 }, true),
    lineAmounts({ qtyPcs: 1, rate: 50, gstRate: 5 }, true),
  ]);
  assert.equal(totals.base, 250);
  assert.equal(totals.tax, 36 + 2.5);
  assert.equal(totals.mrpValue, 310);
  assert.equal(totals.discount, 60);
});

test('freight and cartage raise the base and are taxed at 18 percent', () => {
  const totals = addCharges({ base: 1000, tax: 0, mrpValue: 0, discount: 0 }, { freight: 100, cartage: 50 }, true);
  assert.equal(totals.base, 1150);
  assert.equal(totals.tax, 27);
});

test('freight outside a GST mode is added without tax', () => {
  const totals = addCharges({ base: 1000, tax: 0, mrpValue: 0, discount: 0 }, { freight: 100 }, false);
  assert.equal(totals.base, 1100);
  assert.equal(totals.tax, 0);
});

test('no charges leave the totals untouched', () => {
  const totals = addCharges({ base: 10, tax: 1, mrpValue: 0, discount: 0 }, {}, true);
  assert.deepEqual(totals, { base: 10, tax: 1, mrpValue: 0, discount: 0 });
});

test('tax splits by place of supply', () => {
  assert.deepEqual(splitTax(90, true), { cgst: 45, sgst: 45, igst: 0 });
  assert.deepEqual(splitTax(90, false), { cgst: 0, sgst: 0, igst: 90 });
});

test('an unset or home state of supply counts as intra-state', () => {
  assert.equal(isIntraStateSupply(undefined), true);
  assert.equal(isIntraStateSupply(' Uttar Pradesh '), true);
  assert.equal(isIntraStateSupply('UP'), true);
  assert.equal(isIntraStateSupply('09'), true);
  assert.equal(isIntraStateSupply('Maharashtra'), false);
});

test('the home state is a parameter, so a firm in Bihar is not charged as though it were in UP', () => {
  assert.equal(isIntraStateSupply('Bihar', 'Bihar'), true);
  assert.equal(isIntraStateSupply('Bihar', 'Uttar Pradesh'), false);
  assert.equal(isIntraStateSupply('Uttar Pradesh', 'Bihar'), false);
  assert.equal(isIntraStateSupply(undefined, 'Bihar'), true);
});

test('a state nobody can place stays intra-state, which cannot under-collect', () => {
  assert.equal(isIntraStateSupply('Atlantis'), true);
  assert.equal(isIntraStateSupply('Bihar', 'Atlantis'), true);
});

test('totals round to the nearest rupee and keep the difference as round-off', () => {
  const exact = invoiceTotals(100, 5, true);
  assert.equal(exact.rawTotal, 105);
  assert.equal(exact.total, 105);
  assert.equal(exact.roundOff, 0);

  const rounded = invoiceTotals(100.4, 0, false);
  assert.equal(rounded.total, 100);
  assert.ok(Math.abs(rounded.roundOff + 0.4) < 1e-9);
});

test('inter-state totals add the full tax once', () => {
  const totals = invoiceTotals(1000, 180, false);
  assert.equal(totals.igst, 180);
  assert.equal(totals.cgst, 0);
  assert.equal(totals.total, 1180);
});

/**
 * The engine exists to reproduce what the two calculators write today, so that decision D-A
 * is a switch and not a rewrite. These goldens are captured from the calculators themselves:
 * each basket is computed by the code the application runs, and the engine must return the
 * same numbers for the same inputs.
 */
const {
  calculateItemTotals,
  calculateDocumentTotals,
  MODE_LINE,
  MODE_DOCUMENT,
} = require('../utils/documentTotals');
const { calculateInvoiceTotals } = require('../services/invoiceService');

const BASKETS = {
  'one product, whole packs': [{ qty: 10, packing: 2, rate: 100, discount: 10, gstRate: 18 }],
  'two rates, one discount': [
    { qty: 3, packing: 10, rate: 12.35, discount: 5, gstRate: 12 },
    { qty: 1, packing: 1, rate: 99.99, discount: 0, gstRate: 18 },
  ],
  'odd paise': [{ qty: 7, packing: 1, rate: 3.33, discount: 0, gstRate: 5 }],
  'a basket that lands on the rupee': [
    { qty: 3, packing: 1, rate: 0.01, gstRate: 5 },
    { qty: 1, packing: 1, rate: 1.39, gstRate: 5 },
  ],
  'four lines, mixed rates': [
    { qty: 1, packing: 1, rate: 1234.56, discount: 0, gstRate: 18 },
    { qty: 9, packing: 1, rate: 0.99, discount: 2.5, gstRate: 28 },
    { qty: 2, packing: 12, rate: 47.5, discount: 10, gstRate: 18 },
    { qty: 5, packing: 1, rate: 0.01, discount: 0, gstRate: 12 },
  ],
  'an empty basket': [],
};

const stripDiscount = items => items.map(({ discount, ...rest }) => rest);

describe.each(Object.entries(BASKETS))('golden basket: %s', (_name, items) => {
  test.each([['intra', false], ['inter', true]])('utility calculator, %s state', (_label, interstate) => {
    const legacy = calculateItemTotals(items, interstate);
    const engine = calculateDocumentTotals({
      items,
      supplyType: interstate ? 'inter' : 'intra',
      mode: MODE_LINE,
    });
    expect(engine.baseAmount).toBe(legacy.baseAmount);
    expect(engine.cgst).toBe(legacy.cgst);
    expect(engine.sgst).toBe(legacy.sgst);
    expect(engine.igst).toBe(legacy.igst);
    expect(engine.grandTotal).toBe(legacy.grandTotal);
    expect(engine.roundOff).toBeCloseTo(legacy.roundOff, 10);
    expect(engine.totalPcs).toBe(legacy.totalPcs);
    expect(engine.items.map(line => line.totalAmount)).toEqual(legacy.items.map(line => line.totalAmount));
  });

  test.each([['intra', true], ['inter', false]])('invoice calculator, %s state', (_label, intraState) => {
    const legacy = calculateInvoiceTotals(stripDiscount(items), intraState);
    const engine = calculateDocumentTotals({
      items: stripDiscount(items),
      supplyType: intraState ? 'intra' : 'inter',
      mode: MODE_DOCUMENT,
      applyLineDiscount: false,
      defaultGstRate: 0,
    });
    expect(engine.baseAmount).toBe(legacy.baseAmount);
    expect(engine.cgst).toBe(legacy.cgst);
    expect(engine.sgst).toBe(legacy.sgst);
    expect(engine.igst).toBe(legacy.igst);
    expect(engine.nettTotal).toBe(legacy.nettTotal);
    expect(engine.roundOff).toBeCloseTo(legacy.roundOff, 10);
    expect(engine.items.map(line => line.amount)).toEqual(legacy.items.map(line => line.amount));
  });
});

describe('the split itself', () => {
  // A tax of an odd number of paise cannot be halved exactly: each half is rounded on its
  // own, so the two of them can sit a paisa away from the undivided tax. Both calculators
  // live with that, and so does the engine; the test states the size of the tolerance
  // rather than pretending it is zero.
  test('the two rounded halves stay within a paisa of the undivided tax', () => {
    for (const items of Object.values(BASKETS)) {
      for (const mode of [MODE_LINE, MODE_DOCUMENT]) {
        const result = calculateDocumentTotals({ items, mode });
        const tax = Number((result.cgst + result.sgst + result.igst).toFixed(2));
        const independently = Number(
          items
            .reduce((sum, item) => {
              const pieces = Number(item.qty) * Number(item.packing || 1);
              const gross = pieces * Number(item.rate);
              const taxable = gross - (gross * Number(item.discount || 0)) / 100;
              return sum + (taxable * Number(item.gstRate)) / 100;
            }, 0)
            .toFixed(2)
        );
        const paise = value => Math.round(value * 100);
        expect(Math.abs(paise(tax) - paise(independently))).toBeLessThanOrEqual(1);
      }
    }
  });
});

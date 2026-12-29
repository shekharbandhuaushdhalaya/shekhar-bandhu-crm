const {
  calculateItemTotals,
  calculateDocumentTotals,
  MODE_LINE,
  MODE_DOCUMENT,
} = require('../utils/documentTotals');
const { calculateInvoiceTotals } = require('../services/invoiceService');
const { documentTotalsMode } = require('../utils/featureFlags');

describe('documentTotals Utility', () => {
  it('calculates intrastate (CGST + SGST) item totals correctly', () => {
    const items = [
      { qty: 10, packing: 2, rate: 100, discount: 10, gstRate: 18 }
    ];
    // pcs = 20, gross = 2000, discount = 200, taxable = 1800
    // CGST = 9% of 1800 = 162, SGST = 9% of 1800 = 162
    // total = 1800 + 162 + 162 = 2124
    const result = calculateItemTotals(items, false);

    expect(result.totalPcs).toBe(20);
    expect(result.baseAmount).toBe(1800);
    expect(result.cgst).toBe(162);
    expect(result.sgst).toBe(162);
    expect(result.igst).toBe(0);
    expect(result.grandTotal).toBe(2124);
  });

  it('calculates interstate (IGST) item totals correctly', () => {
    const items = [
      { qty: 5, packing: 1, rate: 500, discount: 0, gstRate: 12 }
    ];
    // pcs = 5, gross = 2500, discount = 0, taxable = 2500
    // IGST = 12% of 2500 = 300
    // total = 2800
    const result = calculateItemTotals(items, true);

    expect(result.totalPcs).toBe(5);
    expect(result.baseAmount).toBe(2500);
    expect(result.cgst).toBe(0);
    expect(result.sgst).toBe(0);
    expect(result.igst).toBe(300);
    expect(result.grandTotal).toBe(2800);
  });

  it('computes round-off correctly for decimal totals', () => {
    const items = [
      { qty: 1, packing: 1, rate: 100.33, discount: 0, gstRate: 18 }
    ];
    // taxable = 100.33, CGST = 9.0297, SGST = 9.0297
    // sum = 118.3894 -> rounded = 118
    const result = calculateItemTotals(items, false);

    expect(typeof result.grandTotal).toBe('number');
    expect(result.grandTotal).toBe(Math.round(100.33 * 1.18));
  });
});

describe('documentTotals engine', () => {
  const items = [{ qty: 10, packing: 2, rate: 100, discount: 10, gstRate: 18 }];

  test('counts pieces as quantity times packing', () => {
    const result = calculateDocumentTotals({ items });
    expect(result.totalPcs).toBe(20);
  });

  test('takes the discount off the line before tax', () => {
    const result = calculateDocumentTotals({ items });
    expect(result.baseAmount).toBe(1800);
    expect(result.cgst).toBe(162);
    expect(result.sgst).toBe(162);
    expect(result.grandTotal).toBe(2124);
  });

  test('charges IGST when the supply is interstate', () => {
    const result = calculateDocumentTotals({ items, supplyType: 'inter' });
    expect(result.cgst).toBe(0);
    expect(result.sgst).toBe(0);
    expect(result.igst).toBe(324);
    expect(result.grandTotal).toBe(2124);
  });

  test('leaves the discount alone when the caller says it is applied elsewhere', () => {
    const result = calculateDocumentTotals({ items, applyLineDiscount: false });
    expect(result.baseAmount).toBe(2000);
  });

  test('falls back to the caller-supplied default rate', () => {
    const bare = [{ qty: 1, packing: 1, rate: 100 }];
    expect(calculateDocumentTotals({ items: bare }).cgst + calculateDocumentTotals({ items: bare }).sgst).toBe(18);
    expect(calculateDocumentTotals({ items: bare, defaultGstRate: 0 }).cgst).toBe(0);
  });

  // The drift is real and it is not in the tax split: over twenty thousand random baskets
  // the two calculators split the tax identically, and differ only in what the grand total
  // is built from. This basket is the smallest one that shows it.
  test('the two calculators disagree on the grand total, by a rupee', () => {
    const basket = [
      { qty: 3, packing: 1, rate: 0.01, gstRate: 5 },
      { qty: 1, packing: 1, rate: 1.39, gstRate: 5 },
    ];
    const utility = calculateItemTotals(basket, false);
    const invoice = calculateInvoiceTotals(basket, true);
    const line = calculateDocumentTotals({ items: basket, mode: MODE_LINE });
    const documentMode = calculateDocumentTotals({
      items: basket,
      mode: MODE_DOCUMENT,
      applyLineDiscount: false,
      defaultGstRate: 0,
    });
    expect(utility.grandTotal).toBe(1);
    expect(invoice.nettTotal).toBe(2);
    expect(line.grandTotal).toBe(utility.grandTotal);
    expect(documentMode.nettTotal).toBe(invoice.nettTotal);
  });

  test('an unknown mode is an error, not a silent default', () => {
    expect(() => calculateDocumentTotals({ items: [], mode: 'enforce' })).toThrow(/Unknown totals mode/);
  });
});

describe('the document totals flag', () => {
  test('defaults to shadow, which writes the old number', () => {
    expect(documentTotalsMode({})).toBe('shadow');
    expect(documentTotalsMode(undefined)).toBe('shadow');
  });

  test('reads enforce, however it is typed', () => {
    expect(documentTotalsMode({ DOCUMENT_TOTALS_MODE: 'enforce' })).toBe('enforce');
    expect(documentTotalsMode({ DOCUMENT_TOTALS_MODE: ' ENFORCE ' })).toBe('enforce');
  });

  test('a value it does not know is shadow, not a guess', () => {
    expect(documentTotalsMode({ DOCUMENT_TOTALS_MODE: 'enforced' })).toBe('shadow');
    expect(documentTotalsMode({ DOCUMENT_TOTALS_MODE: 'true' })).toBe('shadow');
  });
});

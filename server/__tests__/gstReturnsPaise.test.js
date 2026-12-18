const { summariseGstr1, summariseGstr3b } = require('../services/gstReturnService');

// A GST return is filed in rupees and paise, and the columns have to add up. The
// figures below are computed by hand from the return's own rules, so this is an
// independent oracle rather than a snapshot of whatever the code happens to do.
const invoice = (overrides = {}) => ({
  invoiceNo: 'INV', gstin: '', baseAmount: 0, cgst: 0, sgst: 0, igst: 0, amount: 0, ...overrides,
});
const note = (overrides = {}) => ({
  type: 'credit_note', noteNo: 'CN', baseAmount: 0, cgst: 0, sgst: 0, igst: 0, totalAmount: 0, ...overrides,
});

const invoices = [
  invoice({ invoiceNo: 'INV-A', gstin: '09AAACG1234F1Z5', baseAmount: 1000, cgst: 90, sgst: 90, amount: 1180 }),
  invoice({ invoiceNo: 'INV-B', baseAmount: 0.1, cgst: 0.1, sgst: 0.2, amount: 0.4 }),
  invoice({ invoiceNo: 'INV-C', baseAmount: 200.3, cgst: 18.03, sgst: 18.03, amount: 236.36 }),
];
const creditNotes = [
  note({ noteNo: 'CN-1', baseAmount: 100.1, cgst: 9.01, sgst: 9.01, totalAmount: 118.12 }),
  note({ noteNo: 'DN-1', type: 'debit_note', baseAmount: 50.05, cgst: 4.5, sgst: 4.5, totalAmount: 59.05 }),
];

const isPaiseExact = value => Math.round(value * 100) / 100 === value;

function expectEveryFigurePaiseExact(node, path = 'response') {
  if (typeof node === 'number') {
    if (!Number.isFinite(node)) throw new Error(`${path} is not finite`);
    expect({ path, value: node, exact: isPaiseExact(node) }).toEqual({ path, value: node, exact: true });
    return;
  }
  if (Array.isArray(node)) {
    node.forEach((item, index) => expectEveryFigurePaiseExact(item, `${path}[${index}]`));
    return;
  }
  if (node && typeof node === 'object' && !(node instanceof Date)) {
    for (const [key, value] of Object.entries(node)) expectEveryFigurePaiseExact(value, `${path}.${key}`);
  }
}

describe('GST return figures are summed in paise', () => {
  test('GSTR-1 columns add up to the sum of the rows the CA can see', () => {
    const summary = summariseGstr1({ month: 9, year: 2026, invoices, creditNotes });

    // In floating point the net figures below come out as 1150.3500000000001 and
    // 103.61999999999999, and the columns stop adding up on screen.
    expect(summary.grossTaxableValue).toBe(1200.4);
    expect(summary.grossGST).toBe(216.36);
    expect(summary.totalTaxableValue).toBe(1150.35);
    expect(summary.totalCGST).toBe(103.62);
    expect(summary.totalSGST).toBe(103.72);
    expect(summary.totalIGST).toBe(0);
    expect(summary.totalGST).toBe(207.34);
    expect(summary.totalInvoices).toBe(3);
    expect(summary.unquantifiedInvoiceBaseAmountCount).toBe(0);
  });

  test('GSTR-1 separates B2B from B2C without moving a rupee between them', () => {
    const summary = summariseGstr1({ month: 9, year: 2026, invoices, creditNotes });

    expect(summary.b2b.map(row => row.invoiceNo)).toEqual(['INV-A']);
    expect(summary.b2b[0]).toMatchObject({ taxableValue: 1000, cgst: 90, sgst: 90, igst: 0, total: 1180 });
    expect(summary.b2c).toMatchObject({ count: 2, totalTaxableValue: 200.4, totalGST: 36.36 });
    // The two halves still add up to the gross figure.
    expect(summary.b2b[0].taxableValue + summary.b2c.totalTaxableValue).toBe(summary.grossTaxableValue);
  });

  test('GSTR-1 notes are deducted and added by their recorded base, never their total', () => {
    const summary = summariseGstr1({ month: 9, year: 2026, invoices, creditNotes });

    expect(summary.table9B_CreditNotes).toMatchObject({
      count: 1, baseAmount: 100.1, cgst: 9.01, sgst: 9.01, totalAmount: 118.12, unquantifiedBaseAmountCount: 0,
    });
    expect(summary.table9B_DebitNotes).toMatchObject({
      count: 1, baseAmount: 50.05, cgst: 4.5, sgst: 4.5, totalAmount: 59.05,
    });
  });

  test('a note with no recorded base is counted, and its tax is not silently dropped', () => {
    const summary = summariseGstr1({
      month: 9,
      year: 2026,
      invoices: [invoice({ baseAmount: 1000, cgst: 90, sgst: 90, amount: 1180 })],
      creditNotes: [
        note({ noteNo: 'CN-NOBASE', baseAmount: undefined, cgst: 9, sgst: 9, totalAmount: 118 }),
        note({ noteNo: 'CN-NEGATIVE', baseAmount: -5, cgst: 1, sgst: 1, totalAmount: 7 }),
      ],
    });

    expect(summary.table9B_CreditNotes).toMatchObject({ count: 2, baseAmount: 0, unquantifiedBaseAmountCount: 2 });
    expect(summary.table9B_CreditNotes.items[0].baseAmountMissing).toBe(true);
    expect(summary.table9B_CreditNotes.items[0].baseAmount).toBe(0);
    // The tax on those notes is still real money and still reduces the liability.
    expect(summary.totalCGST).toBe(90 - 10);
  });

  test('GSTR-3B outward and inward supplies net to a figure in whole paise', () => {
    const result = summariseGstr3b({
      month: 9,
      year: 2026,
      saleInvoices: [invoice({ baseAmount: 1000, cgst: 90, sgst: 90, amount: 1180 })],
      purchaseInvoices: [invoice({ baseAmount: 500, cgst: 45, sgst: 45, amount: 590 })],
      saleCreditNotes: [
        note({ baseAmount: 100.1, cgst: 9.01, sgst: 9.01, totalAmount: 118.12 }),
        note({ type: 'debit_note', baseAmount: 50.05, cgst: 4.5, sgst: 4.5, totalAmount: 59.05 }),
      ],
      purchaseCreditNotes: [note({ baseAmount: 50, cgst: 4.5, sgst: 4.5, totalAmount: 59 })],
    });

    expect(result.outwardSupplies).toMatchObject({
      taxableValue: 949.95, cgst: 85.49, sgst: 85.49, igst: 0, totalTax: 170.98,
      invoiceCount: 1, creditNotesCount: 1, debitNotesCount: 1,
      creditNoteDeduction: 100.1, debitNoteAddition: 50.05,
    });
    expect(result.inwardSupplies).toMatchObject({
      taxableValue: 450, itcCGST: 40.5, itcSGST: 40.5, totalITC: 81,
    });
    expect(result.netGSTPayable).toBe(89.98);
  });

  test('every figure in both returns is a whole number of paise', () => {
    const summary = summariseGstr1({ month: 9, year: 2026, invoices, creditNotes });
    const result = summariseGstr3b({
      month: 9,
      year: 2026,
      saleInvoices: invoices,
      purchaseInvoices: invoices,
      saleCreditNotes: creditNotes,
      purchaseCreditNotes: creditNotes,
    });

    expectEveryFigurePaiseExact(summary);
    expectEveryFigurePaiseExact(result);
  });
});

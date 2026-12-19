const { buildPartyLedger } = require('../services/partyLedgerService');

// Freezes the statement as it behaves today, before the read behind it is
// bounded. The money rules live in this pure function and are subtle - which
// payments reverse a balance, which notes follow a cash invoice, where the
// opening balance comes from - so the aggregation that replaces the three
// find() calls has to reproduce this output exactly, not approximately.
const customer = (overrides = {}) => ({
  _id: 'inv-1', type: 'sale', invoiceNo: 'INV-1', date: '2026-01-10T00:00:00.000Z',
  amount: 1000, nettTotal: 1100, isFinalized: true, status: 'finalized', mode: 'regular',
  ...overrides,
});
const payment = (overrides = {}) => ({
  _id: 'pay-1', type: 'receive', referenceNo: 'UTR-1', date: '2026-01-20T00:00:00.000Z',
  amount: 400, status: 'active', mode: 'regular',
  ...overrides,
});
const note = (overrides = {}) => ({
  _id: 'note-1', type: 'credit_note', noteNo: 'CN-1', date: '2026-01-25T00:00:00.000Z',
  totalAmount: 100, invoiceId: 'inv-1', status: 'finalized',
  ...overrides,
});

const scenario = {
  invoices: [
    customer(),
    customer({ _id: 'inv-2', invoiceNo: 'INV-2', date: '2026-02-05T00:00:00.000Z', amount: 500, mode: 'cash' }),
    customer({ _id: 'inv-3', invoiceNo: 'INV-3', date: '2026-03-01T00:00:00.000Z', amount: 700, status: 'cancelled' }),
    customer({ _id: 'inv-4', invoiceNo: 'INV-4', date: '2026-04-01T00:00:00.000Z', amount: 300, isFinalized: false }),
    customer({ _id: 'inv-5', invoiceNo: 'INV-5', date: '2026-05-01T00:00:00.000Z', amount: 250, type: 'purchase' }),
  ],
  payments: [
    payment(),
    payment({ _id: 'pay-2', date: '2026-02-10T00:00:00.000Z', amount: 100, mode: 'cash' }),
    payment({ _id: 'pay-3', type: 'make', date: '2026-03-10T00:00:00.000Z', amount: 50 }),
    payment({ _id: 'pay-4', date: '2026-04-10T00:00:00.000Z', amount: 999, status: 'reversed' }),
    payment({ _id: 'pay-5', type: 'transfer', date: '2026-05-10T00:00:00.000Z', amount: 10 }),
  ],
  notes: [
    note(),
    note({ _id: 'note-2', date: '2026-02-15T00:00:00.000Z', totalAmount: 30, invoiceId: 'inv-2' }),
    note({ _id: 'note-3', date: '2026-03-15T00:00:00.000Z', totalAmount: 20, status: 'draft' }),
  ],
};

const ledger = (overrides = {}) => buildPartyLedger({
  partyType: 'Customer', partyId: 'cust-1', ...scenario, ...overrides,
});

describe('party ledger characterisation', () => {
  test('customer statement with cash included', () => {
    const result = ledger();
    expect(result.entries.map(entry => [entry.documentNo, entry.debit, entry.credit, entry.balance])).toEqual([
      ['INV-1', 1000, 0, 1000],
      ['UTR-1', 0, 400, 600],
      ['CN-1', 0, 100, 500],
      ['INV-2', 500, 0, 1000],
      ['UTR-1', 0, 100, 900],
      ['CN-1', 0, 30, 870],
      ['UTR-1', 50, 0, 920],
    ]);
    expect(result).toMatchObject({
      openingBalance: 0, periodDebit: 1550, periodCredit: 630, closingBalance: 920,
      total: 7, page: 1, limit: 50, totalPages: 1,
    });
  });

  test('cash exclusion drops the cash invoice, its cash payment and the note on it', () => {
    const result = ledger({ includeCash: false });
    expect(result.entries.map(entry => [entry.documentNo, entry.balance])).toEqual([
      ['INV-1', 1000], ['UTR-1', 600], ['CN-1', 500], ['UTR-1', 550],
    ]);
    expect(result).toMatchObject({ periodDebit: 1050, periodCredit: 500, closingBalance: 550, total: 4 });
  });

  test('a from date turns earlier events into the opening balance', () => {
    const result = ledger({ from: '2026-02-01T00:00:00.000Z' });
    expect(result.openingBalance).toBe(500);
    expect(result.entries.map(entry => [entry.documentNo, entry.balance])).toEqual([
      ['INV-2', 1000], ['UTR-1', 900], ['CN-1', 870], ['UTR-1', 920],
    ]);
    expect(result).toMatchObject({ periodDebit: 550, periodCredit: 130, closingBalance: 920, total: 4 });
  });

  test('a to date closes the statement early and leaves later events out', () => {
    const result = ledger({ to: '2026-01-31T00:00:00.000Z' });
    expect(result.entries.map(entry => entry.documentNo)).toEqual(['INV-1', 'UTR-1', 'CN-1']);
    expect(result).toMatchObject({ periodDebit: 1000, periodCredit: 500, closingBalance: 500, total: 3 });
  });

  test('pagination keeps the balance of the whole period, not of the page', () => {
    const first = ledger({ page: 1, limit: 2 });
    const second = ledger({ page: 2, limit: 2 });
    expect(first.entries.map(entry => entry.balance)).toEqual([1000, 600]);
    expect(second.entries.map(entry => entry.balance)).toEqual([500, 1000]);
    expect(second).toMatchObject({ total: 7, totalPages: 4, openingBalance: 0, closingBalance: 920 });
  });

  test('events on the same day sort by document type, so the running balance is stable', () => {
    const result = ledger({
      invoices: [customer({ date: '2026-06-01T00:00:00.000Z' })],
      payments: [payment({ date: '2026-06-01T00:00:00.000Z' })],
      notes: [],
    });
    expect(result.entries.map(entry => entry.documentType)).toEqual(['Payment', 'Sales Invoice']);
  });

  test('a vendor statement reads the purchase side and the nett total', () => {
    const result = buildPartyLedger({
      partyType: 'Vendor',
      partyId: 'vend-1',
      invoices: [
        customer({ type: 'purchase', invoiceNo: 'PO-INV-1', amount: 0, nettTotal: 840 }),
        customer({ type: 'sale', invoiceNo: 'SALE-1', amount: 500 }),
      ],
      payments: [payment({ type: 'make', amount: 340 })],
      notes: [note({ type: 'debit_note', noteNo: 'DN-1', date: '2026-01-15T00:00:00.000Z', totalAmount: 100, invoiceId: 'none' })],
    });
    expect(result.entries.map(entry => [entry.documentNo, entry.debit, entry.credit, entry.balance])).toEqual([
      ['PO-INV-1', 840, 0, 840],
      ['DN-1', 100, 0, 940],
      ['UTR-1', 0, 340, 600],
    ]);
    // On the vendor side a debit note is a debit: it increases what we owe, which
    // is the opposite column from the customer statement above.
    expect(result.closingBalance).toBe(600);
  });

  test('rows with no usable date or amount are skipped instead of breaking the statement', () => {
    const result = ledger({
      invoices: [customer(), customer({ _id: 'inv-bad', invoiceNo: 'BAD', date: 'not-a-date' })],
      payments: [payment({ _id: 'pay-bad', amount: 'not-a-number' })],
      notes: [],
    });
    expect(result.entries.map(entry => entry.documentNo)).toEqual(['INV-1']);
  });

  test('an unknown party type is rejected rather than guessed', () => {
    expect(() => buildPartyLedger({ partyType: 'Supplier', partyId: 'x' })).toThrow('Invalid party type');
  });
});

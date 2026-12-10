const express = require('express');
const request = require('supertest');

jest.mock('../models/Invoice');
jest.mock('../models/CreditNote');
jest.mock('../models/GeneralExpense');
jest.mock('../models/MrExpense');
jest.mock('../models/Dispatch');
jest.mock('../models/Challan');
jest.mock('../models/Payment');
jest.mock('../models/SalesReturn');
jest.mock('../middleware/authorize', () => ({
  authorize: jest.fn(() => (req, _res, next) => next())
}));

const Invoice = require('../models/Invoice');
const CreditNote = require('../models/CreditNote');
const SalesReturn = require('../models/SalesReturn');
const { reconcileNetSales } = require('../services/netSalesReconciliation');
const router = require('../routes/finance/financialReports');

const inv = (id, currency, amount, extra = {}) => ({ _id: id, type: 'sale', isFinalized: true, status: 'Paid', currency, amount, ...extra });
const note = (id, invoiceId, totalAmount, extra = {}) => ({ _id: id, type: 'credit_note', partyType: 'Customer', status: 'finalized', invoiceId, totalAmount, ...extra });

describe('reconcileNetSales', () => {
  test('keeps currencies separate and nets credits only within the invoice currency', () => {
    const invoices = [inv('i1', 'INR', 1000), inv('i2', 'USD', 200)];
    const result = reconcileNetSales({
      invoices,
      linkedInvoices: invoices,
      creditNotes: [note('n1', 'i1', 100.5), note('n2', 'i2', 20)],
      cumulativeCreditsByInvoice: { i1: 100.5, i2: 20 }
    });
    expect(result.complete).toBe(true);
    expect(result.currencies).toEqual([
      expect.objectContaining({ currency: 'INR', grossInvoiced: 1000, creditNotes: 100.5, netInvoiced: 899.5, status: 'reconciled' }),
      expect.objectContaining({ currency: 'USD', grossInvoiced: 200, creditNotes: 20, netInvoiced: 180, status: 'reconciled' })
    ]);
  });

  test('never double-counts a return that issued a credit note', () => {
    const invoices = [inv('i1', 'INR', 1000)];
    const creditNotes = [note('n1', 'i1', 118)];
    const result = reconcileNetSales({
      invoices, linkedInvoices: invoices, creditNotes,
      returns: [{ _id: 'r1', status: 'posted', resolution: 'credit_note', creditNoteId: 'n1', invoiceId: 'i1', totalAmount: 118 }],
      cumulativeCreditsByInvoice: { i1: 118 }
    });
    const inr = result.currencies[0];
    expect(inr.creditNotes).toBe(118);
    expect(inr.netInvoiced).toBe(882);
    expect(inr.returnsCoveredByCreditNote).toBe(1);
  });

  test('ignores cancelled and draft credit notes, and cancelled or unfinalized invoices', () => {
    const invoices = [inv('i1', 'INR', 500), inv('i2', 'INR', 700, { status: 'Cancelled' }), inv('i3', 'INR', 900, { isFinalized: false })];
    const result = reconcileNetSales({
      invoices, linkedInvoices: invoices,
      creditNotes: [note('n1', 'i1', 50, { status: 'cancelled' }), note('n2', 'i1', 25, { status: 'draft' })]
    });
    expect(result.currencies[0]).toMatchObject({ grossInvoiced: 500, creditNotes: 0, netInvoiced: 500, invoiceCount: 1 });
  });

  test('a credit note with no linked invoice withholds net for every currency', () => {
    const invoices = [inv('i1', 'INR', 1000), inv('i2', 'USD', 200)];
    const result = reconcileNetSales({ invoices, linkedInvoices: invoices, creditNotes: [note('n1', null, 40)] });
    expect(result.complete).toBe(false);
    expect(result.globalIssues).toEqual([{ code: 'UNATTRIBUTABLE_CREDIT_NOTE', reference: 'n1' }]);
    expect(result.currencies.map(item => item.netInvoiced)).toEqual([null, null]);
    expect(result.currencies.every(item => item.status === 'incomplete')).toBe(true);
  });

  test('a posted credit-note return without a credit note withholds the affected currency only', () => {
    const invoices = [inv('i1', 'INR', 1000), inv('i2', 'USD', 200)];
    const result = reconcileNetSales({
      invoices, linkedInvoices: invoices,
      returns: [{ _id: 'r1', status: 'posted', resolution: 'credit_note', creditNoteId: null, invoiceId: 'i1', totalAmount: 100 }]
    });
    const [inr, usd] = result.currencies;
    expect(inr).toMatchObject({ currency: 'INR', netInvoiced: null, status: 'incomplete' });
    expect(inr.issues).toEqual([{ code: 'RETURN_WITHOUT_CREDIT_NOTE', reference: 'r1' }]);
    expect(usd).toMatchObject({ currency: 'USD', netInvoiced: 200, status: 'reconciled' });
  });

  test('refund returns are surfaced, not netted, and require a finance policy decision', () => {
    const invoices = [inv('i1', 'INR', 1000)];
    const result = reconcileNetSales({
      invoices, linkedInvoices: invoices,
      returns: [{ _id: 'r1', status: 'posted', resolution: 'refund', invoiceId: 'i1', totalAmount: 75 }]
    });
    expect(result.currencies[0].netInvoiced).toBeNull();
    expect(result.currencies[0].returnsNotNetted).toEqual({ count: 1, amount: 75 });
    expect(result.currencies[0].issues[0].code).toBe('REFUND_RETURN_POLICY_REQUIRED');
  });

  test('draft and reversed returns have no financial effect', () => {
    const invoices = [inv('i1', 'INR', 1000)];
    const result = reconcileNetSales({
      invoices, linkedInvoices: invoices,
      returns: [{ _id: 'r1', status: 'reversed', resolution: 'credit_note', invoiceId: 'i1' }, { _id: 'r2', status: 'draft', resolution: 'refund', invoiceId: 'i1' }]
    });
    expect(result.currencies[0]).toMatchObject({ netInvoiced: 1000, status: 'reconciled' });
  });

  test('flags over-crediting and credits against invalid or prior-period invoices', () => {
    const periodInvoice = inv('i1', 'INR', 100);
    const priorInvoice = inv('i0', 'INR', 500);
    const badInvoice = inv('i9', 'INR', 300, { isFinalized: false });
    const result = reconcileNetSales({
      invoices: [periodInvoice],
      linkedInvoices: [periodInvoice, priorInvoice, badInvoice],
      creditNotes: [note('n1', 'i1', 150), note('n2', 'i0', 20), note('n3', 'i9', 10)],
      cumulativeCreditsByInvoice: { i1: 150, i0: 20, i9: 10 }
    });
    const inr = result.currencies[0];
    expect(inr.issues.map(item => item.code).sort()).toEqual(['CREDIT_AGAINST_INVALID_INVOICE', 'INVOICE_OVER_CREDITED']);
    expect(inr.netInvoiced).toBeNull();
    expect(inr.creditsAgainstPriorPeriodInvoices).toBe(1);
  });

  test('rounds in paise so fractional sums do not drift', () => {
    const invoices = [inv('i1', 'INR', 0.1), inv('i2', 'INR', 0.2)];
    const result = reconcileNetSales({ invoices, linkedInvoices: invoices });
    expect(result.currencies[0].grossInvoiced).toBe(0.3);
  });

  test('rejects invalid amounts instead of treating them as zero', () => {
    const invoices = [inv('i1', 'INR', 'abc'), inv('i2', 'INR', 100)];
    const result = reconcileNetSales({ invoices, linkedInvoices: invoices });
    expect(result.currencies[0]).toMatchObject({ grossInvoiced: 100, netInvoiced: null });
    expect(result.currencies[0].issues[0].code).toBe('INVALID_INVOICE_AMOUNT');
  });
});

describe('GET /api/finance/reports/net-sales-reconciliation', () => {
  let app;
  const chain = value => {
    const c = { select: jest.fn(() => c), limit: jest.fn(() => c), lean: jest.fn(() => Promise.resolve(value)) };
    return c;
  };

  beforeAll(() => {
    app = express();
    app.use('/api/finance/reports', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    const invoices = [inv('507f1f77bcf86cd799439011', 'INR', 1000)];
    Invoice.find.mockImplementation(query => (query._id ? chain(invoices) : chain(invoices)));
    CreditNote.find.mockImplementation(() => chain([note('507f1f77bcf86cd799439021', '507f1f77bcf86cd799439011', 100)]));
    CreditNote.aggregate.mockResolvedValue([{ _id: '507f1f77bcf86cd799439011', total: 100 }]);
    SalesReturn.find.mockImplementation(() => chain([]));
  });

  test('requires a valid period', async () => {
    expect((await request(app).get('/api/finance/reports/net-sales-reconciliation')).status).toBe(400);
    expect((await request(app).get('/api/finance/reports/net-sales-reconciliation?startDate=2026-02-30')).status).toBe(400);
    expect((await request(app).get('/api/finance/reports/net-sales-reconciliation?startDate=2026-03-02&endDate=2026-03-01')).status).toBe(400);
  });

  test('returns a reconciled, currency-separated report with an explicit basis', async () => {
    const response = await request(app).get('/api/finance/reports/net-sales-reconciliation?startDate=2026-11-01&endDate=2026-11-30');
    expect(response.status).toBe(200);
    expect(response.body.basis).toBe('document_total_as_recorded');
    expect(response.body.complete).toBe(true);
    expect(response.body.currencies).toEqual([expect.objectContaining({ currency: 'INR', grossInvoiced: 1000, creditNotes: 100, netInvoiced: 900 })]);
    expect(response.body.notes.join(' ')).toMatch(/never converted or summed across currencies/);
    const invoiceQuery = Invoice.find.mock.calls[0][0];
    expect(invoiceQuery).toMatchObject({ type: 'sale', isFinalized: true });
    expect(invoiceQuery.date.$gte.toISOString()).toBe('2026-11-01T00:00:00.000Z');
    expect(invoiceQuery.date.$lt.toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });

  test('refuses an oversized period rather than reporting a partial ledger', async () => {
    Invoice.find.mockImplementation(() => chain(new Array(20001).fill(inv('x', 'INR', 1))));
    const response = await request(app).get('/api/finance/reports/net-sales-reconciliation?startDate=2026-01-01&endDate=2026-12-31');
    expect(response.status).toBe(422);
    expect(response.body.code).toBe('FINANCIAL_REPORT_RANGE_TOO_LARGE');
  });
});

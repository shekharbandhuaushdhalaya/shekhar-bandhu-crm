jest.mock('../models/Invoice', () => ({ find: jest.fn() }));
jest.mock('../models/CreditNote', () => ({ find: jest.fn() }));

const Invoice = require('../models/Invoice');
const CreditNote = require('../models/CreditNote');
const { getMRInvoicedSalesSummary } = require('../services/medicalRepService');

const MR_A = '507f1f77bcf86cd799439011';
const MR_B = '507f1f77bcf86cd799439022';
const INVOICE_A = '607f1f77bcf86cd799439011';
const INVOICE_B = '607f1f77bcf86cd799439022';
const INVOICE_OTHER = '607f1f77bcf86cd799439033';

function leanQuery(rows) {
  return {
    select() { return this; },
    lean: jest.fn().mockResolvedValue(rows)
  };
}

describe('MR invoiced sales attribution', () => {
  beforeEach(() => jest.clearAllMocks());

  test('attributes finalized invoices to their source MR and subtracts finalized customer credit notes', async () => {
    const startDate = new Date('2026-12-01T00:00:00.000Z');
    const endDate = new Date('2026-12-31T23:59:59.999Z');
    const periodInvoices = [
      { _id: INVOICE_A, mrId: MR_A, assignedMrId: MR_B, amount: 1000 },
      { _id: INVOICE_B, mrId: null, assignedMrId: MR_B, amount: 500 }
    ];
    const linkedInvoices = [
      { _id: INVOICE_A, mrId: MR_A, assignedMrId: MR_B },
      { _id: INVOICE_B, mrId: null, assignedMrId: MR_B }
    ];
    Invoice.find.mockImplementation(filter => leanQuery(filter._id?.$in ? linkedInvoices : periodInvoices));
    CreditNote.find.mockReturnValue(leanQuery([
      { invoiceId: INVOICE_A, totalAmount: 100 },
      { invoiceId: INVOICE_B, totalAmount: 50 },
      { invoiceId: INVOICE_OTHER, totalAmount: 25 }
    ]));

    const summary = await getMRInvoicedSalesSummary({
      mrIds: [MR_A, MR_B],
      startDate,
      endDate
    });

    expect(summary.get(MR_A)).toMatchObject({
      grossInvoicedSales: 1000,
      creditNoteValue: 100,
      netInvoicedSales: 900,
      invoiceCount: 1,
      creditNoteCount: 1,
      currency: 'INR',
      currencyBreakdown: { INR: { grossInvoicedSales: 1000, creditNoteValue: 100, netInvoicedSales: 900, invoiceCount: 1, creditNoteCount: 1 } }
    });
    expect(summary.get(MR_B)).toMatchObject({
      grossInvoicedSales: 500,
      creditNoteValue: 50,
      netInvoicedSales: 450,
      invoiceCount: 1,
      creditNoteCount: 1,
      currency: 'INR'
    });

    const invoiceFilter = Invoice.find.mock.calls[0][0];
    expect(invoiceFilter).toMatchObject({
      type: 'sale',
      isFinalized: true,
      status: { $nin: ['draft', 'cancelled', 'void'] },
      date: { $gte: startDate, $lte: endDate }
    });
    expect(CreditNote.find).toHaveBeenCalledWith(expect.objectContaining({
      type: 'credit_note',
      partyType: 'Customer',
      status: 'finalized',
      date: { $gte: startDate, $lte: endDate }
    }));
  });

  test('keeps foreign-currency MR invoices and their credits separate from INR KPIs', async () => {
    Invoice.find.mockImplementation(filter => leanQuery(filter._id?.$in
      ? [{ _id: INVOICE_A, mrId: MR_A, currency: 'USD' }]
      : [
          { _id: INVOICE_A, mrId: MR_A, amount: 100, currency: 'USD' },
          { _id: INVOICE_B, mrId: MR_A, amount: 2000, currency: 'INR' }
        ]));
    CreditNote.find.mockReturnValue(leanQuery([
      { invoiceId: INVOICE_A, totalAmount: 10 },
      { invoiceId: INVOICE_B, totalAmount: 200 }
    ]));

    const summary = await getMRInvoicedSalesSummary({ mrIds: [MR_A] });
    expect(summary.get(MR_A)).toMatchObject({
      grossInvoicedSales: 2000,
      creditNoteValue: 200,
      netInvoicedSales: 1800,
      invoiceCount: 1,
      creditNoteCount: 1,
      currency: 'INR',
      currencyBreakdown: {
        INR: { grossInvoicedSales: 2000, creditNoteValue: 200, netInvoicedSales: 1800 },
        USD: { grossInvoicedSales: 100, creditNoteValue: 10, netInvoicedSales: 90, invoiceCount: 1, creditNoteCount: 1 }
      }
    });
  });

  test('returns an empty result without querying when no MR identifiers are supplied', async () => {
    const result = await getMRInvoicedSalesSummary({ mrIds: [] });
    expect(result.size).toBe(0);
    expect(Invoice.find).not.toHaveBeenCalled();
    expect(CreditNote.find).not.toHaveBeenCalled();
  });
});

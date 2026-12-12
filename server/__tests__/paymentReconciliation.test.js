const Payment = require('../models/Payment');
const Invoice = require('../models/Invoice');

describe('Payment Allocation & Receivables Ageing Logic', () => {
  it('instantiates Payment with bill-wise allocations', () => {
    const payment = new Payment({
      type: 'receive',
      partyType: 'Customer',
      partyId: '507f1f77bcf86cd799439011',
      partyName: 'Delhi Distributors',
      amount: 10000,
      unallocatedAmount: 4000,
      allocations: [
        {
          invoiceId: '507f1f77bcf86cd799439022',
          invoiceNo: 'INV-2026-001',
          amountAllocated: 6000
        }
      ]
    });

    expect(payment.amount).toBe(10000);
    expect(payment.unallocatedAmount).toBe(4000);
    expect(payment.allocations.length).toBe(1);
    expect(payment.allocations[0].invoiceNo).toBe('INV-2026-001');
    expect(payment.allocations[0].amountAllocated).toBe(6000);
  });

  it('correctly calculates age brackets for outstanding invoices', () => {
    const now = new Date();
    const date15 = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000);
    const date45 = new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000);
    const date75 = new Date(now.getTime() - 75 * 24 * 60 * 60 * 1000);
    const date120 = new Date(now.getTime() - 120 * 24 * 60 * 60 * 1000);

    const invoices = [
      { date: date15, amount: 5000, amountPaid: 0 },
      { date: date45, amount: 8000, amountPaid: 2000 },
      { date: date75, amount: 12000, amountPaid: 0 },
      { date: date120, amount: 15000, amountPaid: 5000 }
    ];

    const brackets = { b0_30: 0, b31_60: 0, b61_90: 0, b90_plus: 0 };

    invoices.forEach(inv => {
      const outstanding = inv.amount - inv.amountPaid;
      const diffDays = Math.ceil(Math.abs(now.getTime() - inv.date.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays <= 30) brackets.b0_30 += outstanding;
      else if (diffDays <= 60) brackets.b31_60 += outstanding;
      else if (diffDays <= 90) brackets.b61_90 += outstanding;
      else brackets.b90_plus += outstanding;
    });

    expect(brackets.b0_30).toBe(5000);
    expect(brackets.b31_60).toBe(6000);
    expect(brackets.b61_90).toBe(12000);
    expect(brackets.b90_plus).toBe(10000);
  });
});


const { buildInvoiceAgingReport } = require('../services/invoiceAgingService');

describe('Finance ageing report reconciliation', () => {
  const now = new Date('2026-12-05T12:00:00.000Z');
  it('groups customer invoices by stable party id, not display name', () => {
    const report = buildInvoiceAgingReport([
      { _id: 'i1', invoiceNo: 'S-1', customerId: 'c1', customerName: 'Same Name', isFinalized: true, type: 'sale', amount: 100, amountPaid: 20, date: new Date('2026-10-01'), dueDate: new Date('2026-10-01') },
      { _id: 'i2', invoiceNo: 'S-2', customerId: 'c2', customerName: 'Same Name', isFinalized: true, type: 'sale', amount: 50, amountPaid: 0, date: new Date('2026-10-01'), dueDate: new Date('2026-10-01') },
    ], { partyType: 'Customer', now });
    expect(report.customers).toHaveLength(2);
    expect(report.summary.totalOutstanding).toBe(130);
  });

  it('uses vendor net total and excludes cash invoices without cash permission', () => {
    const report = buildInvoiceAgingReport([
      { _id: 'p1', invoiceNo: 'P-1', vendorId: 'v1', supplierName: 'Supplier', isFinalized: true, type: 'purchase', amount: 120, nettTotal: 100, amountPaid: 20, mode: 'regular', date: now, dueDate: now },
      { _id: 'p2', invoiceNo: 'P-2', vendorId: 'v1', supplierName: 'Supplier', isFinalized: true, type: 'purchase', amount: 200, nettTotal: 200, amountPaid: 0, mode: 'cash', date: now, dueDate: now },
    ], { partyType: 'Vendor', now, includeCash: false });
    expect(report.vendors[0].totalOutstanding).toBe(80);
    expect(report.summary.totalOutstanding).toBe(80);
  });

  it('narrows the list to one bracket while keeping the whole summary', () => {
    const report = buildInvoiceAgingReport([
      { _id: 'a', invoiceNo: 'S-A', customerId: 'c1', customerName: 'Fresh', isFinalized: true, type: 'sale', amount: 100, amountPaid: 0, date: new Date('2026-11-20'), dueDate: new Date('2026-11-20') },
      { _id: 'b', invoiceNo: 'S-B', customerId: 'c2', customerName: 'Late', isFinalized: true, type: 'sale', amount: 400, amountPaid: 0, date: new Date('2026-08-01'), dueDate: new Date('2026-08-01') },
    ], { partyType: 'Customer', now, bucket: 'b90_plus' });

    expect(report.customers).toHaveLength(1);
    expect(report.customers[0].customerName).toBe('Late');
    expect(report.customers[0].totalOutstanding).toBe(400);
    expect(report.bucket).toBe('b90_plus');
    expect(report.summary.totalOutstanding).toBe(500);
    expect(report.summary.b0_30).toBe(100);
    expect(report.summary.b90_plus).toBe(400);
  });

  it('rounds totals and returns bounded pagination metadata', () => {
    const rows = Array.from({ length: 3 }, (_, index) => ({
      _id: 'i' + index, invoiceNo: 'S-' + index, customerId: 'c' + index, customerName: 'Customer ' + index,
      isFinalized: true, type: 'sale', amount: 10.105, amountPaid: 0, date: now, dueDate: now,
    }));
    const report = buildInvoiceAgingReport(rows, { partyType: 'Customer', now, page: 2, limit: 1 });
    expect(report.customers).toHaveLength(1);
    expect(report.total).toBe(3);
    expect(report.totalPages).toBe(3);
    expect(report.summary.totalOutstanding).toBe(30.33);
  });
});


const { buildPartyLedger } = require('../services/partyLedgerService');

describe('Customer/vendor party ledger', () => {
  const partyId = '507f1f77bcf86cd799439011';
  const from = new Date('2026-12-01T00:00:00.000Z');
  const to = new Date('2026-12-31T23:59:59.999Z');
  it('calculates opening, period and closing balances and excludes reversed payments', () => {
    const report = buildPartyLedger({
      partyType: 'Customer', partyId,
      invoices: [
        { _id: 'old', invoiceNo: 'S-OLD', type: 'sale', isFinalized: true, date: new Date('2026-11-20'), amount: 100 },
        { _id: 'new', invoiceNo: 'S-NEW', type: 'sale', isFinalized: true, date: new Date('2026-12-05'), amount: 200 },
      ],
      payments: [
        { _id: 'pay', type: 'receive', status: 'active', date: new Date('2026-12-10'), amount: 50 },
        { _id: 'rev', type: 'receive', status: 'reversed', date: new Date('2026-12-12'), amount: 500 },
      ],
      notes: [{ _id: 'cn', type: 'credit_note', status: 'finalized', date: new Date('2026-12-15'), totalAmount: 20 }],
      from, to,
    });
    expect(report.openingBalance).toBe(100);
    expect(report.periodDebit).toBe(200);
    expect(report.periodCredit).toBe(70);
    expect(report.closingBalance).toBe(230);
    expect(report.entries).toHaveLength(3);
    expect(report.entries[2].balance).toBe(230);
  });

  it('uses purchase net total and payment direction for vendors', () => {
    const report = buildPartyLedger({
      partyType: 'Vendor', partyId,
      invoices: [{ _id: 'p1', invoiceNo: 'P-1', type: 'purchase', isFinalized: true, date: new Date('2026-12-02'), amount: 120, nettTotal: 100 }],
      payments: [{ _id: 'pmt', type: 'make', status: 'active', date: new Date('2026-12-03'), amount: 40 }],
      notes: [], from, to,
    });
    expect(report.periodDebit).toBe(100);
    expect(report.periodCredit).toBe(40);
    expect(report.closingBalance).toBe(60);
  });

  it('preserves chronological running balances across pages and hides cash-only invoice rows', () => {
    const report = buildPartyLedger({
      partyType: 'Customer', partyId,
      invoices: Array.from({ length: 3 }, (_, i) => ({ _id: 'i' + i, invoiceNo: 'S-' + i, type: 'sale', isFinalized: true, date: new Date('2026-12-0' + (i + 1)), amount: 10, mode: 'regular' }))
        .concat([{ _id: 'cash', invoiceNo: 'CASH', type: 'sale', isFinalized: true, date: new Date('2026-12-04'), amount: 999, mode: 'cash' }]),
      payments: [], notes: [], from, to, page: 2, limit: 1, includeCash: false,
    });
    expect(report.total).toBe(3);
    expect(report.entries).toHaveLength(1);
    expect(report.entries[0].balance).toBe(20);
  });
});

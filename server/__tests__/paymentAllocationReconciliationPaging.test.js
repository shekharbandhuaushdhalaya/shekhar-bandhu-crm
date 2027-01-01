/**
 * The allocation check reads every payment in the period, a page of 1000 at a time.
 *
 * The paged read is the risk: a page boundary that loses a payment, a reversed payment
 * that comes back into the totals, or an invoice loaded by the first page only would all
 * answer with a smaller, plausible, wrong report. This runs the same documents through
 * both entrances — `reconcilePaymentAllocations` over the whole arrays, and the streaming
 * reconciler fed by `utils/pageThrough` — and fails on any difference.
 */
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');

const { runWithTenant } = require('../utils/tenantContext');
const { eachPage } = require('../utils/pageThrough');
const Payment = require('../models/Payment');
const Invoice = require('../models/Invoice');
const {
  reconcilePaymentAllocations,
  createPaymentAllocationReconciler,
} = require('../services/paymentAllocationReconciliation');

const FIRM = new mongoose.Types.ObjectId();
const OTHER_FIRM = new mongoose.Types.ObjectId();
const from = new Date('2026-12-01T00:00:00.000Z');
const to = new Date('2026-12-31T23:59:59.999Z');

const payment = (id, fields) => ({
  _id: new mongoose.Types.ObjectId(id),
  firmId: FIRM,
  status: 'active',
  mode: 'regular',
  date: new Date('2026-12-15T06:00:00.000Z'),
  type: 'receive',
  partyType: 'Customer',
  unallocatedAmount: 0,
  ...fields,
});
const invoice = (id, payments) => ({ _id: new mongoose.Types.ObjectId(id), firmId: FIRM, payments });

const P1 = '507f1f77bcf86cd799439101';
const P2 = '507f1f77bcf86cd799439102';
const P3 = '507f1f77bcf86cd799439103';
const P4 = '507f1f77bcf86cd799439104';
const P5 = '507f1f77bcf86cd799439105';
const INV1 = '507f1f77bcf86cd799439201';
const INV2 = '507f1f77bcf86cd799439202';
const MISSING = '507f1f77bcf86cd799439299';

const PAYMENTS = [
  // Agrees on both sides.
  payment(P1, { amount: 100, unallocatedAmount: 25, allocations: [{ invoiceId: INV1, amountApplied: 75 }] }),
  // Over-allocated, and the invoice records less than the payment claims.
  payment(P2, { amount: 100, unallocatedAmount: 0, allocations: [{ invoiceId: INV1, amountApplied: 120 }] }),
  // Points at an invoice that is not there.
  payment(P3, { amount: 50, unallocatedAmount: 0, allocations: [{ invoiceId: MISSING, amountApplied: 50 }] }),
  // Reversed: belongs to no total and to no check.
  payment(P4, { status: 'reversed', amount: 500, unallocatedAmount: 0, allocations: [{ invoiceId: INV2, amountApplied: 500 }] }),
  // Legacy field names, and the invoice side carries a second, unexplained row.
  payment(P5, { amount: 60, unallocatedAmount: 5, allocations: [{ invoiceId: INV2, amountAllocated: 55 }] }),
];

const INVOICES = [
  invoice(INV1, [{ paymentId: P1, amountApplied: 75 }, { paymentId: P2, amountApplied: 75 }]),
  invoice(INV2, [{ paymentId: P5, amountAllocated: 55 }, { paymentId: P5, amountApplied: 10 }, { paymentId: P4, amountApplied: 500 }]),
];

const MATCH = { status: { $ne: 'reversed' }, date: { $gte: from, $lte: to }, mode: 'regular' };

const sortDiscrepancies = rows => [...rows].sort((a, b) =>
  `${a.code}|${a.paymentId}|${a.invoiceId || ''}`.localeCompare(`${b.code}|${b.paymentId}|${b.invoiceId || ''}`));

const normalise = result => ({ ...result, discrepancies: sortDiscrepancies(result.discrepancies) });

let server;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri(), { dbName: 'payment-allocation-paging' });
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await server.stop();
});

beforeEach(async () => {
  await Promise.all([Payment.deleteMany({}), Invoice.deleteMany({})]);
  // Raw inserts: the read path is what is under test, not document validation.
  await Payment.collection.insertMany(PAYMENTS);
  await Invoice.collection.insertMany(INVOICES);
  // A second firm's rows must not reach the report.
  await Payment.collection.insertMany([
    { ...PAYMENTS[0], _id: new mongoose.Types.ObjectId(), firmId: OTHER_FIRM, amount: 9999,
      allocations: [{ invoiceId: '507f1f77bcf86cd799439298', amountApplied: 9999 }] },
  ]);
  await Invoice.collection.insertMany([
    { _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799439298'), firmId: OTHER_FIRM,
      payments: [{ paymentId: P1, amountApplied: 1 }] },
  ]);
});

const inTenant = fn => runWithTenant({ firmId: String(FIRM) }, fn);

async function pagedResult(pageSize) {
  const reconciler = createPaymentAllocationReconciler();
  await inTenant(async () => {
    await eachPage(
      Payment.find(MATCH).select('_id amount status unallocatedAmount allocations'),
      page => reconciler.addPayments(page),
      { pageSize },
    );
    await eachPage(
      Invoice.find({ _id: { $in: reconciler.invoiceIds() } }).select('_id payments'),
      page => reconciler.addInvoices(page),
      { pageSize },
    );
  });
  return reconciler.finish();
}

async function wholeArrayResult() {
  const [payments, invoices] = await inTenant(async () => Promise.all([
    Payment.find(MATCH).select('_id amount status unallocatedAmount allocations').lean(),
    Invoice.find({ _id: { $in: PAYMENTS[0].allocations.concat(PAYMENTS[1].allocations, PAYMENTS[2].allocations, PAYMENTS[4].allocations).map(row => row.invoiceId) } })
      .select('_id payments').lean(),
  ]));
  return reconcilePaymentAllocations(payments, invoices);
}

describe('the paged allocation check answers what the whole-array check answers', () => {
  test('every page size produces the same report', async () => {
    const whole = normalise(await wholeArrayResult());
    expect(whole.discrepancyCount).toBeGreaterThan(0);
    expect(whole.paymentCount).toBe(4);
    expect(whole.invoiceCount).toBe(2);
    expect(whole.totals).toEqual({ paymentAmount: 310, allocatedAmount: 300, unallocatedAmount: 30 });

    for (const pageSize of [1, 2, 3, 1000]) {
      expect({ pageSize, report: normalise(await pagedResult(pageSize)) }).toEqual({ pageSize, report: whole });
    }
  }, 60000);

  test('the report is a reconciliation, not a list: no page drops a payment', async () => {
    const paged = await pagedResult(2);
    const codes = paged.discrepancies.map(row => row.code);
    expect(codes).toEqual(expect.arrayContaining([
      'PAYMENT_OVERALLOCATED',
      'PAYMENT_UNALLOCATED_MISMATCH',
      'ALLOCATED_INVOICE_NOT_FOUND',
      'INVOICE_PAYMENT_LINK_MISMATCH',
      'PAYMENT_ALLOCATION_LINK_MISMATCH',
    ]));
    // The reversed payment is in no total, and its invoice row raises nothing.
    expect(paged.totals.paymentAmount).toBe(310);
    expect(paged.discrepancies.some(row => row.paymentId === P4)).toBe(false);
  }, 60000);

  test('a period with no payments answers an empty report without reading invoices', async () => {
    const reconciler = createPaymentAllocationReconciler();
    await inTenant(async () => {
      await eachPage(
        Payment.find({ ...MATCH, date: { $gte: new Date('2030-01-01'), $lte: new Date('2030-01-31') } })
          .select('_id amount status unallocatedAmount allocations'),
        page => reconciler.addPayments(page),
        { pageSize: 2 },
      );
    });
    expect(reconciler.invoiceIds()).toEqual([]);
    expect(reconciler.finish()).toMatchObject({
      reconciled: true, paymentCount: 0, invoiceCount: 0, discrepancyCount: 0,
      totals: { paymentAmount: 0, allocatedAmount: 0, unallocatedAmount: 0 },
    });
  }, 60000);
});

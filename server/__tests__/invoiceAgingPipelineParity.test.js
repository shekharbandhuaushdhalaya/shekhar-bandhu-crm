const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Invoice = require('../models/Invoice');
const { buildInvoiceAgingReport } = require('../services/invoiceAgingService');
const { runInvoiceAgingReport } = require('../services/invoiceAgingPipeline');
const { runWithTenant } = require('../utils/tenantContext');

// Two implementations of the same ageing report: the pure JS specification and
// the aggregation that replaced the full-collection read. The test seeds a real
// database and fails on any difference in brackets, party rows, invoice detail
// or totals.
jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = fn => runWithTenant({ firmId }, fn);
const now = new Date('2026-12-05T12:00:00.000Z');

const customer = (name, id) => ({ customerId: id, customerName: name });

const documents = () => {
  const deep = new mongoose.Types.ObjectId();
  const fresh = new mongoose.Types.ObjectId();
  const cash = new mongoose.Types.ObjectId();
  const nameless = new mongoose.Types.ObjectId();
  return [
    // 96 days overdue: b90_plus
    { invoiceNo: 'S-1', type: 'sale', ...customer('Deep Pharmacy', deep), date: new Date('2026-08-01T00:00:00.000Z'), dueDate: new Date('2026-08-31T00:00:00.000Z'), amount: 1000, amountPaid: 250.5, isFinalized: true, status: 'finalized', mode: 'regular' },
    // 20 days overdue: b0_30
    { invoiceNo: 'S-2', type: 'sale', ...customer('Deep Pharmacy', deep), date: new Date('2026-10-01T00:00:00.000Z'), dueDate: new Date('2026-11-15T00:00:00.000Z'), amount: 400.25, amountPaid: 0, isFinalized: true, status: 'finalized', mode: 'regular' },
    // due today: notDue
    { invoiceNo: 'S-3', type: 'sale', ...customer('Fresh Chemist', fresh), date: new Date('2026-11-20T00:00:00.000Z'), dueDate: new Date('2026-12-05T00:00:00.000Z'), amount: 300, amountPaid: 0, isFinalized: true, status: 'finalized', mode: 'regular' },
    // 45 days overdue: b31_60
    { invoiceNo: 'S-4', type: 'sale', ...customer('Fresh Chemist', fresh), date: new Date('2026-09-01T00:00:00.000Z'), dueDate: new Date('2026-10-21T00:00:00.000Z'), amount: 700, amountPaid: 100, isFinalized: true, status: 'finalized', mode: 'regular' },
    // cash: excluded when the user cannot see cash
    { invoiceNo: 'S-5', type: 'sale', ...customer('Cash Counter', cash), date: new Date('2026-07-01T00:00:00.000Z'), dueDate: new Date('2026-07-01T00:00:00.000Z'), amount: 90, amountPaid: 0, isFinalized: true, status: 'finalized', mode: 'cash' },
    // fully paid and cancelled: never counted
    { invoiceNo: 'S-6', type: 'sale', ...customer('Fresh Chemist', fresh), date: new Date('2026-06-01T00:00:00.000Z'), dueDate: new Date('2026-06-01T00:00:00.000Z'), amount: 500, amountPaid: 500, isFinalized: true, status: 'finalized', mode: 'regular' },
    { invoiceNo: 'S-7', type: 'sale', ...customer('Fresh Chemist', fresh), date: new Date('2026-06-01T00:00:00.000Z'), dueDate: new Date('2026-06-01T00:00:00.000Z'), amount: 900, amountPaid: 0, isFinalized: true, status: 'cancelled', mode: 'regular' },
    // no id: grouped by trimmed, lower-cased name
    { invoiceNo: 'S-8', type: 'sale', ...customer('  Walk In  ', nameless), date: new Date('2026-09-10T00:00:00.000Z'), dueDate: new Date('2026-09-10T00:00:00.000Z'), amount: 150.75, amountPaid: 0.25, isFinalized: true, status: 'finalized', mode: 'regular' },
    // 70 days overdue: b61_90
    { invoiceNo: 'S-9', type: 'sale', ...customer('Fresh Chemist', fresh), date: new Date('2026-08-20T00:00:00.000Z'), dueDate: new Date('2026-09-26T00:00:00.000Z'), amount: 200, amountPaid: 0, isFinalized: true, status: 'finalized', mode: 'regular' },
    // a purchase for the vendor side, where the net total wins
    { invoiceNo: 'P-1', type: 'purchase', vendorId: new mongoose.Types.ObjectId(), supplierName: 'Supplier One', date: new Date('2026-08-01T00:00:00.000Z'), dueDate: new Date('2026-08-01T00:00:00.000Z'), amount: 1200, nettTotal: 1000, amountPaid: 200, isFinalized: true, status: 'finalized', mode: 'regular' },
  ];
};

async function legacy(options) {
  const filter = { isFinalized: true, status: { $nin: ['paid', 'cancelled', 'Cancelled'] } };
  if (options.partyType === 'Vendor') filter.type = 'purchase';
  else filter.type = 'sale';
  const rows = await Invoice.find(filter).sort({ date: -1 }).lean();
  return buildInvoiceAgingReport(rows, options);
}

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Invoice.deleteMany({});
  await asFirm(() => Invoice.create(documents().map(doc => ({ ...doc, firmId }))));
});

describe('the ageing aggregation agrees with the JS specification', () => {
  const cases = [
    { name: 'customer ageing, page one', options: { partyType: 'Customer', now, includeCash: true, page: 1, limit: 50 } },
    { name: 'customer ageing without cash', options: { partyType: 'Customer', now, includeCash: false, page: 1, limit: 50 } },
    { name: 'one bracket, summary unchanged', options: { partyType: 'Customer', now, includeCash: true, page: 1, limit: 50, bucket: 'b90_plus' } },
    { name: 'sorted by the 90+ column', options: { partyType: 'Customer', now, includeCash: true, page: 1, limit: 50, sort: 'b90_plus' } },
    { name: 'a second page of two parties', options: { partyType: 'Customer', now, includeCash: true, page: 2, limit: 2 } },
    { name: 'vendor ageing uses the net total', options: { partyType: 'Vendor', now, includeCash: true, page: 1, limit: 50 } },
  ];

  test.each(cases)('$name', async ({ options }) => {
    const [expected, actual] = await Promise.all([legacy(options), runInvoiceAgingReport(options)]);
    expect(actual).toEqual(expected);
  });
});

describe('the ageing aggregation keeps the report readable', () => {
  test('the summary covers every invoice even when one bracket is requested', async () => {
    const all = await runInvoiceAgingReport({ partyType: 'Customer', now, includeCash: true, page: 1, limit: 50 });
    const narrow = await runInvoiceAgingReport({ partyType: 'Customer', now, includeCash: true, page: 1, limit: 50, bucket: 'b90_plus' });

    expect(narrow.summary).toEqual(all.summary);
    expect(narrow.customers.length).toBeLessThan(all.customers.length);
  });

  test('cash invoices leave both the summary and the rows when the user cannot see cash', async () => {
    const withCash = await runInvoiceAgingReport({ partyType: 'Customer', now, includeCash: true, page: 1, limit: 50 });
    const withoutCash = await runInvoiceAgingReport({ partyType: 'Customer', now, includeCash: false, page: 1, limit: 50 });

    expect(withCash.summary.totalOutstanding - withoutCash.summary.totalOutstanding).toBe(90);
    expect(withoutCash.customers.some(row => row.customerName === 'Cash Counter')).toBe(false);
  });

  test('the page is bounded and the party count is reported', async () => {
    const report = await runInvoiceAgingReport({ partyType: 'Customer', now, includeCash: true, page: 1, limit: 2 });
    expect(report.customers).toHaveLength(2);
    expect(report.total).toBeGreaterThan(2);
    expect(report.totalPages).toBe(Math.ceil(report.total / 2));
  });

  test('only the requested page carries invoice detail', async () => {
    const report = await runInvoiceAgingReport({ partyType: 'Customer', now, includeCash: true, page: 1, limit: 1 });
    expect(report.customers).toHaveLength(1);
    expect(report.customers[0].invoices.length).toBeGreaterThan(0);
    expect(report.customers[0].invoices[0]).toMatchObject({
      invoiceNo: expect.any(String),
      balanceDue: expect.any(Number),
      bracket: expect.any(String),
    });
  });
});

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Invoice = require('../models/Invoice');
const { summariseCollections, loadCollectionsReport } = require('../services/collectionsReportService');
const { runWithTenant } = require('../utils/tenantContext');

// /sales-intelligence/collections read every open invoice to add up four buckets
// and hand back the whole list. The buckets are now a $group and the list a page;
// this compares the aggregation against the JS it replaced over a real database.
jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = fn => runWithTenant({ firmId }, fn);
const now = new Date('2026-12-05T12:00:00.000Z');

const documents = () => [
  // due exactly today: dueToday
  { invoiceNo: 'S-1', amount: 100, amountPaid: 0, date: new Date('2026-11-05T00:00:00.000Z'), dueDate: new Date('2026-12-05T00:00:00.000Z') },
  // 10 days overdue: days1to30, part paid
  { invoiceNo: 'S-2', amount: 250.55, amountPaid: 100.25, date: new Date('2026-11-01T00:00:00.000Z'), dueDate: new Date('2026-11-25T00:00:00.000Z') },
  // 45 days overdue: days31to60
  { invoiceNo: 'S-3', amount: 700, amountPaid: 0, date: new Date('2026-10-01T00:00:00.000Z'), dueDate: new Date('2026-10-21T00:00:00.000Z') },
  // 120 days overdue: days60plus
  { invoiceNo: 'S-4', amount: 1200.4, amountPaid: 200.4, date: new Date('2026-07-01T00:00:00.000Z'), dueDate: new Date('2026-08-07T00:00:00.000Z') },
  // not due yet: the existing rule counts it in days1to30
  { invoiceNo: 'S-5', amount: 500, amountPaid: 0, date: new Date('2026-11-20T00:00:00.000Z'), dueDate: new Date('2027-01-20T00:00:00.000Z') },
  // zero amount falls through to nettTotal
  { invoiceNo: 'S-6', amount: 0, nettTotal: 80, amountPaid: 0, date: new Date('2026-11-01T00:00:00.000Z'), dueDate: new Date('2026-11-11T00:00:00.000Z') },
  // fully paid stays in the report, at a zero balance
  { invoiceNo: 'S-7', amount: 300, amountPaid: 300, date: new Date('2026-11-01T00:00:00.000Z'), dueDate: new Date('2026-11-11T00:00:00.000Z') },
  // excluded by status
  { invoiceNo: 'S-8', amount: 900, amountPaid: 0, status: 'cancelled', date: new Date('2026-11-01T00:00:00.000Z'), dueDate: new Date('2026-11-11T00:00:00.000Z') },
  { invoiceNo: 'S-9', amount: 900, amountPaid: 0, status: 'draft', date: new Date('2026-11-01T00:00:00.000Z'), dueDate: new Date('2026-11-11T00:00:00.000Z') },
  // a purchase is not part of receivables
  { invoiceNo: 'P-1', type: 'purchase', amount: 400, amountPaid: 0, date: new Date('2026-11-01T00:00:00.000Z'), dueDate: new Date('2026-11-11T00:00:00.000Z') },
].map(doc => ({ type: 'sale', isFinalized: true, status: 'finalized', mode: 'regular', ...doc }));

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

describe('the collections aggregation agrees with the JS it replaced', () => {
  test('the buckets and every row match', async () => {
    const rows = await Invoice.find({ type: 'sale', isFinalized: true, status: { $nin: ['paid', 'cancelled', 'draft'] } })
      .sort({ dueDate: 1, date: 1, _id: 1 })
      .lean();
    const expected = summariseCollections(rows, now);
    const actual = await loadCollectionsReport({ now, skip: 0, limit: 100 });

    expect(actual.buckets).toEqual(expected.buckets);
    expect(actual.rows).toEqual(expected.rows);
  });

  test('the buckets cover every open invoice even though the rows are a page', async () => {
    const all = await loadCollectionsReport({ now, skip: 0, limit: 100 });
    const page = await loadCollectionsReport({ now, skip: 0, limit: 2 });

    expect(page.buckets).toEqual(all.buckets);
    expect(page.rows).toHaveLength(2);
    expect(page.total).toBe(all.rows.length);
    expect(page.totalPages).toBe(Math.ceil(all.rows.length / 2));
  });

  test('a second page continues where the first stopped', async () => {
    const first = await loadCollectionsReport({ now, skip: 0, limit: 3 });
    const second = await loadCollectionsReport({ now, skip: 3, limit: 3 });

    expect(first.rows.map(row => row.invoiceNo)).not.toEqual(second.rows.map(row => row.invoiceNo));
    expect(first.rows.map(row => row.invoiceNo).filter(no => second.rows.some(row => row.invoiceNo === no))).toEqual([]);
  });
});

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Invoice = require('../models/Invoice');
const { summariseTdsTcs, loadTdsTcsSummary } = require('../services/tdsTcsSummaryService');
const { runWithTenant } = require('../utils/tenantContext');

// The TCS summary read every invoice that ever carried TCS to build two small
// tables. It is a $facet now; this compares it against the JS it replaced.
jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = fn => runWithTenant({ firmId }, fn);
const now = new Date('2026-12-05T12:00:00.000Z');
const customerA = new mongoose.Types.ObjectId();
const customerB = new mongoose.Types.ObjectId();

const documents = () => [
  { invoiceNo: 'S-1', customerId: customerA, customerName: 'Alpha Pharma', amount: 10000, tcsAmount: 10, tcsApplicable: true, date: new Date('2026-11-10T06:00:00.000Z') },
  { invoiceNo: 'S-2', customerId: customerA, customerName: 'Alpha Pharma', amount: 5000.5, tcsAmount: 5.25, date: new Date('2026-11-25T06:00:00.000Z') },
  { invoiceNo: 'S-3', customerId: customerB, customerName: 'Beta Meds', amount: 0, nettTotal: 2000, tcsAmount: 2, date: new Date('2026-10-02T06:00:00.000Z') },
  { invoiceNo: 'S-4', customerName: 'Walk In', amount: 700, tcsAmount: 0.7, tcsApplicable: true, date: new Date('2026-10-20T06:00:00.000Z') },
  { invoiceNo: 'S-5', customerId: customerB, customerName: 'Beta Meds', amount: 900, tcsAmount: 0, tcsApplicable: true, date: new Date('2026-12-01T06:00:00.000Z') },
  // no TCS: excluded
  { invoiceNo: 'S-6', customerId: customerA, customerName: 'Alpha Pharma', amount: 4000, tcsAmount: 0, date: new Date('2026-11-11T06:00:00.000Z') },
  // not finalized: excluded
  { invoiceNo: 'S-7', customerId: customerA, customerName: 'Alpha Pharma', amount: 4000, tcsAmount: 40, isFinalized: false, date: new Date('2026-11-11T06:00:00.000Z') },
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

const SPEC_FILTER = { type: 'sale', isFinalized: true, $or: [{ tcsApplicable: true }, { tcsAmount: { $gt: 0 } }] };

describe('the TCS summary aggregation agrees with the JS it replaced', () => {
  test('the totals, the months and the customers all match', async () => {
    const rows = await Invoice.find(SPEC_FILTER).sort({ date: -1 }).lean();
    const expected = summariseTdsTcs(rows, now);
    const actual = await loadTdsTcsSummary({ now });

    expect(actual.totalInvoicesWithTcs).toBe(expected.totalInvoicesWithTcs);
    expect(actual.totalTcsCollected).toBeCloseTo(expected.totalTcsCollected, 2);
    expect(actual.byMonth).toEqual(expected.byMonth);
    // Equal totalTcs ties have no defined order; compare the tables keyed.
    expect(actual.byCustomer).toHaveLength(expected.byCustomer.length);
    for (const row of expected.byCustomer) {
      expect(actual.byCustomer.find(entry => entry.customerName === row.customerName)).toMatchObject({
        totalTcs: row.totalTcs,
        invoiceCount: row.invoiceCount,
      });
    }
  });

  test('a customer with no id is grouped by name', async () => {
    const actual = await loadTdsTcsSummary({ now });
    const walkIn = actual.byCustomer.find(row => row.customerName === 'Walk In');

    expect(walkIn).toBeDefined();
    expect(walkIn.customerId).toBeNull();
    expect(walkIn.totalTcs).toBe(0.7);
  });

  test('a date range narrows the report without changing the shape', async () => {
    const actual = await loadTdsTcsSummary({
      now,
      dateFilter: { date: { $gte: new Date('2026-11-01T00:00:00.000Z'), $lte: new Date('2026-11-30T23:59:59.999Z') } },
    });

    expect(actual.totalInvoicesWithTcs).toBe(2);
    expect(actual.byMonth.map(row => row.month)).toEqual(['2026-11']);
    expect(actual.byCustomer.map(row => row.customerName)).toEqual(['Alpha Pharma']);
  });
});

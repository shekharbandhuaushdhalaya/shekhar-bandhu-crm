const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const MrVisit = require('../models/MrVisit');
const MrExpense = require('../models/MrExpense');
const MrDailyLog = require('../models/MrDailyLog');
const {
  summariseVisitsByMr,
  summariseExpensesByMr,
  summariseAttendanceByMr,
  loadVisitSummaryByMr,
  loadExpenseSummaryByMr,
  loadAttendanceSummaryByMr,
} = require('../services/mrActivitySummaryService');
const { runWithTenant } = require('../utils/tenantContext');

// The MR dashboard read every visit, expense and daily log for the selected reps
// and added them up per rep. Each reduction is a $group now; this compares it
// against the JS it replaced.
jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = fn => runWithTenant({ firmId }, fn);
const mrA = new mongoose.Types.ObjectId();
const mrB = new mongoose.Types.ObjectId();
const from = new Date('2026-11-01T00:00:00.000Z');
const to = new Date('2026-11-30T23:59:59.999Z');
const dateFilter = { date: { $gte: from, $lte: to } };

const visits = () => [
  { mrId: mrA, date: new Date('2026-11-03T06:00:00.000Z'), status: 'checked_out', orderTaken: true, orderAmount: 1200.5 },
  { mrId: mrA, date: new Date('2026-11-04T06:00:00.000Z'), status: 'checked_out', orderTaken: false },
  { mrId: mrA, date: new Date('2026-11-05T06:00:00.000Z'), status: 'checked_out', orderTaken: true, orderAmount: 300 },
  { mrId: mrB, date: new Date('2026-11-06T06:00:00.000Z'), status: 'planned' },
  // excluded: cancelled, and outside the period
  { mrId: mrA, date: new Date('2026-11-07T06:00:00.000Z'), status: 'cancelled', orderTaken: true, orderAmount: 999 },
  { mrId: mrA, date: new Date('2026-10-31T06:00:00.000Z'), status: 'checked_out', orderTaken: true, orderAmount: 999 },
];

const expenses = () => [
  { mrId: mrA, date: new Date('2026-11-03T06:00:00.000Z'), status: 'approved', amount: 250 },
  { mrId: mrA, date: new Date('2026-11-09T06:00:00.000Z'), status: 'approved', amount: 120.25 },
  { mrId: mrB, date: new Date('2026-11-10T06:00:00.000Z'), status: 'approved', amount: 80 },
  // excluded: not approved
  { mrId: mrA, date: new Date('2026-11-11T06:00:00.000Z'), status: 'pending', amount: 500 },
];

const dailyLogs = () => [
  { mrId: mrA, date: new Date('2026-11-03T06:00:00.000Z'), totalDistance: 42.5 },
  { mrId: mrA, date: new Date('2026-11-04T06:00:00.000Z'), totalDistance: 31 },
  { mrId: mrB, date: new Date('2026-11-06T06:00:00.000Z') },
];

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([MrVisit.deleteMany({}), MrExpense.deleteMany({}), MrDailyLog.deleteMany({})]);
  await asFirm(async () => {
    await MrVisit.create(visits().map(doc => ({ doctorName: 'Dr Rao', ...doc, firmId })));
    await MrExpense.create(expenses().map(doc => ({ category: 'travel', ...doc, firmId })));
    await MrDailyLog.create(dailyLogs().map(doc => ({ ...doc, firmId })));
  });
});

const visitFilter = { mrId: { $in: [mrA, mrB] }, ...dateFilter };

describe('the MR activity summaries agree with the JS they replaced', () => {
  test('visits, orders and enquiry value match per rep', async () => {
    const rows = await MrVisit.find({ ...visitFilter, status: { $ne: 'cancelled' } }).lean();
    const expected = summariseVisitsByMr(rows);
    const actual = await loadVisitSummaryByMr({ mrIds: [mrA, mrB], dateFilter });

    expect(actual).toEqual(expected);
    expect(actual[String(mrA)]).toEqual({ total: 3, orders: 2, orderEnquiryValue: 1500.5 });
    expect(actual[String(mrB)]).toEqual({ total: 1, orders: 0, orderEnquiryValue: 0 });
  });

  test('approved expenses only, summed per rep', async () => {
    const rows = await MrExpense.find({ ...visitFilter, status: 'approved' }).lean();
    const expected = summariseExpensesByMr(rows);
    const actual = await loadExpenseSummaryByMr({ mrIds: [mrA, mrB], dateFilter });

    expect(actual).toEqual(expected);
    expect(actual[String(mrA)]).toBeCloseTo(370.25, 9);
    expect(actual[String(mrB)]).toBeCloseTo(80, 9);
  });

  test('attendance counts days and distance per rep', async () => {
    const rows = await MrDailyLog.find(visitFilter).lean();
    const expected = summariseAttendanceByMr(rows);
    const actual = await loadAttendanceSummaryByMr({ mrIds: [mrA, mrB], dateFilter });

    expect(actual).toEqual(expected);
    expect(actual[String(mrA)]).toEqual({ days: 2, totalDistance: 73.5 });
    // A log without a distance still counts as a day worked.
    expect(actual[String(mrB)]).toEqual({ days: 1, totalDistance: 0 });
  });

  test('a rep with no activity has no row, so the route falls back to zero', async () => {
    const other = new mongoose.Types.ObjectId();
    const actual = await loadVisitSummaryByMr({ mrIds: [other], dateFilter });

    expect(actual).toEqual({});
  });
});

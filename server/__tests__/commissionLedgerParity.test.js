/**
 * The commission ledger, against the rule the browser used to apply.
 *
 * `services/commissionLedger` moved per-order commission into an aggregation so the
 * period's total covers every order while the rows stay a windowed list. The reference
 * below is the mapper the route shipped before that: same rule lookup, same slab lookup,
 * same rounding. If the pipeline and the mapper ever disagree — a slab boundary, a rule
 * order, a person name fallback — one of these fails.
 */
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');

const { runWithTenant } = require('../utils/tenantContext');
const Order = require('../models/Order');
const CommissionRule = require('../models/CommissionRule');
const { money } = require('../services/salesPricingService');
const { commissionLedger, RULE_MATCH } = require('../services/commissionLedger');

const FIRM = new mongoose.Types.ObjectId();
const OTHER_FIRM = new mongoose.Types.ObjectId();
const MR_ONE = new mongoose.Types.ObjectId();
const MR_TWO = new mongoose.Types.ObjectId();
const FROM = new Date('2026-12-01T00:00:00.000Z');
const TO = new Date('2026-12-31T23:59:59.999Z');
const IN_PERIOD = new Date('2026-12-15T06:00:00.000Z');

const order = (id, fields) => ({
  _id: new mongoose.Types.ObjectId(id),
  firmId: FIRM,
  orderNo: `SO-${id.slice(-4)}`,
  status: 'confirmed',
  createdAt: IN_PERIOD,
  totalAmount: 1000,
  sourcePersonId: MR_ONE,
  sourcePersonName: 'MR One',
  mrName: '',
  ...fields,
});

const ORDERS = [
  order('507f1f77bcf86cd799440001', { totalAmount: 1000 }),
  order('507f1f77bcf86cd799440002', { totalAmount: 49000 }),
  order('507f1f77bcf86cd799440003', { totalAmount: 51000, sourcePersonId: MR_TWO, sourcePersonName: '' }),
  order('507f1f77bcf86cd799440004', { totalAmount: 999999, sourcePersonId: MR_TWO, sourcePersonName: '', mrName: 'MR Two' }),
  // Outside the totals: a draft, a cancellation, and a direct order with no source person.
  order('507f1f77bcf86cd799440005', { totalAmount: 5000, status: 'draft' }),
  order('507f1f77bcf86cd799440006', { totalAmount: 5000, status: 'cancelled' }),
  order('507f1f77bcf86cd799440007', { totalAmount: 5000, sourcePersonId: null }),
  // Exactly on a slab boundary: `>= min` and `<= max` are both part of the rule.
  order('507f1f77bcf86cd799440008', { totalAmount: 50000 }),
];

const globalRule = fields => ({ firmId: FIRM, name: 'Global', active: true, basis: 'net_sales', percent: 2, validFrom: new Date('2026-01-01'), ...fields });
const personRule = fields => ({ firmId: FIRM, name: 'Person', active: true, basis: 'net_sales', personId: MR_ONE, percent: 3, validFrom: new Date('2026-01-01'), ...fields });

/** The mapper the route shipped before the aggregation, unchanged. */
function referenceReport(orders, rules) {
  const rows = [...orders]
    .sort((a, b) => String(a._id).localeCompare(String(b._id)))
    .map(row => {
      let rate = 0;
      const rule = rules.find(r => (!r.personId || String(r.personId) === String(row.sourcePersonId)) && r.basis === 'net_sales');
      if (rule) {
        rate = Number(rule.percent || 0);
        const slab = (rule.slabs || []).find(slabRow => Number(row.totalAmount) >= Number(slabRow.min || 0) && (slabRow.max == null || Number(row.totalAmount) <= Number(slabRow.max)));
        if (slab) rate = Number(slab.percent || rate);
      }
      return {
        orderId: String(row._id),
        orderNo: row.orderNo,
        personId: String(row.sourcePersonId),
        personName: row.sourcePersonName || row.mrName,
        netSales: Number(row.totalAmount),
        rate,
        commission: money(Number(row.totalAmount) * rate / 100),
      };
    });
  return { rows, total: money(rows.reduce((sum, row) => sum + row.commission, 0)) };
}

/** The pipeline answers the same rows, in the order the query sorts them, with ObjectIds. */
const asComparable = rows => rows.map(row => ({
  orderId: String(row.orderId),
  orderNo: row.orderNo,
  personId: String(row.personId),
  personName: row.personName ?? null,
  netSales: Number(row.netSales),
  rate: Number(row.rate),
  commission: Number(row.commission),
}));

let server;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri(), { dbName: 'commission-ledger' });
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await server.stop();
});

beforeEach(async () => {
  await Promise.all([Order.deleteMany({}), CommissionRule.deleteMany({})]);
  await Order.collection.insertMany(ORDERS);
  await Order.collection.insertMany([
    order('507f1f77bcf86cd799449001', { firmId: OTHER_FIRM, totalAmount: 100000 }),
  ]);
});

const inTenant = fn => runWithTenant({ firmId: String(FIRM) }, fn);

async function expected() {
  return inTenant(async () => {
    const [orders, rules] = await Promise.all([
      Order.find({ createdAt: { $gte: FROM, $lte: TO }, status: { $nin: ['draft', 'cancelled'] }, sourcePersonId: { $ne: null } })
        .select('orderNo sourcePersonId sourcePersonName mrName totalAmount').lean(),
      CommissionRule.find(RULE_MATCH(FROM, TO)).select('personId percent slabs basis').lean(),
    ]);
    return referenceReport(orders, rules);
  });
}

describe('the commission ledger agrees with the mapper it replaced', () => {
  test('every page is a slice of the same ledger, and the total covers the period', async () => {
    await CommissionRule.collection.insertMany([
      globalRule({ _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799448001') }),
    ]);
    const reference = await expected();
    expect(reference.rows).toHaveLength(5);
    expect(reference.total).toBe(20 + 980 + 1020 + 19999.98 + 1000);

    for (const limit of [1, 2, 3, 100]) {
      const seen = [];
      const pages = Math.ceil(reference.rows.length / limit);
      for (let page = 1; page <= pages; page += 1) {
        const report = await inTenant(() => commissionLedger({ from: FROM, to: TO, page, limit }));
        expect(report.totalCount).toBe(reference.rows.length);
        expect(report.total).toBe(reference.total);
        seen.push(...asComparable(report.rows));
      }
      expect({ limit, rows: seen }).toEqual({ limit, rows: reference.rows });
    }
  }, 60000);

  test('slabs pick the band the order falls in, and the person rule applies when it is alone', async () => {
    await CommissionRule.collection.insertMany([
      personRule({
        _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799448002'),
        slabs: [{ min: 0, max: 49999.99, percent: 1.5 }, { min: 50000, max: null, percent: 2.5 }],
      }),
      personRule({ _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799448003'), personId: MR_TWO, percent: 4, slabs: [] }),
    ]);
    const reference = await expected();
    // In `_id` order: MR One 1000 and 49000 in the lower band, MR Two 51000 and 999999 on
    // their own rule, then MR One 50000 — exactly on the boundary, so it takes the upper band.
    expect(reference.rows.map(row => row.rate)).toEqual([1.5, 1.5, 4, 4, 2.5]);

    const report = await inTenant(() => commissionLedger({ from: FROM, to: TO, page: 1, limit: 100 }));
    expect(asComparable(report.rows)).toEqual(reference.rows);
    expect(report.total).toBe(reference.total);
  }, 60000);

  test('a global rule listed first wins, which is how the mapper behaved', async () => {
    await CommissionRule.collection.insertMany([
      globalRule({ _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799448004'), percent: 2 }),
      personRule({ _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799448005'), percent: 9 }),
    ]);
    const reference = await expected();
    expect(reference.rows.every(row => row.rate === 2)).toBe(true);

    const report = await inTenant(() => commissionLedger({ from: FROM, to: TO, page: 1, limit: 100 }));
    expect(asComparable(report.rows)).toEqual(reference.rows);
  }, 60000);

  test('inactive, out-of-window and collections rules pay nothing', async () => {
    await CommissionRule.collection.insertMany([
      globalRule({ _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799448006'), active: false }),
      globalRule({ _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799448007'), validFrom: new Date('2027-01-01') }),
      globalRule({ _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799448008'), basis: 'collections' }),
    ]);
    const reference = await expected();
    expect(reference.rows.every(row => row.rate === 0 && row.commission === 0)).toBe(true);

    const report = await inTenant(() => commissionLedger({ from: FROM, to: TO, page: 1, limit: 100 }));
    expect(asComparable(report.rows)).toEqual(reference.rows);
    expect(report.total).toBe(0);
  }, 60000);

  test('a period with no orders answers an empty ledger rather than an empty object', async () => {
    const report = await inTenant(() => commissionLedger({
      from: new Date('2027-06-01'), to: new Date('2027-06-30'), page: 1, limit: 25,
    }));
    expect(report).toEqual({ rows: [], total: 0, totalCount: 0 });
  }, 60000);
});

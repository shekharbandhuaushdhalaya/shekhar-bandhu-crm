const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const MrVisit = require('../models/MrVisit');
const Invoice = require('../models/Invoice');
const Order = require('../models/Order');
const MrExpense = require('../models/MrExpense');
const {
  loadVisitCountsByDoctor,
  doctorInvoiceMatch,
  loadDoctorInvoiceTotals,
} = require('../services/doctorInsightsService');
const { loadMrAttributionSummary } = require('../services/mrAttributionService');
const { runWithTenant } = require('../utils/tenantContext');

// The doctor list counted this month's visits per doctor, the doctor panels
// summed one doctor's prescriptions, and the attribution panel summed one rep's
// calls, promotions, orders and expenses. Each answer is a count or a sum.
jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = fn => runWithTenant({ firmId }, fn);
const doctor = { _id: new mongoose.Types.ObjectId(), name: 'Dr Meera Rao' };
const otherDoctor = new mongoose.Types.ObjectId();
const mrId = new mongoose.Types.ObjectId();

const startOfMonth = new Date('2026-11-01T00:00:00.000Z');
const endOfMonth = new Date('2026-11-30T23:59:59.999Z');
const visitFilter = { date: { $gte: startOfMonth, $lte: endOfMonth } };

const visits = () => [
  // id and name both present: counts once in each map
  { mrId, doctorId: doctor._id, doctorName: 'Dr Meera Rao', date: new Date('2026-11-03T06:00:00.000Z') },
  // name only, with surrounding space and different case
  { mrId, doctorId: null, doctorName: '  dr meera rao ', date: new Date('2026-11-04T06:00:00.000Z') },
  // id only
  { mrId, doctorId: otherDoctor, date: new Date('2026-11-05T06:00:00.000Z') },
  // neither: counted in no map
  { mrId, doctorId: null, doctorName: '', date: new Date('2026-11-06T06:00:00.000Z') },
  // outside the month
  { mrId, doctorId: doctor._id, doctorName: 'Dr Meera Rao', date: new Date('2026-10-30T06:00:00.000Z') },
];

const invoices = () => [
  { invoiceNo: 'RX-1', date: new Date('2026-11-03T00:00:00.000Z'), prescribingDoctorId: doctor._id, amount: 1200.5, items: [{ name: 'Herbal', qty: 1, price: 1200.5 }] },
  { invoiceNo: 'RX-2', date: new Date('2026-11-04T00:00:00.000Z'), doctorName: 'dr meera rao', amount: 300, items: [{ name: 'Herbal', qty: 1, price: 300 }] },
  { invoiceNo: 'RX-3', date: new Date('2026-11-05T00:00:00.000Z'), doctorName: 'Dr Someone Else', amount: 999, items: [{ name: 'Herbal', qty: 1, price: 999 }] },
];

const orderBase = () => ({
  name: 'Clinic', email: 'clinic@example.com', phone: '9999999999', shippingAddress: 'Pune',
  status: 'pending', items: [],
});

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([
    MrVisit.deleteMany({}), Invoice.deleteMany({}), Order.deleteMany({}), MrExpense.deleteMany({}),
  ]);
  await asFirm(async () => {
    // A visit with only an id, or only a blank name, cannot pass validation -
    // which is exactly why the count has to tolerate those shapes.
    await MrVisit.collection.insertMany(visits().map(doc => ({ ...doc, firmId })));
    await Invoice.create(invoices().map(doc => ({ ...doc, type: 'sale', firmId })));
    await MrExpense.create([
      { mrId, date: new Date('2026-11-03T00:00:00.000Z'), category: 'travel', amount: 250, firmId },
      { mrId, date: new Date('2026-11-09T00:00:00.000Z'), category: 'food', amount: 100.5, firmId },
      { mrId, date: new Date('2026-10-01T00:00:00.000Z'), category: 'travel', amount: 999, firmId },
    ]);
  });
});

describe('doctor panels agree with the JS they replaced', () => {
  test('visit counts key on id and on the typed name, without double counting the month', async () => {
    const { byId, byName } = await loadVisitCountsByDoctor({ visitFilter });

    expect(byId[String(doctor._id)]).toBe(1);
    expect(byId[String(otherDoctor)]).toBe(1);
    expect(byName['dr meera rao']).toBe(2);
    // the blank name is not a doctor
    expect(Object.keys(byName)).toEqual(['dr meera rao']);
  });

  test('a doctor is matched by id or by the typed name, case-insensitively', async () => {
    const totals = await loadDoctorInvoiceTotals(doctorInvoiceMatch(doctor));

    expect(totals).toEqual({ totalRxRevenue: 1500.5, invoiceCount: 2 });
  });

  test('a doctor with no prescriptions gets zero, not a missing row', async () => {
    const totals = await loadDoctorInvoiceTotals(doctorInvoiceMatch({ _id: new mongoose.Types.ObjectId(), name: 'Dr Nobody' }));

    expect(totals).toEqual({ totalRxRevenue: 0, invoiceCount: 0 });
  });
});

describe('MR attribution agrees with the JS it replaced', () => {
  test('calls, promotions, orders and field cost are counted over the caller window', async () => {
    await asFirm(() => Order.create([
      { ...orderBase(), totalAmount: 500, sourcePersonId: mrId, createdAt: new Date('2026-11-04T00:00:00.000Z'), firmId },
      { ...orderBase(), totalAmount: 250.25, mrId, createdAt: new Date('2026-11-05T00:00:00.000Z'), firmId },
      // excluded: draft, cancelled, outside the window
      { ...orderBase(), totalAmount: 999, sourcePersonId: mrId, status: 'draft', createdAt: new Date('2026-11-06T00:00:00.000Z'), firmId },
      { ...orderBase(), totalAmount: 999, sourcePersonId: mrId, status: 'cancelled', createdAt: new Date('2026-11-07T00:00:00.000Z'), firmId },
      { ...orderBase(), totalAmount: 999, sourcePersonId: mrId, createdAt: new Date('2026-10-01T00:00:00.000Z'), firmId },
    ]));

    await MrVisit.updateOne(
      { doctorName: 'Dr Meera Rao' },
      { $set: { promotedProducts: [{ productId: new mongoose.Types.ObjectId() }, { productId: new mongoose.Types.ObjectId() }] } }
    );

    const summary = await loadMrAttributionSummary({ mrId, from: startOfMonth, to: endOfMonth });

    expect(summary.calls).toBe(4);
    expect(summary.promotions).toBe(2);
    expect(summary.orders).toBe(2);
    expect(summary.sales).toBeCloseTo(750.25, 9);
    expect(summary.cost).toBeCloseTo(350.5, 9);
  });

  test('an empty window reports zeros rather than nulls', async () => {
    const summary = await loadMrAttributionSummary({
      mrId: new mongoose.Types.ObjectId(),
      from: startOfMonth,
      to: endOfMonth,
    });

    expect(summary).toEqual({ calls: 0, promotions: 0, orders: 0, sales: 0, cost: 0 });
  });
});

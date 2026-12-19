const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/idempotency', () => (req, res, next) => next());
jest.mock('../middleware/requiredIdempotency', () => (req, res, next) => next());
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn().mockResolvedValue(undefined) }));

const Customer = require('../models/Customer');
const Invoice = require('../models/Invoice');
const Order = require('../models/Order');
const Warehouse = require('../models/Warehouse');
const Challan = require('../models/Challan');
const Decision = require('../models/Decision');
const SystemSettings = require('../models/SystemSettings');
const creditControl = require('../services/creditControlService');

const challanRoutes = require('../routes/sales/challans');

const DAY = 24 * 60 * 60 * 1000;

let mongoServer;
let app;

const customerDoc = (overrides = {}) => ({
  name: 'Kashi Ayurveda Stores',
  company: 'Kashi Ayurveda Stores',
  creditLimit: 0,
  ...overrides,
});

const invoiceDoc = (invoiceNo, overrides = {}) => ({
  invoiceNo,
  type: 'sale',
  isFinalized: true,
  status: 'unpaid',
  amount: 1000,
  amountPaid: 0,
  ...overrides,
});

const orderDoc = (customerId, overrides = {}) => ({
  orderNo: 'SO-CC-001',
  customerId,
  name: 'Kashi Ayurveda Stores',
  email: 'stores@example.test',
  phone: '9000000000',
  shippingAddress: 'Varanasi',
  items: [{ productId: new mongoose.Types.ObjectId(), name: 'Churna', qty: 1, price: 1000 }],
  totalAmount: 1000,
  status: 'processing',
  approvalStatus: 'none',
  approvalRequired: false,
  ...overrides,
});

async function releaseFor(order, overrides = {}) {
  return Decision.create({
    type: 'credit_release',
    subjectModel: 'Order',
    subjectId: order._id,
    subjectLabel: order.orderNo,
    amount: order.totalAmount,
    status: 'approved',
    decidedAt: new Date(),
    evidence: { coversAll: true, reasons: [] },
    ...overrides,
  });
}

describe('credit control', () => {
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    app = express();
    app.use(express.json());
    app.use('/api/challans', challanRoutes);
  }, 60000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await Promise.all([Customer, Invoice, Order, Warehouse, Challan, Decision, SystemSettings]
      .map(model => model.deleteMany({})));
    delete process.env.CREDIT_CONTROL_MODE;
  });

  describe('evaluate', () => {
    test('a party under its limit has nothing to answer for', async () => {
      const customer = await Customer.create(customerDoc({ creditLimit: 10000 }));
      await Invoice.create(invoiceDoc('INV-1', { customerId: customer._id, amount: 2000 }));

      const result = await creditControl.evaluate({ customer, amount: 3000 });

      expect(result.blocked).toBe(false);
      expect(result.reasons).toEqual([]);
      expect(result.credit).toMatchObject({ limit: 10000, outstanding: 2000, projected: 5000, exceeded: false });
    });

    test('a limit of zero means unlimited, not zero credit', async () => {
      const customer = await Customer.create(customerDoc({ creditLimit: 0 }));
      await Invoice.create(invoiceDoc('INV-2', { customerId: customer._id, amount: 50000 }));

      const result = await creditControl.evaluate({ customer, amount: 90000 });

      expect(result.credit.exceeded).toBe(false);
      expect(result.reasons).toEqual([]);
    });

    test('the projected balance, not just the outstanding one, decides the limit', async () => {
      const customer = await Customer.create(customerDoc({ creditLimit: 5000 }));
      await Invoice.create(invoiceDoc('INV-3', { customerId: customer._id, amount: 4500 }));

      const result = await creditControl.evaluate({ customer, amount: 1000 });

      expect(result.credit).toMatchObject({ outstanding: 4500, projected: 5500, exceeded: true });
      expect(result.reasons.map(r => r.code)).toEqual([creditControl.REASONS.CREDIT_LIMIT_EXCEEDED]);
      expect(result.reasons[0].message).toContain('Kashi Ayurveda Stores');
    });

    test('a paid invoice stops counting', async () => {
      const customer = await Customer.create(customerDoc({ creditLimit: 5000 }));
      await Invoice.create(invoiceDoc('INV-4', { customerId: customer._id, amount: 4500, amountPaid: 4500 }));

      const result = await creditControl.evaluate({ customer, amount: 1000 });

      expect(result.credit.outstanding).toBe(0);
      expect(result.blocked).toBe(false);
    });

    test('an expired drug licence is a reason on its own', async () => {
      const customer = await Customer.create(customerDoc({
        creditLimit: 100000,
        drugLicenseNo: 'UP-VNS-20B-0001',
        drugLicenseExpiry: new Date(Date.now() - DAY),
      }));

      const result = await creditControl.evaluate({ customer, amount: 100 });

      expect(result.blocked).toBe(true);
      expect(result.reasons.map(r => r.code)).toEqual([creditControl.REASONS.LICENCE_EXPIRED]);
      expect(result.licence).toMatchObject({ expired: true, number: 'UP-VNS-20B-0001' });
    });

    test('a licence expiring tomorrow does not block today', async () => {
      const customer = await Customer.create(customerDoc({
        drugLicenseExpiry: new Date(Date.now() + DAY),
      }));

      const result = await creditControl.evaluate({ customer, amount: 100 });

      expect(result.licence.expired).toBe(false);
      expect(result.blocked).toBe(false);
    });

    test('a party on hold is a reason', async () => {
      const customer = await Customer.create(customerDoc({ creditRiskStatus: 'on_hold' }));

      const result = await creditControl.evaluate({ customer, amount: 100 });

      expect(result.reasons.map(r => r.code)).toEqual([creditControl.REASONS.PARTY_ON_HOLD]);
    });

    test('a blocked lifecycle is a reason', async () => {
      const customer = await Customer.create(customerDoc({ customerLifecycleStatus: 'blocked' }));

      const result = await creditControl.evaluate({ customer, amount: 100 });

      expect(result.hold.onHold).toBe(true);
    });

    test('overdue money blocks only when the policy sets a day allowance', async () => {
      const customer = await Customer.create(customerDoc({ creditLimit: 0 }));
      await Invoice.create(invoiceDoc('INV-5', {
        customerId: customer._id,
        amount: 4000,
        dueDate: new Date(Date.now() - 40 * DAY),
      }));

      const withoutPolicy = await creditControl.evaluate({ customer, amount: 100 });
      expect(withoutPolicy.reasons).toEqual([]);

      await SystemSettings.create({ key: 'company_config', salesPolicy: { blockOverdueDays: 30 } });
      const withPolicy = await creditControl.evaluate({ customer, amount: 100 });

      expect(withPolicy.reasons.map(r => r.code)).toEqual([creditControl.REASONS.OVERDUE_BEYOND_TERMS]);
      expect(withPolicy.balance).toMatchObject({ overdue: 4000, overdueDays: 40 });
    });
  });

  describe('findRelease', () => {
    test('an approved release for this order covers the dispatch', async () => {
      const customer = await Customer.create(customerDoc());
      const order = await Order.create(orderDoc(customer._id));
      const decision = await releaseFor(order);

      const found = await creditControl.findRelease({ orderId: order._id, amount: 1000 });

      expect(String(found._id)).toBe(String(decision._id));
    });

    test('a pending release does not', async () => {
      const customer = await Customer.create(customerDoc());
      const order = await Order.create(orderDoc(customer._id));
      await releaseFor(order, { status: 'pending', decidedAt: null });

      expect(await creditControl.findRelease({ orderId: order._id, amount: 1000 })).toBeNull();
    });

    test('a release for another order does not', async () => {
      const customer = await Customer.create(customerDoc());
      const order = await Order.create(orderDoc(customer._id));
      const other = await Order.create(orderDoc(customer._id, { orderNo: 'SO-CC-002' }));
      await releaseFor(other);

      expect(await creditControl.findRelease({ orderId: order._id, amount: 1000 })).toBeNull();
    });

    test('a release for a smaller amount does not cover a bigger dispatch', async () => {
      const customer = await Customer.create(customerDoc());
      const order = await Order.create(orderDoc(customer._id));
      await releaseFor(order, { amount: 500, evidence: { coversAll: false } });

      expect(await creditControl.findRelease({ orderId: order._id, amount: 1000 })).toBeNull();
      expect(await creditControl.findRelease({ orderId: order._id, amount: 400 })).not.toBeNull();
    });

    test('an expired release does not cover anything', async () => {
      const customer = await Customer.create(customerDoc());
      const order = await Order.create(orderDoc(customer._id));
      await releaseFor(order, { evidence: { coversAll: true, expiresAt: new Date(Date.now() - DAY) } });

      expect(await creditControl.findRelease({ orderId: order._id, amount: 1000 })).toBeNull();
    });
  });

  describe('dispatch gate', () => {
    async function setup({ customer: customerOverrides = {}, order: orderOverrides = {} } = {}) {
      const customer = await Customer.create(customerDoc(customerOverrides));
      const warehouse = await Warehouse.create({ name: 'Main Warehouse', isDefault: true });
      const order = await Order.create(orderDoc(customer._id, orderOverrides));
      return { customer, warehouse, order };
    }

    function dispatch(warehouse, order, overrides = {}) {
      return request(app)
        .post('/api/challans')
        .send({
          challanType: 'sale',
          salesOrderId: String(order._id),
          warehouseId: String(warehouse._id),
          nettTotal: order.totalAmount,
          items: [],
          ...overrides,
        });
    }

    test('with the flag off an over-limit dispatch is written as before', async () => {
      const { warehouse, order } = await setup({ customer: { creditLimit: 500 } });

      const response = await dispatch(warehouse, order);

      expect(response.status).toBe(201);
      expect(response.body.creditAssessment).toBeNull();
    });

    test('warn mode records the assessment without holding the dispatch', async () => {
      process.env.CREDIT_CONTROL_MODE = 'warn';
      const { warehouse, order } = await setup({ customer: { creditLimit: 500 } });

      const response = await dispatch(warehouse, order);

      expect(response.status).toBe(201);
      expect(response.body.creditAssessment.mode).toBe('warn');
      expect(response.body.creditAssessment.reasons.map(r => r.code))
        .toEqual([creditControl.REASONS.CREDIT_LIMIT_EXCEEDED]);
    });

    test('block mode refuses an over-limit dispatch and names the reason', async () => {
      process.env.CREDIT_CONTROL_MODE = 'block';
      const { warehouse, order } = await setup({ customer: { creditLimit: 500 } });

      const response = await dispatch(warehouse, order);

      expect(response.status).toBe(409);
      expect(response.body.code).toBe('CREDIT_BLOCKED');
      expect(response.body.reasons.map(r => r.code)).toEqual([creditControl.REASONS.CREDIT_LIMIT_EXCEEDED]);
      expect(await Challan.countDocuments({})).toBe(0);
    });

    test('block mode refuses a dispatch to a party whose licence has expired', async () => {
      process.env.CREDIT_CONTROL_MODE = 'block';
      const { warehouse, order } = await setup({
        customer: { creditLimit: 100000, drugLicenseExpiry: new Date(Date.now() - DAY) },
      });

      const response = await dispatch(warehouse, order);

      expect(response.status).toBe(409);
      expect(response.body.reasons.map(r => r.code)).toEqual([creditControl.REASONS.LICENCE_EXPIRED]);
    });

    test('block mode refuses an order that is still waiting for approval', async () => {
      process.env.CREDIT_CONTROL_MODE = 'block';
      const { warehouse, order } = await setup({
        order: { status: 'pending', approvalRequired: true, approvalStatus: 'pending_approval' },
      });

      const response = await dispatch(warehouse, order);

      expect(response.status).toBe(409);
      expect(response.body.reasons.map(r => r.code)).toContain(creditControl.REASONS.ORDER_AWAITING_APPROVAL);
    });

    test('an approved release lets the dispatch through and is recorded on it', async () => {
      process.env.CREDIT_CONTROL_MODE = 'block';
      const { warehouse, order } = await setup({ customer: { creditLimit: 500 } });
      const decision = await releaseFor(order);

      const response = await dispatch(warehouse, order);

      expect(response.status).toBe(201);
      expect(String(response.body.creditRelease.decisionId)).toBe(String(decision._id));
      expect(response.body.creditRelease.reasons).toEqual([creditControl.REASONS.CREDIT_LIMIT_EXCEEDED]);
      expect(response.body.creditAssessment.releasedByDecisionId).toBe(String(decision._id));
    });

    test('a pending release still holds the dispatch', async () => {
      process.env.CREDIT_CONTROL_MODE = 'block';
      const { warehouse, order } = await setup({ customer: { creditLimit: 500 } });
      await releaseFor(order, { status: 'pending', decidedAt: null });

      const response = await dispatch(warehouse, order);

      expect(response.status).toBe(409);
      expect(response.body.code).toBe('CREDIT_BLOCKED');
    });

    test('a dispatch within the limit is not held in block mode', async () => {
      process.env.CREDIT_CONTROL_MODE = 'block';
      const { warehouse, order } = await setup({ customer: { creditLimit: 100000 } });

      const response = await dispatch(warehouse, order);

      expect(response.status).toBe(201);
      expect(response.body.creditAssessment.mode).toBe('block');
      expect(response.body.creditAssessment.reasons).toEqual([]);
    });
  });

  describe('the other two dispatch paths', () => {
    const salesFlexRoutes = require('../routes/sales/salesFlex');

    beforeAll(() => {
      app.use('/api/sales-workflow', salesFlexRoutes);
    });

    test('finalizing a draft is refused once the party is blocked', async () => {
      process.env.CREDIT_CONTROL_MODE = 'block';
      const customer = await Customer.create(customerDoc({
        creditLimit: 100000,
        drugLicenseExpiry: new Date(Date.now() - DAY),
      }));
      const order = await Order.create(orderDoc(customer._id));
      const challan = await Challan.create({
        challanNo: 'CH-CC-001',
        challanType: 'sale',
        salesOrderId: order._id,
        customerId: customer._id,
        partyName: customer.name,
        nettTotal: 1000,
        status: 'draft',
      });

      const response = await request(app).patch(`/api/challans/${challan._id}/finalize`).send({});

      expect(response.status).toBe(409);
      expect(response.body.code).toBe('CREDIT_BLOCKED');
      expect(response.body.reasons.map(r => r.code)).toEqual([creditControl.REASONS.LICENCE_EXPIRED]);
      const stored = await Challan.findById(challan._id).lean();
      expect(stored.status).toBe('draft');
    });

    test('preparing a challan from the sales workspace is refused for a blocked party', async () => {
      process.env.CREDIT_CONTROL_MODE = 'block';
      const customer = await Customer.create(customerDoc({ creditLimit: 500 }));
      const warehouse = await Warehouse.create({ name: 'Main Warehouse', isDefault: true });
      const order = await Order.create(orderDoc(customer._id));

      const response = await request(app)
        .post(`/api/sales-workflow/orders/${order._id}/fulfill`)
        .send({ warehouseId: String(warehouse._id), items: [] });

      expect(response.status).toBe(409);
      expect(response.body.code).toBe('CREDIT_BLOCKED');
      expect(response.body.reasons.map(r => r.code)).toEqual([creditControl.REASONS.CREDIT_LIMIT_EXCEEDED]);
      expect(await Challan.countDocuments({})).toBe(0);
    });

    test('a released order can be prepared from the sales workspace', async () => {
      process.env.CREDIT_CONTROL_MODE = 'block';
      const customer = await Customer.create(customerDoc({ creditLimit: 500 }));
      const warehouse = await Warehouse.create({ name: 'Main Warehouse', isDefault: true });
      const order = await Order.create(orderDoc(customer._id));
      await releaseFor(order);

      const response = await request(app)
        .post(`/api/sales-workflow/orders/${order._id}/fulfill`)
        .send({ warehouseId: String(warehouse._id), items: [] });

      // Past the credit gate, so the refusal is the ordinary "nothing to fulfil" one.
      expect(response.body.code).not.toBe('CREDIT_BLOCKED');
    });
  });

  describe('release request', () => {
    const orderRoutes = require('../routes/sales/orders');

    beforeAll(() => {
      app.use('/api/orders', orderRoutes);
    });

    async function setup(customerOverrides = {}) {
      const customer = await Customer.create(customerDoc(customerOverrides));
      const order = await Order.create(orderDoc(customer._id));
      return { customer, order };
    }

    test('an over-limit order raises a pending credit_release decision with the reasons', async () => {
      const { order } = await setup({ creditLimit: 500 });

      const response = await request(app).post(`/api/orders/${order._id}/credit-release`).send({ note: 'Regular party since 2019' });

      expect(response.status).toBe(201);
      expect(response.body.decision).toMatchObject({
        type: 'credit_release',
        subjectModel: 'Order',
        status: 'pending',
        amount: 1000,
      });
      expect(String(response.body.decision.subjectId)).toBe(String(order._id));
      expect(response.body.decision.evidence.reasons.map(r => r.code))
        .toEqual([creditControl.REASONS.CREDIT_LIMIT_EXCEEDED]);
      expect(response.body.decision.evidence.note).toBe('Regular party since 2019');
    });

    test('an order nothing is holding cannot be released', async () => {
      const { order } = await setup({ creditLimit: 100000 });

      const response = await request(app).post(`/api/orders/${order._id}/credit-release`).send({});

      expect(response.status).toBe(409);
      expect(response.body.code).toBe('NOTHING_TO_RELEASE');
      expect(await Decision.countDocuments({ type: 'credit_release' })).toBe(0);
    });

    test('asking twice returns the release that is already there', async () => {
      const { order } = await setup({ creditLimit: 500 });
      const decision = await releaseFor(order);

      const response = await request(app).post(`/api/orders/${order._id}/credit-release`).send({});

      expect(response.status).toBe(200);
      expect(response.body.alreadyReleased).toBe(true);
      expect(String(response.body.decision._id)).toBe(String(decision._id));
      expect(await Decision.countDocuments({ type: 'credit_release' })).toBe(1);
    });

    test('a cancelled order cannot be released', async () => {
      const { order } = await setup({ creditLimit: 500 });
      await Order.updateOne({ _id: order._id }, { $set: { status: 'cancelled' } });

      const response = await request(app).post(`/api/orders/${order._id}/credit-release`).send({});

      expect(response.status).toBe(409);
      expect(response.body.code).toBe('ORDER_NOT_RELEASABLE');
    });
  });
});

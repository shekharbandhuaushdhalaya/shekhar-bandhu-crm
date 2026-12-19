const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/idempotency', () => (req, res, next) => next());

const PurchaseOrder = require('../models/PurchaseOrder');
const Decision = require('../models/Decision');
const DecisionPolicy = require('../models/DecisionPolicy');
const Vendor = require('../models/Vendor');
const VendorQualification = require('../models/VendorQualification');
const purchaseOrdersRouter = require('../routes/procurement/purchaseOrders');
const decisionsRouter = require('../routes/system/decisions');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);

const buyer = { id: new mongoose.Types.ObjectId().toString(), name: 'Buyer', role: 'purchase' };
const head = { id: new mongoose.Types.ObjectId().toString(), name: 'Purchase head', role: 'purchase' };

const appAs = (user) => {
  const instance = express();
  instance.use(express.json());
  instance.use((req, _res, next) => runWithTenant({ firmId, userId: user.id }, () => { req.user = user; next(); }));
  instance.use('/api/purchase-orders', purchaseOrdersRouter);
  instance.use('/api/decisions', decisionsRouter);
  return instance;
};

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
    PurchaseOrder.deleteMany({}),
    Decision.deleteMany({}),
    DecisionPolicy.deleteMany({}),
    Vendor.deleteMany({}),
    VendorQualification.deleteMany({}),
  ]);
});

let vendorId;
const rawMaterialId = new mongoose.Types.ObjectId();

const makeVendor = async () => {
  const vendor = await asFirm(() => Vendor.create({ name: 'Kerala Oils', company: 'Kerala Oils' }));
  vendorId = vendor._id;
  return vendor;
};

const createOrder = async (user = buyer) => {
  await makeVendor();
  await asFirm(() => VendorQualification.create({
    vendorId,
    vendorName: 'Kerala Oils',
    auditorName: 'External auditor',
    rawMaterialIds: [rawMaterialId],
    qualificationStatus: 'approved',
    verifiedByUserId: new mongoose.Types.ObjectId(),
    verifiedAt: new Date(),
    nextAuditDue: new Date(Date.now() + 30 * 24 * 3600 * 1000),
  }));
  const response = await asFirm(() => request(appAs(user))
    .post('/api/purchase-orders')
    .send({
      vendorId: String(vendorId),
      items: [{
        itemType: 'raw_material', rawMaterialId: String(rawMaterialId), name: 'Sesame oil',
        qtyOrdered: 100, unit: 'kg', unitPrice: 250, gstRate: 5,
      }],
      procurementExceptionReason: 'Single approved supplier for this season pressing',
    }));
  return response;
};

describe('creating a purchase order raises a decision', () => {
  test('the decision carries the order, the vendor and the total', async () => {
    const response = await createOrder();
    expect(response.status).toBe(201);
    expect(response.body.status).toBe('draft');
    expect(response.body.decisionId).toBeTruthy();

    const decision = await asFirm(() => Decision.findById(response.body.decisionId));
    expect(decision.type).toBe('purchase_order');
    expect(decision.subjectModel).toBe('PurchaseOrder');
    expect(String(decision.subjectId)).toBe(String(response.body._id));
    expect(decision.amount).toBe(26250);
    expect(String(decision.requestedBy)).toBe(buyer.id);
  });
});

describe('approving a purchase order goes through the engine', () => {
  test('approval records the approver on both records', async () => {
    const created = await createOrder();
    const response = await asFirm(() => request(appAs(head))
      .patch(`/api/purchase-orders/${created.body._id}/approve`).send({}));

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('approved');
    expect(response.body.approvedBy).toBe(head.name);

    const decision = await asFirm(() => Decision.findById(created.body.decisionId));
    expect(decision.status).toBe('approved');
  });

  test('the buyer cannot approve the order they raised', async () => {
    const created = await createOrder();
    const response = await asFirm(() => request(appAs(buyer))
      .patch(`/api/purchase-orders/${created.body._id}/approve`).send({}));

    expect(response.status).toBe(403);
    expect(response.body.code).toBe('DECISION_NOT_YOURS');
    const stored = await asFirm(() => PurchaseOrder.findById(created.body._id));
    expect(stored.status).toBe('draft');
  });

  test('without a policy the purchase role still approves, as it did before', async () => {
    const created = await createOrder();
    const response = await asFirm(() => request(appAs({ ...head, role: 'purchase' }))
      .patch(`/api/purchase-orders/${created.body._id}/approve`).send({}));
    expect(response.status).toBe(200);
  });

  test('a configured band decides who may approve', async () => {
    await asFirm(() => DecisionPolicy.create({
      name: 'Spend needs the owner', subjectType: 'purchase_order', isActive: true,
      bands: [{ minAmount: 0, maxAmount: null, approverRoles: ['owner'], mode: 'any' }],
    }));
    const created = await createOrder();

    const refused = await asFirm(() => request(appAs(head))
      .patch(`/api/purchase-orders/${created.body._id}/approve`).send({}));
    expect(refused.status).toBe(403);

    const allowed = await asFirm(() => request(appAs({ id: new mongoose.Types.ObjectId().toString(), name: 'Owner', role: 'owner' }))
      .patch(`/api/purchase-orders/${created.body._id}/approve`).send({}));
    expect(allowed.status).toBe(200);
    expect(allowed.body.status).toBe('approved');
  });

  test('two simultaneous approvals approve the order once', async () => {
    const created = await createOrder();
    const second = { id: new mongoose.Types.ObjectId().toString(), name: 'Director', role: 'purchase' };

    const responses = await asFirm(() => Promise.all([
      request(appAs(head)).patch(`/api/purchase-orders/${created.body._id}/approve`).send({}),
      request(appAs(second)).patch(`/api/purchase-orders/${created.body._id}/approve`).send({}),
    ]));

    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const stored = await asFirm(() => PurchaseOrder.findById(created.body._id));
    expect(stored.status).toBe('approved');
  });

  test('an unqualified vendor still cannot be approved onto an engine-backed order', async () => {
    const created = await createOrder();
    await asFirm(() => PurchaseOrder.updateOne(
      { _id: created.body._id },
      { $set: { items: [{ itemType: 'raw_material', rawMaterialId: new mongoose.Types.ObjectId(), name: 'Sesame oil', qtyOrdered: 100, unit: 'kg', unitPrice: 250, gstRate: 5, qtyReceived: 0 }] } },
    ));

    const response = await asFirm(() => request(appAs(head))
      .patch(`/api/purchase-orders/${created.body._id}/approve`).send({}));
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('VENDOR_MATERIAL_NOT_QUALIFIED');

    const stored = await asFirm(() => PurchaseOrder.findById(created.body._id));
    expect(stored.status).toBe('draft');
  });
});

describe('deciding in the inbox reaches the purchase order', () => {
  test('an approval settles the order', async () => {
    const created = await createOrder();
    const response = await asFirm(() => request(appAs(head))
      .post(`/api/decisions/${created.body.decisionId}/decide`)
      .send({ outcome: 'approve', comment: 'Rate is the season rate' }));

    expect(response.status).toBe(200);
    const stored = await asFirm(() => PurchaseOrder.findById(created.body._id));
    expect(stored.status).toBe('approved');
  });

  test('a rejection cancels the order, because the workflow has no rejection state', async () => {
    const created = await createOrder();
    await asFirm(() => request(appAs(head))
      .post(`/api/decisions/${created.body.decisionId}/decide`)
      .send({ outcome: 'reject', comment: 'Buy after the audit' }));

    const stored = await asFirm(() => PurchaseOrder.findById(created.body._id));
    expect(stored.status).toBe('cancelled');
    const decision = await asFirm(() => Decision.findById(created.body.decisionId));
    expect(decision.steps[0].comment).toBe('Buy after the audit');
  });
});

describe('the approval queue lists a migrated purchase order once', () => {
  test('the order row is suppressed in favour of its decision', async () => {
    await createOrder();
    const { buildApprovalQueue } = require('../services/approvalQueueService');
    const queue = await asFirm(() => buildApprovalQueue({ canSee: () => true, userId: head.id, role: head.role, limit: 50 }));
    const flat = JSON.stringify(queue.items);
    expect((flat.match(/"sourceType":"purchase_order"/g) || []).length).toBe(0);
    expect((flat.match(/"sourceType":"decision"/g) || []).length).toBe(1);
  });
});

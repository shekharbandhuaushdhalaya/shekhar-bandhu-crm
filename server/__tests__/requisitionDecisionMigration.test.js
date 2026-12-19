const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/idempotency', () => (req, res, next) => next());

const PurchaseRequisition = require('../models/PurchaseRequisition');
const Decision = require('../models/Decision');
const DecisionPolicy = require('../models/DecisionPolicy');
const requisitionsRouter = require('../routes/procurement/purchaseRequisitions');
const decisionsRouter = require('../routes/system/decisions');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);

const requester = { id: new mongoose.Types.ObjectId().toString(), name: 'Stores clerk', role: 'warehouse' };
const approver = { id: new mongoose.Types.ObjectId().toString(), name: 'Purchase head', role: 'admin' };

const asUser = (user) => (req, _res, next) => runWithTenant({ firmId, userId: user.id }, () => { req.user = user; next(); });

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
    PurchaseRequisition.deleteMany({}),
    Decision.deleteMany({}),
    DecisionPolicy.deleteMany({}),
  ]);
});

const draft = async (overrides = {}) => asFirm(() => PurchaseRequisition.create({
  requisitionNo: `PR-${new mongoose.Types.ObjectId().toString().slice(-6)}`,
  requestedByUserId: requester.id,
  requestedByName: requester.name,
  createdByUserId: requester.id,
  department: 'Stores',
  justification: 'Reorder base oil for the next batch',
  items: [{ itemType: 'raw_material', name: 'Sesame oil', qtyRequested: 100, unit: 'kg', estimatedUnitPrice: 250 }],
  status: 'draft',
  ...overrides,
}));

const appAs = (user) => {
  const instance = express();
  instance.use(express.json());
  instance.use(asUser(user));
  instance.use('/api/purchase-requisitions', requisitionsRouter);
  instance.use('/api/decisions', decisionsRouter);
  return instance;
};

describe('submitting a requisition raises a decision', () => {
  test('the decision carries the subject, the estimate and the requester', async () => {
    const record = await draft();
    const response = await asFirm(() => request(appAs(requester)).patch(`/api/purchase-requisitions/${record._id}/submit`).send({}));
    expect(response.status).toBe(200);

    const stored = await asFirm(() => PurchaseRequisition.findById(record._id));
    expect(stored.status).toBe('pending_approval');
    expect(stored.decisionId).toBeTruthy();

    const decision = await asFirm(() => Decision.findById(stored.decisionId));
    expect(decision.type).toBe('purchase_requisition');
    expect(decision.subjectModel).toBe('PurchaseRequisition');
    expect(String(decision.subjectId)).toBe(String(record._id));
    expect(decision.amount).toBe(25000);
    expect(String(decision.requestedBy)).toBe(requester.id);
    expect(decision.status).toBe('pending');
  });

  test('submitting twice does not raise a second decision', async () => {
    const record = await draft();
    await asFirm(() => request(appAs(requester)).patch(`/api/purchase-requisitions/${record._id}/submit`).send({}));
    const first = await asFirm(() => PurchaseRequisition.findById(record._id));

    await asFirm(() => request(appAs(requester)).patch(`/api/purchase-requisitions/${record._id}/submit`).send({}));
    const second = await asFirm(() => PurchaseRequisition.findById(record._id));
    expect(String(second.decisionId)).toBe(String(first.decisionId));
    expect(await asFirm(() => Decision.countDocuments({ subjectModel: 'PurchaseRequisition' }))).toBe(1);
  });
});

describe('approving a requisition goes through the engine', () => {
  test('the decision and the requisition both end approved, with the approver recorded', async () => {
    const record = await draft();
    await asFirm(() => request(appAs(requester)).patch(`/api/purchase-requisitions/${record._id}/submit`).send({}));

    const response = await asFirm(() => request(appAs(approver)).patch(`/api/purchase-requisitions/${record._id}/approve`).send({}));
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('approved');
    expect(response.body.approvedByName).toBe(approver.name);

    const decision = await asFirm(() => Decision.findById(response.body.decisionId));
    expect(decision.status).toBe('approved');
    expect(decision.steps[0].status).toBe('approved');
  });

  test('the requester still cannot approve their own requisition', async () => {
    const record = await draft();
    await asFirm(() => request(appAs(requester)).patch(`/api/purchase-requisitions/${record._id}/submit`).send({}));

    const response = await asFirm(() => request(appAs(requester)).patch(`/api/purchase-requisitions/${record._id}/approve`).send({}));
    expect(response.status).toBe(403);
    expect(response.body.code).toBe('DECISION_NOT_YOURS');

    const stored = await asFirm(() => PurchaseRequisition.findById(record._id));
    expect(stored.status).toBe('pending_approval');
  });

  test('two simultaneous approvals approve it once', async () => {
    const record = await draft();
    await asFirm(() => request(appAs(requester)).patch(`/api/purchase-requisitions/${record._id}/submit`).send({}));

    const second = { id: new mongoose.Types.ObjectId().toString(), name: 'Owner', role: 'admin' };
    const responses = await asFirm(() => Promise.all([
      request(appAs(approver)).patch(`/api/purchase-requisitions/${record._id}/approve`).send({}),
      request(appAs(second)).patch(`/api/purchase-requisitions/${record._id}/approve`).send({}),
    ]));

    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const stored = await asFirm(() => PurchaseRequisition.findById(record._id));
    expect(stored.status).toBe('approved');
    const decision = await asFirm(() => Decision.findById(stored.decisionId));
    expect(decision.steps[0].status).toBe('approved');
  });
});

describe('rejecting a requisition records the reason on both records', () => {
  test('the decision carries the comment and the requisition carries the reason', async () => {
    const record = await draft();
    await asFirm(() => request(appAs(requester)).patch(`/api/purchase-requisitions/${record._id}/submit`).send({}));

    const response = await asFirm(() => request(appAs(approver))
      .patch(`/api/purchase-requisitions/${record._id}/reject`)
      .send({ reason: 'Stock cover is already two months' }));
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('rejected');
    expect(response.body.rejectionReason).toBe('Stock cover is already two months');

    const decision = await asFirm(() => Decision.findById(response.body.decisionId));
    expect(decision.status).toBe('rejected');
    expect(decision.steps[0].comment).toBe('Stock cover is already two months');
  });
});

describe('the approval queue lists a migrated requisition once', () => {
  test('the requisition row is suppressed in favour of its decision', async () => {
    const record = await draft();
    await asFirm(() => request(appAs(requester)).patch(`/api/purchase-requisitions/${record._id}/submit`).send({}));

    const { buildApprovalQueue } = require('../services/approvalQueueService');
    const queue = await asFirm(() => buildApprovalQueue({
      canSee: () => true,
      userId: approver.id,
      role: approver.role,
      limit: 50,
    }));
    const flat = JSON.stringify(queue.items);
    const requisitionRows = (flat.match(/"sourceType":"purchase_requisition"/g) || []).length;
    const decisionRows = (flat.match(/"sourceType":"decision"/g) || []).length;
    expect(requisitionRows).toBe(0);
    expect(decisionRows).toBe(1);
  });
});

describe('a policy band decides who may approve', () => {
  test('a band naming only the owner refuses the purchase head', async () => {
    await asFirm(() => DecisionPolicy.create({
      name: 'Purchases above 10k', subjectType: 'purchase_requisition', isActive: true,
      bands: [{ minAmount: 0, maxAmount: null, approverRoles: ['owner'], mode: 'any' }],
    }));
    const record = await draft();
    await asFirm(() => request(appAs(requester)).patch(`/api/purchase-requisitions/${record._id}/submit`).send({}));

    const refused = await asFirm(() => request(appAs({ ...approver, role: 'purchase' }))
      .patch(`/api/purchase-requisitions/${record._id}/approve`).send({}));
    expect(refused.status).toBe(403);

    const allowed = await asFirm(() => request(appAs({ ...approver, role: 'owner' }))
      .patch(`/api/purchase-requisitions/${record._id}/approve`).send({}));
    expect(allowed.status).toBe(200);
    expect(allowed.body.status).toBe('approved');
  });
});

describe('an approval made in the inbox reaches the requisition', () => {
  test('deciding through /api/decisions approves the requisition too', async () => {
    const record = await draft();
    await asFirm(() => request(appAs(requester)).patch(`/api/purchase-requisitions/${record._id}/submit`).send({}));
    const submitted = await asFirm(() => PurchaseRequisition.findById(record._id));

    const response = await asFirm(() => request(appAs(approver))
      .post(`/api/decisions/${submitted.decisionId}/decide`)
      .send({ outcome: 'approve', comment: 'Cover is under two months' }));
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('approved');

    const stored = await asFirm(() => PurchaseRequisition.findById(record._id));
    expect(stored.status).toBe('approved');
    expect(stored.approvedByName).toBe(approver.name);
  });

  test('rejecting in the inbox records the reason on the requisition', async () => {
    const record = await draft();
    await asFirm(() => request(appAs(requester)).patch(`/api/purchase-requisitions/${record._id}/submit`).send({}));
    const submitted = await asFirm(() => PurchaseRequisition.findById(record._id));

    await asFirm(() => request(appAs(approver))
      .post(`/api/decisions/${submitted.decisionId}/decide`)
      .send({ outcome: 'reject', comment: 'Buy after the audit' }));

    const stored = await asFirm(() => PurchaseRequisition.findById(record._id));
    expect(stored.status).toBe('rejected');
    expect(stored.rejectionReason).toBe('Buy after the audit');
  });

  test('sending a request back leaves the requisition waiting', async () => {
    const record = await draft();
    await asFirm(() => request(appAs(requester)).patch(`/api/purchase-requisitions/${record._id}/submit`).send({}));
    const submitted = await asFirm(() => PurchaseRequisition.findById(record._id));

    await asFirm(() => request(appAs(approver))
      .post(`/api/decisions/${submitted.decisionId}/decide`)
      .send({ outcome: 'return', comment: 'Attach the quotation' }));

    const stored = await asFirm(() => PurchaseRequisition.findById(record._id));
    expect(stored.status).toBe('pending_approval');
  });
});

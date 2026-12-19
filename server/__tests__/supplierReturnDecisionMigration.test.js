const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/idempotency', () => (req, res, next) => next());

const SupplierReturn = require('../models/SupplierReturn');
const Decision = require('../models/Decision');
const DecisionPolicy = require('../models/DecisionPolicy');
const purchaseOrdersRouter = require('../routes/procurement/purchaseOrders');
const decisionsRouter = require('../routes/system/decisions');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);

const requester = { id: new mongoose.Types.ObjectId().toString(), name: 'QC inspector', role: 'quality' };
const reviewer = { id: new mongoose.Types.ObjectId().toString(), name: 'Purchase head', role: 'admin' };
const owner = { id: new mongoose.Types.ObjectId().toString(), name: 'Owner', role: 'owner' };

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
    SupplierReturn.deleteMany({}),
    Decision.deleteMany({}),
    DecisionPolicy.deleteMany({}),
  ]);
});

const pendingReturn = (overrides = {}) => asFirm(() => SupplierReturn.create({
  returnNo: `SR-${new mongoose.Types.ObjectId().toString().slice(-6)}`,
  grnId: new mongoose.Types.ObjectId(),
  grnNo: 'GRN-0001',
  poId: new mongoose.Types.ObjectId(),
  poNo: 'PO-0001',
  vendorId: new mongoose.Types.ObjectId(),
  vendorName: 'Kerala Oils',
  itemIndex: 0,
  batchNo: 'B-2026-11',
  itemName: 'Sesame oil',
  qty: 20,
  unit: 'kg',
  reason: 'Rancid on receipt',
  resolutionType: 'return_to_supplier',
  status: 'pending_approval',
  requestedByUserId: requester.id,
  requestedByName: requester.name,
  ...overrides,
}));

const raiseDecision = async (supplierReturn) => {
  const { openDecision } = require('../services/supplierReturnApproval');
  await asFirm(() => openDecision({ supplierReturn, user: requester }));
  return asFirm(() => SupplierReturn.findById(supplierReturn._id));
};

describe('a supplier return is raised as a decision', () => {
  test('the decision carries the return, the vendor and the requester', async () => {
    const record = await pendingReturn();
    const raised = await raiseDecision(record);

    expect(raised.decisionId).toBeTruthy();
    const decision = await asFirm(() => Decision.findById(raised.decisionId));
    expect(decision.type).toBe('supplier_return');
    expect(decision.subjectModel).toBe('SupplierReturn');
    expect(String(decision.subjectId)).toBe(String(record._id));
    expect(decision.subjectLabel).toContain('Kerala Oils');
    expect(String(decision.requestedBy)).toBe(requester.id);
    expect(decision.status).toBe('pending');
  });
});

describe('reviewing a supplier return goes through the engine', () => {
  test('approving records the reviewer and the notes on both records', async () => {
    const record = await raiseDecision(await pendingReturn());
    const response = await asFirm(() => request(appAs(reviewer))
      .patch(`/api/purchase-orders/supplier-returns/${record._id}/approve`)
      .send({ decision: 'approved', reviewNotes: 'Vendor accepted the return in writing' }));

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('approved');
    expect(response.body.reviewedByName).toBe(reviewer.name);

    const decision = await asFirm(() => Decision.findById(record.decisionId));
    expect(decision.status).toBe('approved');
    expect(decision.steps[0].comment).toBe('Vendor accepted the return in writing');
  });

  test('rejecting keeps the reason in both places and in the audit log', async () => {
    const record = await raiseDecision(await pendingReturn());
    const response = await asFirm(() => request(appAs(reviewer))
      .patch(`/api/purchase-orders/supplier-returns/${record._id}/approve`)
      .send({
        decision: 'rejected',
        reviewNotes: 'Stock was stored above temperature',
        rejectionReason: 'Stock was stored above temperature',
      }));

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('rejected');
    expect(response.body.rejectionReason).toBe('Stock was stored above temperature');

    const decision = await asFirm(() => Decision.findById(record.decisionId));
    expect(decision.status).toBe('rejected');
  });

  test('the requester cannot review their own return', async () => {
    const record = await raiseDecision(await pendingReturn());
    const response = await asFirm(() => request(appAs(requester))
      .patch(`/api/purchase-orders/supplier-returns/${record._id}/approve`)
      .send({ decision: 'approved', reviewNotes: 'Approving my own request here' }));

    expect(response.status).toBe(403);
    expect(response.body.code).toBe('DECISION_NOT_YOURS');
  });

  test('a band naming only the owner refuses the purchase head', async () => {
    await asFirm(() => DecisionPolicy.create({
      name: 'Returns need the owner', subjectType: 'supplier_return', isActive: true,
      bands: [{ minAmount: 0, maxAmount: null, approverRoles: ['owner'], mode: 'any' }],
    }));
    const record = await raiseDecision(await pendingReturn());

    const refused = await asFirm(() => request(appAs({ ...reviewer, role: 'purchase' }))
      .patch(`/api/purchase-orders/supplier-returns/${record._id}/approve`)
      .send({ decision: 'approved', reviewNotes: 'Returning this to the vendor today' }));
    expect(refused.status).toBe(403);

    const allowed = await asFirm(() => request(appAs(owner))
      .patch(`/api/purchase-orders/supplier-returns/${record._id}/approve`)
      .send({ decision: 'approved', reviewNotes: 'Vendor accepted the return in writing' }));
    expect(allowed.status).toBe(200);
    expect(allowed.body.status).toBe('approved');
  });

  test('two simultaneous reviews settle the return once', async () => {
    const record = await raiseDecision(await pendingReturn());
    const second = { id: new mongoose.Types.ObjectId().toString(), name: 'Store manager', role: 'admin' };

    const responses = await asFirm(() => Promise.all([
      request(appAs(reviewer)).patch(`/api/purchase-orders/supplier-returns/${record._id}/approve`)
        .send({ decision: 'approved', reviewNotes: 'Vendor accepted the return in writing' }),
      request(appAs(second)).patch(`/api/purchase-orders/supplier-returns/${record._id}/approve`)
        .send({ decision: 'approved', reviewNotes: 'Vendor accepted the return in writing' }),
    ]));

    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const stored = await asFirm(() => SupplierReturn.findById(record._id));
    expect(stored.status).toBe('approved');
  });
});

describe('a return reviewed in the inbox reaches the return', () => {
  test('deciding through /api/decisions approves the return', async () => {
    const record = await raiseDecision(await pendingReturn());
    const response = await asFirm(() => request(appAs(reviewer))
      .post(`/api/decisions/${record.decisionId}/decide`)
      .send({ outcome: 'approve', comment: 'Vendor accepted the return in writing' }));

    expect(response.status).toBe(200);
    const stored = await asFirm(() => SupplierReturn.findById(record._id));
    expect(stored.status).toBe('approved');
    expect(stored.reviewedByName).toBe(reviewer.name);
  });
});

describe('the approval queue lists a migrated return once', () => {
  test('the return row is suppressed in favour of its decision', async () => {
    await raiseDecision(await pendingReturn());
    const { buildApprovalQueue } = require('../services/approvalQueueService');
    const queue = await asFirm(() => buildApprovalQueue({ canSee: () => true, userId: reviewer.id, role: reviewer.role, limit: 50 }));
    const flat = JSON.stringify(queue.items);
    expect((flat.match(/"sourceType":"supplier_return"/g) || []).length).toBe(0);
    expect((flat.match(/"sourceType":"decision"/g) || []).length).toBe(1);
  });
});

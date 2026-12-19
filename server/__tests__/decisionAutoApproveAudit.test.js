const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, _res, next) => next() }));

const Decision = require('../models/Decision');
const DecisionLog = require('../models/DecisionLog');
const DecisionPolicy = require('../models/DecisionPolicy');
const decisionService = require('../services/decisionService');
const decisionsRouter = require('../routes/system/decisions');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);
const subjectId = new mongoose.Types.ObjectId();

const app = express();
app.use(express.json());
app.use((req, _res, next) => runWithTenant({ firmId }, () => {
  req.user = { id: new mongoose.Types.ObjectId().toString(), role: 'accountant' };
  next();
}));
app.use('/api/decisions', decisionsRouter);

const policy = (overrides = {}) => DecisionPolicy.create({
  name: 'Small spends', subjectType: 'purchase_requisition', isActive: true,
  bands: [
    { minAmount: 0, maxAmount: 25000, approverRoles: ['accountant'], mode: 'any' },
    { minAmount: 25000, maxAmount: null, approverRoles: ['owner'], mode: 'any' },
  ],
  autoApprove: { enabled: true, maxAmount: 5000 },
  ...overrides,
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
  await Promise.all([Decision.deleteMany({}), DecisionLog.deleteMany({}), DecisionPolicy.deleteMany({})]);
});

describe('an auto-approved decision is signed over itself', () => {
  test('two identical requests get different signatures', async () => {
    const p = await asFirm(() => policy());
    const first = await asFirm(() => decisionService.createRequest({
      type: 'purchase_requisition', subjectModel: 'PurchaseRequisition', subjectId, amount: 1000, policy: p,
    }));
    const second = await asFirm(() => decisionService.createRequest({
      type: 'purchase_requisition', subjectModel: 'PurchaseRequisition', subjectId, amount: 1000, policy: p,
    }));

    expect(first.status).toBe('auto_approved');
    expect(first.signature.hash).toHaveLength(32);
    expect(first.signature.hash).not.toBe(second.signature.hash);
  });

  test('the signature is stable on the stored decision', async () => {
    const p = await asFirm(() => policy());
    const created = await asFirm(() => decisionService.createRequest({
      type: 'purchase_requisition', subjectModel: 'PurchaseRequisition', subjectId, amount: 900, policy: p,
    }));
    const stored = await asFirm(() => Decision.findById(created._id).lean());
    expect(stored.signature.hash).toBe(created.signature.hash);
    expect(stored.signature.meaning).toMatch(/auto-approved/);
  });
});

describe('the log says a machine decided, and why', () => {
  test('the auto-approved entry names the policy, the ceiling and who was skipped', async () => {
    const p = await asFirm(() => policy());
    const decision = await asFirm(() => decisionService.createRequest({
      type: 'purchase_requisition', subjectModel: 'PurchaseRequisition', subjectId, amount: 4000, policy: p,
    }));

    const entry = await asFirm(() => DecisionLog.findOne({ decisionId: decision._id, action: 'auto_approved' }).lean());
    expect(entry).toBeTruthy();
    expect(entry.snapshot.auto).toBe(true);
    expect(entry.snapshot.policyName).toBe('Small spends');
    expect(entry.snapshot.ceiling).toBe(5000);
    expect(entry.snapshot.approversSkipped).toEqual(['accountant']);
    expect(entry.note).toMatch(/No approver saw this request/);
  });

  test('a queued request is logged as created with no auto note', async () => {
    const p = await asFirm(() => policy());
    const decision = await asFirm(() => decisionService.createRequest({
      type: 'purchase_requisition', subjectModel: 'PurchaseRequisition', subjectId, amount: 40000, policy: p,
    }));
    const entry = await asFirm(() => DecisionLog.findOne({ decisionId: decision._id }).lean());
    expect(entry.action).toBe('created');
    expect(entry.note).toBe('');
    expect(entry.snapshot.auto).toBeUndefined();
  });
});

describe('an auto-approved decision is visible to the people who work the queue', () => {
  test('a non-admin can list what the machine approved', async () => {
    const p = await asFirm(() => policy());
    await asFirm(() => decisionService.createRequest({
      type: 'purchase_requisition', subjectModel: 'PurchaseRequisition', subjectId, amount: 1000, policy: p,
    }));

    const listed = await asFirm(() => decisionService.listForUser({
      user: { id: new mongoose.Types.ObjectId().toString(), role: 'storekeeper' },
      status: 'auto_approved',
    }));
    expect(listed).toHaveLength(1);
  });

  test('the pending inbox is still only what this person may act on', async () => {
    const p = await asFirm(() => policy());
    await asFirm(() => decisionService.createRequest({
      type: 'purchase_requisition', subjectModel: 'PurchaseRequisition', subjectId, amount: 40000, policy: p,
    }));

    // ₹40,000 sits in the owner band, so the accountant's inbox is empty and the owner's is not.
    const mine = await asFirm(() => decisionService.listForUser({
      user: { id: new mongoose.Types.ObjectId().toString(), role: 'owner' },
      status: 'pending',
    }));
    const notMine = await asFirm(() => decisionService.listForUser({
      user: { id: new mongoose.Types.ObjectId().toString(), role: 'storekeeper' },
      status: 'pending',
    }));
    expect(mine).toHaveLength(1);
    expect(notMine).toHaveLength(0);
  });
});

describe('the summary is the counterweight to the ceiling', () => {
  test('it counts and totals what crossed the ceiling', async () => {
    const p = await asFirm(() => policy());
    await asFirm(() => decisionService.createRequest({
      type: 'purchase_requisition', subjectModel: 'PurchaseRequisition', subjectId, amount: 1000, policy: p,
    }));
    await asFirm(() => decisionService.createRequest({
      type: 'purchase_requisition', subjectModel: 'PurchaseRequisition', subjectId, amount: 2500, policy: p,
    }));
    await asFirm(() => decisionService.createRequest({
      type: 'purchase_requisition', subjectModel: 'PurchaseRequisition', subjectId, amount: 9000, policy: p,
    }));

    const summary = await asFirm(() => decisionService.autoApprovedSummary({ days: 30 }));
    expect(summary.count).toBe(2);
    expect(summary.amount).toBe(3500);
    expect(summary.byType[0]).toMatchObject({ type: 'purchase_requisition', count: 2, amount: 3500 });
    expect(summary.byPolicy[0].count).toBe(2);
    expect(summary.recent).toHaveLength(2);
  });

  test('nothing outside the window is counted', async () => {
    const p = await asFirm(() => policy());
    const decision = await asFirm(() => decisionService.createRequest({
      type: 'purchase_requisition', subjectModel: 'PurchaseRequisition', subjectId, amount: 1000, policy: p,
    }));
    // Straight to the driver: Mongoose timestamps would keep rewriting createdAt on save.
    await asFirm(() => Decision.collection.updateOne({ _id: decision._id }, { $set: { createdAt: new Date('2020-01-01') } }));

    const summary = await asFirm(() => decisionService.autoApprovedSummary({ days: 30 }));
    expect(summary.count).toBe(0);
    expect(summary.amount).toBe(0);
  });

  test('the route answers and refuses a silly window', async () => {
    const p = await asFirm(() => policy());
    await asFirm(() => decisionService.createRequest({
      type: 'purchase_requisition', subjectModel: 'PurchaseRequisition', subjectId, amount: 1000, policy: p,
    }));

    const ok = await asFirm(() => request(app).get('/api/decisions/auto-approved/summary?days=7'));
    expect(ok.status).toBe(200);
    expect(ok.body.count).toBe(1);

    const bad = await asFirm(() => request(app).get('/api/decisions/auto-approved/summary?days=999'));
    expect(bad.status).toBe(400);
  });
});

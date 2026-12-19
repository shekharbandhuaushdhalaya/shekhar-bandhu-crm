const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Decision = require('../models/Decision');
const DecisionPolicy = require('../models/DecisionPolicy');
const DecisionLog = require('../models/DecisionLog');
const decisionService = require('../services/decisionService');
const { runWithTenant } = require('../utils/tenantContext');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
const decisionsRouter = require('../routes/system/decisions');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const approver = { id: new mongoose.Types.ObjectId().toString(), role: 'admin' };
const asFirm = (fn) => runWithTenant({ firmId }, fn);

const policyFor = (overrides = {}) => asFirm(() => DecisionPolicy.create({
  name: 'Credit release',
  subjectType: 'credit_release',
  isActive: true,
  bands: [{ minAmount: 0, maxAmount: null, approverRoles: ['admin'], mode: 'any' }],
  fourEyes: true,
  ...overrides,
}));

const raise = async (policy, amount = 5000) => asFirm(() => decisionService.createRequest({
  type: 'credit_release',
  subjectModel: 'Order',
  subjectId: new mongoose.Types.ObjectId(),
  subjectLabel: 'ORD-1',
  amount,
  policy,
  requestedBy: new mongoose.Types.ObjectId().toString(),
}));

let app;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  app = express();
  app.use(express.json());
  // Admin bypasses every band by design, so the 403 case needs a non-admin actor.
  app.use((req, _res, next) => { req.user = { ...approver, role: req.headers['x-actor-role'] || approver.role }; next(); });
  app.use('/api/decisions', decisionsRouter);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([Decision.deleteMany({}), DecisionPolicy.deleteMany({}), DecisionLog.deleteMany({})]);
});

describe('a request raised without a policy', () => {
  test('lets the route permission decide, but still refuses the person who raised it', async () => {
    const decision = await raise(null);
    const finance = { id: new mongoose.Types.ObjectId().toString(), role: 'finance' };

    const approved = await asFirm(() => decisionService.decide({ decisionId: decision._id, actor: finance, outcome: 'approve' }));
    expect(approved.status).toBe('approved');
    expect(approved.steps[0].role || '').toBe('');

    const second = await raise(null);
    await expect(asFirm(() => decisionService.decide({
      decisionId: second._id,
      actor: { id: String(second.requestedBy), role: 'finance' },
      outcome: 'approve',
    }))).rejects.toMatchObject({ status: 403 });
  });
});

describe('deciding a request once, even when two people press at the same time', () => {
  test('two simultaneous approvals produce one winner and one conflict', async () => {
    const policy = await policyFor();
    const decision = await raise(policy);

    const results = await asFirm(() => Promise.allSettled([
      decisionService.decide({ decisionId: decision._id, actor: approver, outcome: 'approve' }),
      decisionService.decide({ decisionId: decision._id, actor: { id: new mongoose.Types.ObjectId().toString(), role: 'admin' }, outcome: 'approve' }),
    ]));

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason.status).toBe(409);
    expect(rejected[0].reason.code).toBe('DECISION_NOT_PENDING');

    const stored = await asFirm(() => Decision.findById(decision._id));
    expect(stored.status).toBe('approved');
    expect(stored.steps[0].status).toBe('approved');
  });

  test('a second decision on an already-approved request is refused, not silently applied', async () => {
    const policy = await policyFor();
    const decision = await raise(policy);

    await asFirm(() => decisionService.decide({ decisionId: decision._id, actor: approver, outcome: 'approve' }));
    await expect(asFirm(() => decisionService.decide({ decisionId: decision._id, actor: approver, outcome: 'reject' })))
      .rejects.toMatchObject({ status: 409 });
  });

  test('one signature is recorded per decision, however many were attempted', async () => {
    const policy = await policyFor();
    const decision = await raise(policy);
    await asFirm(() => Promise.allSettled([
      decisionService.decide({ decisionId: decision._id, actor: approver, outcome: 'approve' }),
      decisionService.decide({ decisionId: decision._id, actor: { id: new mongoose.Types.ObjectId().toString(), role: 'admin' }, outcome: 'approve' }),
      decisionService.decide({ decisionId: decision._id, actor: { id: new mongoose.Types.ObjectId().toString(), role: 'admin' }, outcome: 'approve' }),
    ]));

    const approvals = await asFirm(() => DecisionLog.countDocuments({ decisionId: decision._id, action: 'step_approved' }));
    expect(approvals).toBe(1);
  });
});

describe('the four-eyes rule still holds after the write became conditional', () => {
  test('the person who raised the request cannot approve it', async () => {
    const policy = await policyFor();
    const requester = new mongoose.Types.ObjectId().toString();
    const decision = await asFirm(() => decisionService.createRequest({
      type: 'credit_release', subjectModel: 'Order', subjectId: new mongoose.Types.ObjectId(),
      amount: 5000, policy, requestedBy: requester,
    }));

    await expect(asFirm(() => decisionService.decide({ decisionId: decision._id, actor: { id: requester, role: 'admin' }, outcome: 'approve' })))
      .rejects.toMatchObject({ status: 403, code: 'DECISION_NOT_YOURS' });
  });
});

describe('a request whose policy cannot be resolved still refuses self-approval', () => {
  test('no policy means the four-eyes rule is on, not off', async () => {
    const requester = new mongoose.Types.ObjectId().toString();
    const decision = await asFirm(() => decisionService.createRequest({
      type: 'credit_release', subjectModel: 'Order', subjectId: new mongoose.Types.ObjectId(),
      amount: 5000, policy: null, requestedBy: requester,
    }));

    await expect(asFirm(() => decisionService.decide({ decisionId: decision._id, actor: { id: requester, role: 'admin' }, outcome: 'approve' })))
      .rejects.toMatchObject({ status: 403, code: 'DECISION_NOT_YOURS' });
  });
});

describe('a two-step policy still needs both steps', () => {
  test('the first approval moves to the second step and the request stays pending', async () => {
    const policy = await policyFor({ bands: [{ minAmount: 0, maxAmount: null, approverRoles: ['admin', 'owner'], mode: 'all' }] });
    const decision = await raise(policy, 250000);

    const afterFirst = await asFirm(() => decisionService.decide({ decisionId: decision._id, actor: approver, outcome: 'approve' }));
    expect(afterFirst.status).toBe('pending');
    expect(afterFirst.currentStep).toBe(1);
    expect(afterFirst.steps[0].status).toBe('approved');
    expect(afterFirst.steps[1].status).toBe('pending');

    const afterSecond = await asFirm(() => decisionService.decide({
      decisionId: decision._id,
      actor: { id: new mongoose.Types.ObjectId().toString(), role: 'owner' },
      outcome: 'approve',
    }));
    expect(afterSecond.status).toBe('approved');
    expect(afterSecond.steps.map((step) => step.status)).toEqual(['approved', 'approved']);
  });
});

describe('the inbox API tells the approver what happened', () => {
  test('a decision already taken answers 409 with its own code, not a 500', async () => {
    const policy = await policyFor();
    const decision = await raise(policy);

    const first = await asFirm(() => request(app).post(`/api/decisions/${decision._id}/decide`).send({ outcome: 'approve' }));
    expect(first.status).toBe(200);

    const second = await asFirm(() => request(app).post(`/api/decisions/${decision._id}/decide`).send({ outcome: 'approve' }));
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('DECISION_NOT_PENDING');
  });

  test('a missing decision answers 404, and someone else\'s step answers 403', async () => {
    const missing = await asFirm(() => request(app).post(`/api/decisions/${new mongoose.Types.ObjectId()}/decide`).send({ outcome: 'approve' }));
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe('DECISION_NOT_FOUND');

    const policy = await policyFor({ bands: [{ minAmount: 0, maxAmount: null, approverRoles: ['owner'], mode: 'any' }] });
    const decision = await raise(policy);
    const notYours = await asFirm(() => request(app)
      .post(`/api/decisions/${decision._id}/decide`)
      .set('x-actor-role', 'finance')
      .send({ outcome: 'approve' }));
    expect(notYours.status).toBe(403);
    expect(notYours.body.code).toBe('DECISION_NOT_YOURS');
  });
});

const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));

const Decision = require('../models/Decision');
const DecisionLog = require('../models/DecisionLog');
const DecisionPolicy = require('../models/DecisionPolicy');
const RolePermission = require('../models/RolePermission');
const User = require('../models/User');
const decisionsRouter = require('../routes/system/decisions');
const decisionService = require('../services/decisionService');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);

const owner = { id: new mongoose.Types.ObjectId().toString(), name: 'Owner', role: 'owner' };

const app = express();
app.use(express.json());
app.use((req, _res, next) => runWithTenant({ firmId, userId: req.user?.id }, () => {
  req.user = req.user || owner;
  next();
}));
app.use('/api/decisions', decisionsRouter);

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
    Decision.deleteMany({}),
    DecisionPolicy.deleteMany({}),
    DecisionLog.deleteMany({}),
    RolePermission.deleteMany({}),
    User.deleteMany({}),
  ]);
  await asFirm(() => RolePermission.create([
    { role: 'owner', permissions: ['*'] },
    { role: 'purchase', permissions: ['vendor:view'] },
  ]));
});

const bands = (rows) => rows;

describe('a policy cannot be saved with bands that would misroute', () => {
  test('two bands covering the same amount are refused', async () => {
    const response = await asFirm(() => request(app).post('/api/decisions/policies').send({
      name: 'Overlapping', subjectType: 'purchase_order',
      bands: bands([
        { minAmount: 0, maxAmount: 10000, approverRoles: ['owner'] },
        { minAmount: 5000, maxAmount: null, approverRoles: ['purchase'] },
      ]),
    }));
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('POLICY_BAND_GAP');
  });

  test('a gap between bands is refused', async () => {
    const response = await asFirm(() => request(app).post('/api/decisions/policies').send({
      name: 'Gap', subjectType: 'purchase_order',
      bands: bands([
        { minAmount: 0, maxAmount: 10000, approverRoles: ['owner'] },
        { minAmount: 20000, maxAmount: null, approverRoles: ['purchase'] },
      ]),
    }));
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('POLICY_BAND_GAP');
  });

  test('a top band with a ceiling is refused, because amounts above it would fall into it', async () => {
    const response = await asFirm(() => request(app).post('/api/decisions/policies').send({
      name: 'Capped', subjectType: 'purchase_order',
      bands: bands([{ minAmount: 0, maxAmount: 10000, approverRoles: ['owner'] }]),
    }));
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('POLICY_BAND_OPEN_TOP_REQUIRED');
  });

  test('a misspelled approver role is refused rather than left to deadlock', async () => {
    const response = await asFirm(() => request(app).post('/api/decisions/policies').send({
      name: 'Typo', subjectType: 'purchase_order',
      bands: bands([{ minAmount: 0, maxAmount: null, approverRoles: ['onwer'] }]),
    }));
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('POLICY_BAND_ROLE_UNKNOWN');
    expect(response.body.error).toContain('onwer');
  });

  test('bands stored out of order are sorted, not rejected', async () => {
    const response = await asFirm(() => request(app).post('/api/decisions/policies').send({
      name: 'Sorted', subjectType: 'purchase_order',
      bands: bands([
        { minAmount: 10000, maxAmount: null, approverRoles: ['owner'] },
        { minAmount: 0, maxAmount: 10000, approverRoles: ['purchase'] },
      ]),
    }));
    expect(response.status).toBe(201);
    expect(response.body.bands.map((band) => band.minAmount)).toEqual([0, 10000]);
  });
});

describe('only one policy is active for a subject', () => {
  test('a second active policy is refused and names the one in the way', async () => {
    await asFirm(() => request(app).post('/api/decisions/policies').send({
      name: 'Spend v1', subjectType: 'purchase_order',
      bands: [{ minAmount: 0, maxAmount: null, approverRoles: ['owner'] }],
    }));
    const response = await asFirm(() => request(app).post('/api/decisions/policies').send({
      name: 'Spend v2', subjectType: 'purchase_order',
      bands: [{ minAmount: 0, maxAmount: null, approverRoles: ['owner'] }],
    }));
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('POLICY_ALREADY_ACTIVE');
    expect(response.body.error).toContain('Spend v1');
  });

  test('an inactive policy may sit alongside the active one', async () => {
    await asFirm(() => request(app).post('/api/decisions/policies').send({
      name: 'Spend v1', subjectType: 'purchase_order',
      bands: [{ minAmount: 0, maxAmount: null, approverRoles: ['owner'] }],
    }));
    const response = await asFirm(() => request(app).post('/api/decisions/policies').send({
      name: 'Spend v2', subjectType: 'purchase_order', isActive: false,
      bands: [{ minAmount: 0, maxAmount: null, approverRoles: ['owner'] }],
    }));
    expect(response.status).toBe(201);
  });

  test('editing the active policy does not collide with itself', async () => {
    const created = await asFirm(() => request(app).post('/api/decisions/policies').send({
      name: 'Spend', subjectType: 'purchase_order',
      bands: [{ minAmount: 0, maxAmount: null, approverRoles: ['owner'] }],
    }));
    const response = await asFirm(() => request(app).patch(`/api/decisions/policies/${created.body._id}`)
      .send({ description: 'Owner approves all spend' }));
    expect(response.status).toBe(200);
    expect(response.body.description).toBe('Owner approves all spend');
  });
});

describe('the console can see what a policy would do', () => {
  test('preview resolves the band for an amount and counts the approvers', async () => {
    await asFirm(() => User.create({
      name: 'Owner', email: 'owner@example.com', role: 'owner', password: 'x'.repeat(12),
    }));
    await asFirm(() => request(app).post('/api/decisions/policies').send({
      name: 'Spend', subjectType: 'purchase_order',
      bands: [
        { minAmount: 0, maxAmount: 10000, approverRoles: ['purchase'] },
        { minAmount: 10000, maxAmount: null, approverRoles: ['owner'] },
      ],
    }));

    const small = await asFirm(() => request(app).get('/api/decisions/policies/effective?subjectType=purchase_order&amount=5000'));
    expect(small.status).toBe(200);
    expect(small.body.band.approverRoles).toEqual(['purchase']);
    expect(small.body.warnings[0]).toContain('No user holds the role purchase');

    const large = await asFirm(() => request(app).get('/api/decisions/policies/effective?subjectType=purchase_order&amount=26250'));
    expect(large.body.band.approverRoles).toEqual(['owner']);
    expect(large.body.approvers).toEqual([{ role: 'owner', users: 1 }]);
    expect(large.body.warnings).toEqual([]);
  });

  test('preview says so when there is no active policy', async () => {
    const response = await asFirm(() => request(app).get('/api/decisions/policies/effective?subjectType=supplier_return&amount=10'));
    expect(response.status).toBe(200);
    expect(response.body.policy).toBeNull();
    expect(response.body.note).toContain('route permission');
  });
});

describe('a delegation lets someone sign while a named approver is away', () => {
  const raise = async (policy) => asFirm(() => decisionService.createRequest({
    type: 'purchase_order',
    subjectModel: 'PurchaseOrder',
    subjectId: new mongoose.Types.ObjectId(),
    subjectLabel: 'PO-1',
    amount: 50000,
    policy,
    requestedBy: new mongoose.Types.ObjectId().toString(),
  }));

  const policyWith = async (delegations) => asFirm(() => DecisionPolicy.create({
    name: 'Spend', subjectType: 'purchase_order', isActive: true,
    bands: [{ minAmount: 0, maxAmount: null, approverRoles: ['owner'], mode: 'any' }],
    delegations,
  }));

  test('an active delegation admits the stand-in and records who they acted for', async () => {
    const away = await asFirm(() => User.create({ name: 'Away owner', email: 'away@example.com', role: 'owner', password: 'x'.repeat(12) }));
    const standIn = await asFirm(() => User.create({ name: 'Stand-in', email: 'stand@example.com', role: 'manager', password: 'x'.repeat(12) }));
    const policy = await policyWith([{
      fromUserId: away._id, toUserId: standIn._id,
      from: new Date(Date.now() - 3600_000), to: new Date(Date.now() + 3600_000),
    }]);
    const decision = await raise(policy);

    const approved = await asFirm(() => decisionService.decide({
      decisionId: decision._id,
      actor: { id: String(standIn._id), role: 'manager' },
      outcome: 'approve',
    }));
    expect(approved.status).toBe('approved');

    const entry = await asFirm(() => DecisionLog.findOne({ decisionId: decision._id, action: 'step_approved' }).lean());
    expect(String(entry.snapshot.onBehalfOf)).toBe(String(away._id));
  });

  test('a delegation that has expired does not admit anyone', async () => {
    const away = await asFirm(() => User.create({ name: 'Away owner', email: 'away@example.com', role: 'owner', password: 'x'.repeat(12) }));
    const standIn = await asFirm(() => User.create({ name: 'Stand-in', email: 'stand@example.com', role: 'manager', password: 'x'.repeat(12) }));
    const policy = await policyWith([{
      fromUserId: away._id, toUserId: standIn._id,
      from: new Date(Date.now() - 7200_000), to: new Date(Date.now() - 3600_000),
    }]);
    const decision = await raise(policy);

    await expect(asFirm(() => decisionService.decide({
      decisionId: decision._id,
      actor: { id: String(standIn._id), role: 'manager' },
      outcome: 'approve',
    }))).rejects.toMatchObject({ status: 403 });
  });

  test('a delegation cannot let the requester approve their own request', async () => {
    const away = await asFirm(() => User.create({ name: 'Away owner', email: 'away@example.com', role: 'owner', password: 'x'.repeat(12) }));
    const requester = await asFirm(() => User.create({ name: 'Requester', email: 'req@example.com', role: 'manager', password: 'x'.repeat(12) }));
    const policy = await policyWith([{
      fromUserId: away._id, toUserId: requester._id,
      from: new Date(Date.now() - 3600_000), to: new Date(Date.now() + 3600_000),
    }]);
    const decision = await asFirm(() => decisionService.createRequest({
      type: 'purchase_order', subjectModel: 'PurchaseOrder',
      subjectId: new mongoose.Types.ObjectId(), subjectLabel: 'PO-2', amount: 50000,
      policy, requestedBy: String(requester._id),
    }));

    await expect(asFirm(() => decisionService.decide({
      decisionId: decision._id,
      actor: { id: String(requester._id), role: 'manager' },
      outcome: 'approve',
    }))).rejects.toMatchObject({ status: 403 });
  });

  test('a delegation window that ends before it starts is refused when saving the policy', async () => {
    const away = new mongoose.Types.ObjectId().toString();
    const standIn = new mongoose.Types.ObjectId().toString();
    const response = await asFirm(() => request(app).post('/api/decisions/policies').send({
      name: 'Bad delegation', subjectType: 'purchase_order',
      bands: [{ minAmount: 0, maxAmount: null, approverRoles: ['owner'] }],
      delegations: [{ fromUserId: away, toUserId: standIn, from: '2026-05-02T00:00:00.000Z', to: '2026-05-01T00:00:00.000Z' }],
    }));
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('POLICY_DELEGATION_WINDOW_INVALID');
  });
});

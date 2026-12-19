const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));

const Decision = require('../models/Decision');
const DecisionPolicy = require('../models/DecisionPolicy');
const RolePermission = require('../models/RolePermission');
const decisionRoutes = require('../routes/system/decisions');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
let app;
const firmId = new mongoose.Types.ObjectId();
const actor = { id: new mongoose.Types.ObjectId().toString(), role: 'manager' };
const asFirm = (fn) => runWithTenant({ firmId }, fn);

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  app = express();
  app.use(express.json());
  app.use((req, res, next) => { req.user = actor; next(); });
  app.use('/api/decisions', decisionRoutes);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([Decision.deleteMany({}), DecisionPolicy.deleteMany({}), RolePermission.deleteMany({})]);
  await asFirm(() => RolePermission.create([
    { role: 'manager', permissions: ['*'] },
    { role: 'owner', permissions: ['*'] },
  ]));
});

describe('decision inbox routes', () => {
  test('lists pending decisions for the caller role', async () => {
    await asFirm(() => Decision.create({
      type: 'purchase_order',
      subjectModel: 'PurchaseOrder',
      subjectId: new mongoose.Types.ObjectId(),
      status: 'pending',
      steps: [{ order: 1, role: 'manager', status: 'pending' }],
    }));
    const response = await request(app).get('/api/decisions');
    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
  });

  test('creates a policy and returns it', async () => {
    const response = await request(app).post('/api/decisions/policies').send({
      name: 'Expense approval',
      subjectType: 'mr_expense',
      bands: [
        { minAmount: 0, maxAmount: 5000, approverRoles: ['manager'], mode: 'any' },
        { minAmount: 5000, maxAmount: null, approverRoles: ['owner'], mode: 'any' },
      ],
    });
    expect(response.status).toBe(201);
    expect(response.body.subjectType).toBe('mr_expense');
  });

  test('rejects a policy with no approver role in a band', async () => {
    const response = await request(app).post('/api/decisions/policies').send({
      name: 'Bad policy',
      subjectType: 'mr_expense',
      bands: [{ minAmount: 0, maxAmount: 5000, approverRoles: [], mode: 'any' }],
    });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('VALIDATION_ERROR');
  });

  test('404s an unknown decision', async () => {
    const response = await request(app).get(`/api/decisions/${new mongoose.Types.ObjectId()}`);
    expect(response.status).toBe(404);
    expect(response.body.code).toBe('DECISION_NOT_FOUND');
  });

  test('refuses an unknown outcome', async () => {
    const response = await request(app)
      .post(`/api/decisions/${new mongoose.Types.ObjectId()}/decide`)
      .send({ outcome: 'maybe' });
    expect(response.status).toBe(400);
  });

  test('a repeated status param is refused rather than read as a list', async () => {
    await asFirm(() => Decision.create([
      {
        type: 'purchase_order',
        subjectModel: 'PurchaseOrder',
        subjectId: new mongoose.Types.ObjectId(),
        status: 'pending',
        steps: [{ order: 1, role: 'manager', status: 'pending' }],
      },
      {
        type: 'purchase_order',
        subjectModel: 'PurchaseOrder',
        subjectId: new mongoose.Types.ObjectId(),
        status: 'approved',
        steps: [{ order: 1, role: 'manager', status: 'approved' }],
      },
    ]));
    const response = await request(app).get('/api/decisions?status=pending&status=approved');
    // An array would have reached the filter as "status is any of these".
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVALID_DECISION_STATUS');
  });

  test('a repeated subjectType param is refused rather than read as a list', async () => {
    await DecisionPolicy.create([
      { name: 'Expense', subjectType: 'mr_expense', bands: [{ minAmount: 0, maxAmount: 5000, approverRoles: ['manager'], mode: 'any' }] },
      { name: 'Order', subjectType: 'purchase_order', bands: [{ minAmount: 0, maxAmount: 5000, approverRoles: ['manager'], mode: 'any' }] },
    ]);
    const single = await request(app).get('/api/decisions/policies?subjectType=mr_expense');
    expect(single.status).toBe(200);
    expect(single.body.map((policy) => policy.subjectType)).toEqual(['mr_expense']);

    const repeated = await request(app).get('/api/decisions/policies?subjectType=mr_expense&subjectType=purchase_order');
    expect(repeated.status).toBe(400);
    expect(repeated.body.code).toBe('INVALID_POLICY_FILTER');
  });

  test('a decision already closed cannot be decided again', async () => {
    const decision = await asFirm(() => Decision.create({
      type: 'purchase_order',
      subjectModel: 'PurchaseOrder',
      subjectId: new mongoose.Types.ObjectId(),
      status: 'approved',
      steps: [{ order: 1, role: 'manager', status: 'approved' }],
    }));
    const response = await request(app)
      .post(`/api/decisions/${decision._id}/decide`)
      .send({ outcome: 'approve' });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('DECISION_NOT_PENDING');
  });
});

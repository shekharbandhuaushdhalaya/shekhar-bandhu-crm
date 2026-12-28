const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/idempotency', () => (req, res, next) => next());

let mockPortalCustomer = null;
jest.mock('../middleware/authenticatePortalCustomer', () => ({
  authenticatePortalCustomer: (req, res, next) => {
    req.customer = mockPortalCustomer;
    next();
  },
}));

const Customer = require('../models/Customer');
const AuditLog = require('../models/AuditLog');
const ErasureRequest = require('../models/ErasureRequest');
const erasureRoutes = require('../routes/privacy/erasureRequests');
const portalRoutes = require('../routes/portal/portal');
const { raiseRequest } = require('../services/erasureRequestService');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
let app;
const firmId = new mongoose.Types.ObjectId();
const approverId = new mongoose.Types.ObjectId().toString();
const customerId = new mongoose.Types.ObjectId().toString();

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use((req, res, next) => {
    req.user = { id: approverId, name: 'Owner', email: 'owner@firm.test', role: 'admin', firmId: String(firmId) };
    return runWithTenant({ firmId, userId: approverId }, () => next());
  });
  app.use('/api/erasure-requests', erasureRoutes);
  app.use('/api/portal', portalRoutes);
  await ErasureRequest.init();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([Customer.deleteMany({}), AuditLog.deleteMany({}), ErasureRequest.deleteMany({})]);
  await Customer.create({ _id: customerId, firmId, name: 'Meera Sharma', phone: '9812345670', email: 'meera@example.test' });
  mockPortalCustomer = { _id: customerId, name: 'Meera Sharma' };
});

describe('a customer asking the portal to forget them', () => {
  test('records the request with a deadline and no erasure', async () => {
    const response = await request(app)
      .post('/api/portal/erasure-request')
      .send({ confirm: true, reason: 'Please delete my details' });

    expect(response.status).toBe(201);
    expect(response.body.status).toBe('pending');

    const days = (new Date(response.body.dueAt) - new Date(response.body.requestedAt)) / 86400000;
    expect(Math.round(days)).toBe(30);

    // Nothing is erased by asking: the identity is still there for the approver to look at.
    const customer = await Customer.findById(customerId).lean();
    expect(customer.name).toBe('Meera Sharma');
  });

  test('refuses a request that does not acknowledge what it means', async () => {
    const response = await request(app).post('/api/portal/erasure-request').send({ reason: 'no confirmation' });
    expect(response.status).toBe(400);
  });

  test('shows in the queue with the name the request arrived with', async () => {
    await request(app).post('/api/portal/erasure-request').send({ confirm: true });

    const queue = await request(app).get('/api/erasure-requests?status=pending');

    expect(queue.status).toBe(200);
    expect(queue.body).toHaveLength(1);
    expect(queue.body[0]).toMatchObject({ partyType: 'customer', partyLabel: 'Meera Sharma', requestedVia: 'portal', status: 'pending' });
  });

  test('a status the queue does not list returns every request, not an empty screen', async () => {
    await request(app).post('/api/portal/erasure-request').send({ confirm: true });

    const unknown = await request(app).get('/api/erasure-requests?status=everything');

    expect(unknown.status).toBe(200);
    expect(unknown.body).toHaveLength(1);
    expect(unknown.body[0].status).toBe('pending');
  });

  test('the customer can read back what they were told', async () => {
    await request(app).post('/api/portal/erasure-request').send({ confirm: true });

    const mine = await request(app).get('/api/portal/erasure-request');

    expect(mine.status).toBe(200);
    expect(mine.body).toHaveLength(1);
    expect(mine.body[0].status).toBe('pending');
  });
});

describe('approval is two people, and erasure is a third step', () => {
  test('an approved request erases the record and names the requester in the trail', async () => {
    const raised = await request(app).post('/api/portal/erasure-request').send({ confirm: true });

    const approved = await request(app)
      .post(`/api/erasure-requests/${raised.body._id}/decide`)
      .send({ approve: true, note: 'Verified on the phone' });
    expect(approved.status).toBe(200);
    expect(approved.body.status).toBe('approved');

    const executed = await request(app).post(`/api/erasure-requests/${raised.body._id}/execute`);
    expect(executed.status).toBe(200);
    expect(executed.body.request.status).toBe('executed');

    const customer = await Customer.findById(customerId).lean();
    expect(customer.name).toBe('Erased record');
    expect(customer.phone).toBe('');

    const erasure = await AuditLog.findOne({ action: 'PERSONAL_DATA_ERASED' }).lean();
    expect(erasure.reason).toContain('raised by Meera Sharma');
    expect(erasure.userName).toBe('Owner');

    const carried = await AuditLog.findOne({ action: 'ERASURE_REQUEST_EXECUTED' }).lean();
    expect(carried.details.requestedByName).toBe('Meera Sharma');

    // The request survives the erasure: it is the evidence that the erasure was asked for.
    const kept = await ErasureRequest.findById(raised.body._id).lean();
    expect(kept.status).toBe('executed');
    expect(kept.partyLabel).toBe('Meera Sharma');
  });

  test('nothing is erased until somebody approves', async () => {
    const raised = await request(app).post('/api/portal/erasure-request').send({ confirm: true });

    const early = await request(app).post(`/api/erasure-requests/${raised.body._id}/execute`);

    expect(early.status).toBe(409);
    expect(early.body.code).toBe('ERASURE_NOT_APPROVED');
    expect((await Customer.findById(customerId).lean()).name).toBe('Meera Sharma');
  });

  test('the person who raised a request cannot be the person who approves it', async () => {
    const raised = await runWithTenant({ firmId, userId: approverId }, () =>
      raiseRequest({
        partyType: 'customer',
        partyId: customerId,
        requestedVia: 'counter',
        requestedByName: 'Owner',
        requestedBy: approverId,
      })
    );

    const selfApproved = await request(app)
      .post(`/api/erasure-requests/${raised._id}/decide`)
      .send({ approve: true });

    expect(selfApproved.status).toBe(409);
    expect(selfApproved.body.code).toBe('ERASURE_NEEDS_SECOND_PERSON');
  });

  test('a decided request cannot be decided twice', async () => {
    const raised = await request(app).post('/api/portal/erasure-request').send({ confirm: true });

    await request(app).post(`/api/erasure-requests/${raised.body._id}/decide`).send({ approve: false, note: 'Not the account holder' });
    const again = await request(app).post(`/api/erasure-requests/${raised.body._id}/decide`).send({ approve: true });

    expect(again.status).toBe(409);
    expect(again.body.code).toBe('ERASURE_ALREADY_DECIDED');
    expect((await Customer.findById(customerId).lean()).name).toBe('Meera Sharma');
  });

  test('a rejection is recorded and erases nothing', async () => {
    const raised = await request(app).post('/api/portal/erasure-request').send({ confirm: true });

    const rejected = await request(app)
      .post(`/api/erasure-requests/${raised.body._id}/decide`)
      .send({ approve: false, note: 'The requester is not the customer' });

    expect(rejected.body.status).toBe('rejected');
    expect(rejected.body.decisionNote).toBe('The requester is not the customer');
    expect((await Customer.findById(customerId).lean()).name).toBe('Meera Sharma');

    const entry = await AuditLog.findOne({ action: 'ERASURE_REJECTED' }).lean();
    expect(entry.description).toContain('Meera Sharma');
  });
});

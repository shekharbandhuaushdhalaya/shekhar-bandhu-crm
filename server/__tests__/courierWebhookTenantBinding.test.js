const express = require('express');
const crypto = require('crypto');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Dispatch = require('../models/Dispatch');
const WebhookEvent = require('../models/WebhookEvent');

jest.mock('../middleware/validate', () => ({ validate: () => (req, res, next) => next() }));
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn().mockResolvedValue(undefined) }));

const courierRoutes = require('../routes/operations/courierTracking');

const SECRET = 'test-courier-secret';
const FIRM_A = '64b0000000000000000000a1';
const FIRM_B = '64b0000000000000000000b1';

let dispatchSeq = 0;
const dispatchDoc = (firmId, trackingId, lrNo, status = 'dispatched') => {
  dispatchSeq += 1;
  return {
    firmId,
    dispatchNo: `DSP-${dispatchSeq}`,
    customerName: 'Varanasi Ayurveda Stores',
    trackingId,
    lrNo,
    status,
  };
};

let mongoServer;
let app;

function sign(body) {
  return crypto.createHmac('sha256', SECRET).update(Buffer.from(JSON.stringify(body))).digest('hex');
}

describe('courier webhook tenant binding', () => {
  test('the dedupe index exists', async () => {
    const indexes = await WebhookEvent.collection.indexes();
    const unique = indexes.find(index => index.key.provider === 1 && index.key.eventId === 1);
    expect(unique?.unique).toBe(true);
  });

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    // Dedupe relies on the unique {provider, eventId} index, and a fresh memory
    // server has not built it yet. Without this the second delivery inserts
    // instead of colliding, which made the idempotency test fail under load.
    await Promise.all([Dispatch.syncIndexes(), WebhookEvent.syncIndexes()]);

    app = express();
    app.use(express.json({
      verify: (req, _res, buf) => { req.rawBody = buf; },
    }));
    app.use('/api/courier', courierRoutes);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  beforeEach(async () => {
    await Dispatch.deleteMany({});
    await WebhookEvent.deleteMany({});
    process.env.COURIER_WEBHOOK_SECRET = SECRET;
  });

  test('updates the owning firm when the tracking id is unique', async () => {
    const dispatch = await Dispatch.create(dispatchDoc(FIRM_A, 'TRK-1', 'LR-1'));

    const body = { trackingId: 'TRK-1', status: 'delivered' };
    const response = await request(app)
      .post('/api/courier/webhook')
      .set('x-webhook-signature', sign(body))
      .send(body);

    expect(response.status).toBe(200);
    const after = await Dispatch.findById(dispatch._id).lean();
    expect(after.status).toBe('delivered');
  });

  test('is idempotent for a repeated event id', async () => {
    await Dispatch.create(dispatchDoc(FIRM_A, 'TRK-2', 'LR-2'));
    const body = { trackingId: 'TRK-2', status: 'delivered' };

    const first = await request(app)
      .post('/api/courier/webhook')
      .set('x-webhook-signature', sign(body))
      .set('x-event-id', 'event-1')
      .send(body);
    const second = await request(app)
      .post('/api/courier/webhook')
      .set('x-webhook-signature', sign(body))
      .set('x-event-id', 'event-1')
      .send(body);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body.duplicate).toBe(true);
    expect(await WebhookEvent.countDocuments({})).toBe(1);
  });

  test('refuses to update anything when two firms share the tracking id', async () => {
    const a = await Dispatch.create(dispatchDoc(FIRM_A, 'TRK-3', 'LR-A3'));
    const b = await Dispatch.create(dispatchDoc(FIRM_B, 'TRK-3', 'LR-B3'));

    const body = { trackingId: 'TRK-3', status: 'delivered' };
    const response = await request(app)
      .post('/api/courier/webhook')
      .set('x-webhook-signature', sign(body))
      .send(body);

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('AMBIGUOUS_TRACKING_ID');

    const [afterA, afterB] = await Promise.all([
      Dispatch.findById(a._id).lean(),
      Dispatch.findById(b._id).lean(),
    ]);
    expect(afterA.status).toBe('dispatched');
    expect(afterB.status).toBe('dispatched');
    expect(await WebhookEvent.countDocuments({})).toBe(0);
  });

  test('rejects a bad signature', async () => {
    await Dispatch.create(dispatchDoc(FIRM_A, 'TRK-4', 'LR-4'));
    const response = await request(app)
      .post('/api/courier/webhook')
      .set('x-webhook-signature', 'deadbeef')
      .send({ trackingId: 'TRK-4', status: 'delivered' });

    expect(response.status).toBe(401);
  });

  test('reports 503 when the secret is not configured', async () => {
    delete process.env.COURIER_WEBHOOK_SECRET;
    const response = await request(app)
      .post('/api/courier/webhook')
      .send({ trackingId: 'TRK-5', status: 'delivered' });

    expect(response.status).toBe(503);
  });
});

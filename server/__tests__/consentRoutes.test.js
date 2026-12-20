const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
// Idempotency has its own suite; here it would only demand a header from every call.
jest.mock('../middleware/idempotency', () => (req, res, next) => next());

const Consent = require('../models/Consent');
const consentRoutes = require('../routes/crm/consents');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
let app;
const firmId = new mongoose.Types.ObjectId();
const doctorId = new mongoose.Types.ObjectId().toString();

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  app = express();
  app.use(express.json());
  // Tenancy comes from the request, as in production, where the auth middleware opens the
  // tenant scope around the rest of the chain.
  app.use((req, res, next) => {
    req.user = { id: new mongoose.Types.ObjectId().toString(), role: 'owner', firmId: String(firmId) };
    return runWithTenant({ firmId, userId: req.user.id }, () => next());
  });
  app.use('/api/consents', consentRoutes);
  // Uniqueness is a database index here, so build it before asserting on duplicates.
  await Consent.init();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Consent.deleteMany({});
});

describe('consent routes', () => {
  test('records a grant and returns the row the gate will read', async () => {
    const response = await request(app)
      .put(`/api/consents/Doctor/${doctorId}/whatsapp`)
      .send({ marketingStatus: 'granted', wordingVersion: 'v1-2026-12', source: 'verbal' });

    expect(response.status).toBe(200);
    expect(response.body.marketingStatus).toBe('granted');
    expect(response.body.wordingVersion).toBe('v1-2026-12');
    expect(response.body.capturedAt).toBeTruthy();
    expect(String(response.body.firmId)).toBe(String(firmId));
  });

  test('refuses a grant that names no wording version', async () => {
    const response = await request(app)
      .put(`/api/consents/Doctor/${doctorId}/whatsapp`)
      .send({ marketingStatus: 'granted' });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('CONSENT_WORDING_REQUIRED');
  });

  test('a withdrawal replaces the grant on the same row', async () => {
    await request(app)
      .put(`/api/consents/Doctor/${doctorId}/whatsapp`)
      .send({ marketingStatus: 'granted', wordingVersion: 'v1-2026-12' });

    const response = await request(app)
      .put(`/api/consents/Doctor/${doctorId}/whatsapp`)
      .send({ marketingStatus: 'withdrawn' });

    expect(response.status).toBe(200);
    expect(response.body.marketingStatus).toBe('withdrawn');
    expect(response.body.withdrawnAt).toBeTruthy();
    expect(await Consent.countDocuments({})).toBe(1);
  });

  test('rejects an unknown party type and an unknown channel', async () => {
    const badParty = await request(app).get(`/api/consents/Patient/${doctorId}`);
    expect(badParty.status).toBe(400);
    expect(badParty.body.code).toBe('CONSENT_BAD_PARTY_TYPE');

    const badChannel = await request(app)
      .put(`/api/consents/Doctor/${doctorId}/pigeon`)
      .send({ marketingStatus: 'withdrawn' });
    expect(badChannel.status).toBe(400);
    expect(badChannel.body.code).toBe('CONSENT_BAD_CHANNEL');
  });

  test('lists one row per channel for the person', async () => {
    await request(app).put(`/api/consents/Doctor/${doctorId}/whatsapp`).send({ marketingStatus: 'withdrawn' });
    await request(app).put(`/api/consents/Doctor/${doctorId}/sms`).send({ marketingStatus: 'granted', wordingVersion: 'v1-2026-12' });

    const response = await request(app).get(`/api/consents/Doctor/${doctorId}`);

    expect(response.status).toBe(200);
    expect(response.body.map((row) => row.channel)).toEqual(['sms', 'whatsapp']);
  });
});

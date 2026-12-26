const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
// Idempotency has its own suite; here it would only demand a header from every call.
jest.mock('../middleware/idempotency', () => (req, res, next) => next());

const Consent = require('../models/Consent');
const Doctor = require('../models/Doctor');
const AuditLog = require('../models/AuditLog');
const SmsTemplate = require('../models/SmsTemplate');
const consentRoutes = require('../routes/crm/consents');
const smsTemplateRoutes = require('../routes/marketing/smsTemplates');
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
  // The production parser's limit, so a body-size test measures the route's own guard.
  app.use(express.json({ limit: '2mb' }));
  // Tenancy comes from the request, as in production, where the auth middleware opens the
  // tenant scope around the rest of the chain.
  app.use((req, res, next) => {
    req.user = { id: new mongoose.Types.ObjectId().toString(), role: 'owner', firmId: String(firmId) };
    return runWithTenant({ firmId, userId: req.user.id }, () => next());
  });
  app.use('/api/consents', consentRoutes);
  app.use('/api/sms-templates', smsTemplateRoutes);
  // Uniqueness is a database index here, so build it before asserting on duplicates.
  await Promise.all([Consent.init(), SmsTemplate.init()]);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([Consent.deleteMany({}), SmsTemplate.deleteMany({}), Doctor.deleteMany({}), AuditLog.deleteMany({})]);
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

  test('records the withdrawal as an event that names what stopped and what was kept', async () => {
    await request(app)
      .put(`/api/consents/Doctor/${doctorId}/whatsapp`)
      .send({ marketingStatus: 'granted', wordingVersion: 'v1-2026-12' });

    await request(app)
      .put(`/api/consents/Doctor/${doctorId}/whatsapp`)
      .send({ marketingStatus: 'withdrawn' });

    const entry = await AuditLog.findOne({ action: 'CONSENT_WITHDRAWN' }).lean();

    expect(entry).toBeTruthy();
    expect(entry.description).toContain('marketing consent withdrawn');
    expect(entry.description).toContain('kept as evidence');
    expect(entry.details.purposes).toEqual(['marketing']);
    expect(entry.details.from).toMatchObject({ marketingStatus: 'granted' });
    expect(entry.details.to).toMatchObject({ marketingStatus: 'withdrawn' });
    expect(entry.details.withdrawnAt).toBeTruthy();
    expect(entry.details.wordingVersion).toBe('v1-2026-12');
    expect(entry.details.kept).toContain('wording version');

    // The record itself survives: the withdrawal is an event about it, not its deletion.
    expect(await Consent.countDocuments({ partyType: 'Doctor', partyId: doctorId })).toBe(1);
  });

  test('a grant is recorded as the grant it is, not as a withdrawal', async () => {
    await request(app)
      .put(`/api/consents/Doctor/${doctorId}/sms`)
      .send({ marketingStatus: 'granted', wordingVersion: 'v1-2026-12' });

    const entry = await AuditLog.findOne({}).lean();
    expect(entry.action).toBe('CONSENT_RECORDED');
    expect(entry.details.purposes).toBeUndefined();
    expect(entry.details.kept).toBeUndefined();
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

describe('sms template routes', () => {
  test('registers a draft that cannot send yet', async () => {
    const response = await request(app)
      .post('/api/sms-templates')
      .send({ name: 'order-dispatched', body: 'Order {{#var#}} dispatched', category: 'service' });

    expect(response.status).toBe(201);
    expect(response.body.status).toBe('draft');
    expect(response.body.templateId).toBe('');
  });

  test('refuses a duplicate name within the firm', async () => {
    await request(app)
      .post('/api/sms-templates')
      .send({ name: 'order-dispatched', body: 'first', category: 'service' });

    const response = await request(app)
      .post('/api/sms-templates')
      .send({ name: 'order-dispatched', body: 'second', category: 'service' });

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
    expect(await SmsTemplate.countDocuments({})).toBe(1);
  });

  test('records the operator approval and its template id', async () => {
    await request(app)
      .post('/api/sms-templates')
      .send({ name: 'order-dispatched', body: 'Order {{#var#}} dispatched', category: 'service' });

    const response = await request(app)
      .patch('/api/sms-templates/order-dispatched/status')
      .send({ status: 'approved', templateId: '1107160000000000001' });

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('approved');
    expect(response.body.templateId).toBe('1107160000000000001');
    expect(response.body.approvedAt).toBeTruthy();
  });

  test('rejects a status change for a template that does not exist', async () => {
    const response = await request(app)
      .patch('/api/sms-templates/never-registered/status')
      .send({ status: 'approved' });

    expect(response.status).toBe(404);
  });

  test('imports consent for a doctor the firm has, and says what it would do first', async () => {
    const doctor = await runWithTenant({ firmId, userId: new mongoose.Types.ObjectId() }, () => Doctor.create({ name: 'Dr. Import Target' }));
    const rows = [
      { partyType: 'Doctor', partyId: String(doctor._id), channel: 'whatsapp', status: 'granted', wordingVersion: 'v3-2026-04', evidence: 'form-1', consentedOn: '2026-04-12' },
    ];

    const dry = await request(app).post('/api/consents/import').send({ rows });
    expect(dry.status).toBe(200);
    expect(dry.body).toMatchObject({ dryRun: true, granted: 1 });
    expect(await Consent.countDocuments({})).toBe(0);

    const applied = await request(app).post('/api/consents/import').send({ rows, dryRun: false });
    expect(applied.body).toMatchObject({ dryRun: false, granted: 1 });
    expect(await Consent.countDocuments({})).toBe(1);
    expect(await AuditLog.countDocuments({ action: 'CONSENT_IMPORTED_GRANT' })).toBe(1);
  });

  test('the import refuses a row for a doctor nobody can find', async () => {
    const response = await request(app).post('/api/consents/import').send({
      rows: [{ partyType: 'Doctor', partyId: new mongoose.Types.ObjectId().toString(), channel: 'sms', status: 'granted', wordingVersion: 'v3', evidence: 'form-1' }],
      dryRun: false,
    });

    expect(response.status).toBe(200);
    expect(response.body.granted).toBe(0);
    expect(response.body.skipped[0].reason).toBe('unknown doctor');
    expect(await Consent.countDocuments({})).toBe(0);
  });

  test('the import refuses a body over the row cap', async () => {
    const rows = Array.from({ length: 2001 }, () => ({ partyType: 'Doctor', partyId: 'x', channel: 'sms', status: 'withdrawn' }));
    const response = await request(app).post('/api/consents/import').send({ rows });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(await Consent.countDocuments({})).toBe(0);
  });

  test('the import refuses a body over the byte cap before reading it', async () => {
    const rows = Array.from({ length: 6 }, () => ({ partyType: 'Doctor', partyId: 'x', channel: 'sms', status: 'withdrawn', note: 'a'.repeat(300) }));
    const response = await request(app).post('/api/consents/import').send({ rows, padding: 'a'.repeat(1100000) });

    expect(response.status).toBe(413);
    expect(response.body.code).toBe('CONSENT_IMPORT_TOO_LARGE');
  });

  test('the import refuses unknown fields rather than guessing what they meant', async () => {
    const response = await request(app).post('/api/consents/import').send({
      rows: [{ partyType: 'Doctor', partyId: 'x', channel: 'sms', status: 'withdrawn' }],
      apply: true,
    });

    expect(response.status).toBe(400);
  });

  test('lists the register and filters it by status', async () => {
    await request(app).post('/api/sms-templates').send({ name: 'a', body: 'one', category: 'service' });
    await request(app).post('/api/sms-templates').send({ name: 'b', body: 'two', category: 'promotional' });
    await request(app).patch('/api/sms-templates/b/status').send({ status: 'approved', templateId: 'T1' });

    const all = await request(app).get('/api/sms-templates');
    expect(all.status).toBe(200);
    expect(all.body).toHaveLength(2);

    const approved = await request(app).get('/api/sms-templates?status=approved');
    expect(approved.body.map((row) => row.name)).toEqual(['b']);
  });
});

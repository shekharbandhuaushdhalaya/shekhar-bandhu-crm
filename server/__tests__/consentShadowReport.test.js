const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const guarded = [];
jest.mock('../middleware/authorize', () => ({
  authorize: (permission) => {
    guarded.push(permission);
    return (req, res, next) => next();
  },
}));
jest.mock('../middleware/idempotency', () => (req, res, next) => next());

const ConsentCheck = require('../models/ConsentCheck');
const consentRoutes = require('../routes/crm/consents');
const { runWithTenant } = require('../utils/tenantContext');

let mongoServer;
let app;
const firmId = new mongoose.Types.ObjectId();

const inFirm = (fn) => runWithTenant({ firmId, userId: new mongoose.Types.ObjectId() }, fn);

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = { id: new mongoose.Types.ObjectId().toString(), role: 'owner', firmId: String(firmId) };
    return inFirm(() => next());
  });
  app.use('/api/consents', consentRoutes);
  await ConsentCheck.init();
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(() => ConsentCheck.deleteMany({}));

const observation = (overrides = {}) => ConsentCheck.create({
  partyType: 'Doctor',
  partyId: new mongoose.Types.ObjectId(),
  channel: 'whatsapp',
  purpose: 'marketing',
  verdict: 'CONSENT_MISSING',
  mode: 'warn',
  source: 'campaign',
  ...overrides,
});

describe('the shadow report route', () => {
  test('is behind consent:manage', () => {
    expect(guarded).toContain('consent:manage');
  });

  test('groups by channel, purpose, source and verdict with distinct people', async () => {
    const first = new mongoose.Types.ObjectId();
    const second = new mongoose.Types.ObjectId();
    await inFirm(async () => {
      await observation({ partyId: first });
      await observation({ partyId: first, source: 'greeting' });
      await observation({ partyId: second, source: 'greeting' });
      await observation({ partyId: second, channel: 'sms', verdict: 'CONSENT_WITHDRAWN', purpose: 'service' });
      await observation({ partyId: second, channel: 'email', purpose: 'marketing', mode: 'block' });
    });

    const res = await request(app).get('/api/consents/shadow-report').expect(200);
    expect(res.body.total).toBe(5);
    const whatsapp = res.body.groups.find(group => group.channel === 'whatsapp' && group.source === 'campaign');
    expect(whatsapp.count).toBe(1);
    expect(whatsapp.people).toBe(1);
    const greeting = res.body.groups.find(group => group.source === 'greeting');
    expect(greeting.count).toBe(2);
    expect(greeting.people).toBe(2);
    const email = res.body.groups.find(group => group.channel === 'email');
    expect(email.mode).toBe('block');
    expect(email.purpose).toBe('marketing');
  });

  test('holds no phone number or message text', async () => {
    await inFirm(() => observation({ partyId: new mongoose.Types.ObjectId() }));
    const res = await request(app).get('/api/consents/shadow-report').expect(200);
    expect(JSON.stringify(res.body)).not.toMatch(/phone|message|body|text/i);
  });

  test('a window longer than a year is refused rather than scanned', async () => {
    const from = new Date('2023-01-01T00:00:00Z').toISOString();
    const to = new Date('2025-01-01T00:00:00Z').toISOString();
    const res = await request(app).get(`/api/consents/shadow-report?from=${from}&to=${to}`);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('CONSENT_REPORT_RANGE_TOO_WIDE');
  });

  test('an unparseable date is a 400, not a full scan', async () => {
    const res = await request(app).get('/api/consents/shadow-report?from=yesterday');
    expect(res.status).toBe(400);
  });

  test('from after to is refused', async () => {
    const res = await request(app).get(
      '/api/consents/shadow-report?from=2026-02-01T00:00:00Z&to=2026-01-01T00:00:00Z'
    );
    expect(res.status).toBe(400);
  });

  test('a window that contains nothing is an empty report, not an error', async () => {
    const res = await request(app)
      .get('/api/consents/shadow-report?from=2026-01-01T00:00:00Z&to=2026-01-02T00:00:00Z')
      .expect(200);
    expect(res.body.total).toBe(0);
    expect(res.body.groups).toEqual([]);
  });

  test('one firm does not see another firm\'s observations', async () => {
    const otherFirm = new mongoose.Types.ObjectId();
    await runWithTenant({ firmId: otherFirm, userId: new mongoose.Types.ObjectId() }, () => observation());
    await inFirm(() => observation({ partyId: new mongoose.Types.ObjectId() }));
    const res = await request(app).get('/api/consents/shadow-report').expect(200);
    expect(res.body.total).toBe(1);
  });
});

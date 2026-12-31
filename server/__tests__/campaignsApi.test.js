const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Campaign = require('../models/Campaign');
// The list populates createdBy, so the referenced model must be registered.
require('../models/User');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/idempotency', () => (req, res, next) => next());

const schemas = require('../validation/schemas');
const campaignRoutes = require('../routes/marketing/campaigns');

let mongoServer;
let app;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  app = express();
  app.use((req, res, next) => {
    req.user = { id: new mongoose.Types.ObjectId(), name: 'Test User' };
    next();
  });
  app.use(express.json());
  app.use('/api/campaigns', campaignRoutes);
}, 30000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await Campaign.deleteMany({});
  await Campaign.create([
    { name: 'Monsoon Immunity Push', platform: 'whatsapp', status: 'running', budget: 5000 },
    { name: 'Doctor Meet Email', platform: 'email', status: 'draft', budget: 1200 },
  ]);
});

describe('GET /api/campaigns', () => {
  it('answers with a bare array when unpaged', async () => {
    const res = await request(app).get('/api/campaigns');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(2);
  });

  it('answers with the items envelope when paged', async () => {
    const res = await request(app).get('/api/campaigns').query({ page: 1, limit: 1 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 2, page: 1, limit: 1, totalPages: 2 });
    expect(res.body.items).toHaveLength(1);
  });

  it('carries the totals the dashboard tiles print, not just the page', async () => {
    // The marketing tab prints budget and spend across every campaign; a client that sums its
    // page would report the page's total as the firm's total once there are more than 50.
    await Campaign.create({ name: 'Third Wave SMS', platform: 'sms', status: 'running', budget: 300, spent: 100 });

    const res = await request(app).get('/api/campaigns').query({ page: 1, limit: 1 });

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.totals).toEqual({ campaigns: 3, budget: 6500, spent: 100 });
  });

  it('filters by status and platform', async () => {
    const running = await request(app).get('/api/campaigns').query({ status: 'running' });
    expect(running.body.map(campaign => campaign.name)).toEqual(['Monsoon Immunity Push']);

    const email = await request(app).get('/api/campaigns').query({ platform: 'email' });
    expect(email.body.map(campaign => campaign.name)).toEqual(['Doctor Meet Email']);
  });

  it('treats the search text as a literal', async () => {
    const literal = await request(app).get('/api/campaigns').query({ search: 'monsoon' });
    expect(literal.body).toHaveLength(1);

    const metacharacters = await request(app).get('/api/campaigns').query({ search: '.*' });
    expect(metacharacters.body).toHaveLength(0);
  });
});

describe('campaign lifecycle', () => {
  it('creates a draft campaign with the defaults applied', async () => {
    const res = await request(app).post('/api/campaigns').send({ name: '  Winter Wellness  ' });

    expect(res.status).toBe(201);
    expect(res.body.name).toBe('Winter Wellness');
    expect(res.body.platform).toBe('social_media');
    expect(res.body.status).toBe('draft');
    expect(res.body.budget).toBe(0);
  });

  it('refuses a campaign without a name', async () => {
    const res = await request(app).post('/api/campaigns').send({ platform: 'email' });

    expect(res.status).toBe(400);
  });

  it('moves a campaign through launch, pause and complete, stamping the timestamps', async () => {
    const created = await request(app).post('/api/campaigns').send({ name: 'Lifecycle' });
    const id = created.body._id;

    const launched = await request(app).post(`/api/campaigns/${id}/launch`);
    expect(launched.body.status).toBe('running');
    expect(launched.body.launchedAt).toBeTruthy();

    const paused = await request(app).post(`/api/campaigns/${id}/pause`);
    expect(paused.body.status).toBe('paused');

    const completed = await request(app).post(`/api/campaigns/${id}/complete`);
    expect(completed.body.status).toBe('completed');
    expect(completed.body.completedAt).toBeTruthy();
  });

  it('refuses a transition the campaign is not in a state for', async () => {
    const created = await request(app).post('/api/campaigns').send({ name: 'Draft only' });
    const id = created.body._id;

    const paused = await request(app).post(`/api/campaigns/${id}/pause`);
    expect(paused.status).toBe(409);
    expect(paused.body.code).toBe('CAMPAIGN_INVALID_TRANSITION');
    expect(paused.body.status).toBe('draft');
    expect(paused.body.allowedFrom).toEqual(['running']);

    const completed = await request(app).post(`/api/campaigns/${id}/complete`);
    expect(completed.status).toBe(409);

    await request(app).post(`/api/campaigns/${id}/launch`);
    await request(app).post(`/api/campaigns/${id}/complete`);

    const relaunched = await request(app).post(`/api/campaigns/${id}/launch`);
    expect(relaunched.status).toBe(409);
    expect(relaunched.body.status).toBe('completed');

    const after = await request(app).get(`/api/campaigns/${id}`);
    expect(after.body.status).toBe('completed');
  });

  it('answers 404 when the lifecycle target does not exist', async () => {
    const missing = new mongoose.Types.ObjectId();

    for (const action of ['launch', 'pause', 'complete']) {
      const res = await request(app).post(`/api/campaigns/${missing}/${action}`);
      expect(res.status).toBe(404);
    }
  });

  it('deletes a campaign and answers 404 the second time', async () => {
    const created = await request(app).post('/api/campaigns').send({ name: 'Temporary' });

    const first = await request(app).delete(`/api/campaigns/${created.body._id}`);
    expect(first.status).toBe(200);

    const second = await request(app).delete(`/api/campaigns/${created.body._id}`);
    expect(second.status).toBe(404);
  });
});

describe('the create schema and the model agree', () => {
  it('accepts every status and platform the model stores', () => {
    const statuses = Campaign.schema.path('status').enumValues;
    const platforms = Campaign.schema.path('platform').enumValues;

    for (const status of statuses) {
      const res = schemas.campaignSchema.safeParse({ name: 'X', status });
      expect(res.success).toBe(true);
    }
    for (const platform of platforms) {
      const res = schemas.campaignSchema.safeParse({ name: 'X', platform });
      expect(res.success).toBe(true);
    }
  });

  it('rejects a status the model would throw on, so it answers 400 rather than 500', async () => {
    expect(schemas.campaignSchema.safeParse({ name: 'X', status: 'active' }).success).toBe(false);

    const res = await request(app).post('/api/campaigns').send({ name: 'X', status: 'active' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('keeps the platform, audience, copy and a null date the form sends', async () => {
    const res = await request(app).post('/api/campaigns').send({
      name: '  Monsoon Immunity Push  ',
      platform: 'whatsapp',
      status: 'running',
      startDate: null,
      endDate: null,
      budget: 5000,
      targetAudience: 'Doctors in Pune',
      content: 'Buy one, get one',
      notes: 'Approved by the owner',
      analytics: { impressions: 4000, clicks: 180, leads: 24, conversions: 5, revenue: 9000 },
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      name: 'Monsoon Immunity Push',
      platform: 'whatsapp',
      status: 'running',
      startDate: null,
      endDate: null,
      budget: 5000,
      targetAudience: 'Doctors in Pune',
      content: 'Buy one, get one',
      notes: 'Approved by the owner',
      analytics: { impressions: 4000, clicks: 180, leads: 24, conversions: 5, revenue: 9000 },
    });
  });
});

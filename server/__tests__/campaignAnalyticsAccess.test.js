const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => {
  const state = { perms: [] };
  const mod = {
    state,
    authorize: (...required) => async (req, res, next) => {
      req.user = { id: '507f1f77bcf86cd799439011', role: 'manager', firmRole: 'manager', firmId: '507f1f77bcf86cd799439012' };
      const allowed = state.perms.includes('*') || required.every(permission => state.perms.includes(permission));
      if (!allowed) return res.status(403).json({ error: 'Forbidden' });
      next();
    },
    getRolePermissions: jest.fn(async () => state.perms),
  };
  mod.authorizeAny = mod.authorize;
  return mod;
});

const { state } = require('../middleware/authorize');
const Campaign = require('../models/Campaign');
const campaignRoutes = require('../routes/marketing/campaigns');

const campaign = () => ({
  _id: '507f1f77bcf86cd799439013',
  name: 'Monsoon clinic push',
  platform: 'whatsapp',
  status: 'running',
  budget: 50000,
  spent: 20000,
  analytics: { impressions: 4000, clicks: 200, leads: 40, conversions: 10, revenue: 80000 },
});

let app;

beforeAll(() => {
  app = express();
  app.use(express.json());
  app.use('/api/campaigns', campaignRoutes);
});

beforeEach(() => {
  state.perms = ['campaign:view'];
});

afterEach(() => jest.restoreAllMocks());

function mockList(rows) {
  jest.spyOn(Campaign, 'find').mockReturnValue({
    populate: () => ({ sort: () => ({ lean: () => Promise.resolve(rows) }) }),
  });
}

describe('campaign performance is a separate right', () => {
  it('hides the analytics block from a caller who may only see the campaign', async () => {
    mockList([campaign()]);
    const res = await request(app).get('/api/campaigns');
    expect(res.status).toBe(200);
    expect(res.body[0]).not.toHaveProperty('analytics');
    expect(res.body[0].name).toBe('Monsoon clinic push');
  });

  it('keeps the analytics block for a caller granted campaign:analytics', async () => {
    state.perms = ['campaign:view', 'campaign:analytics'];
    mockList([campaign()]);
    const res = await request(app).get('/api/campaigns');
    expect(res.status).toBe(200);
    expect(res.body[0].analytics.impressions).toBe(4000);
  });

  it('refuses the analytics summary without the permission', async () => {
    const res = await request(app).get('/api/campaigns/analytics');
    expect(res.status).toBe(403);
  });

  it('summarises performance with the permission, including derived ratios', async () => {
    state.perms = ['campaign:view', 'campaign:analytics'];
    jest.spyOn(Campaign, 'aggregate')
      .mockResolvedValueOnce([{ campaigns: 2, budget: 90000, spent: 40000, impressions: 8000, clicks: 400, leads: 80, conversions: 20, revenue: 120000 }])
      .mockResolvedValueOnce([{ _id: 'whatsapp', campaigns: 2, spent: 40000, leads: 80, revenue: 120000 }]);

    const res = await request(app).get('/api/campaigns/analytics');
    expect(res.status).toBe(200);
    expect(res.body.totals.campaigns).toBe(2);
    expect(res.body.totals.ctr).toBe(5);
    expect(res.body.totals.conversionRate).toBe(25);
    expect(res.body.totals.returnOnSpend).toBe(3);
    expect(res.body.byPlatform).toEqual([{ platform: 'whatsapp', campaigns: 2, spent: 40000, leads: 80, revenue: 120000 }]);
  });
});

const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({
  authorize: () => (req, res, next) => {
    req.user = { id: '507f1f77bcf86cd799439011', role: 'user', firmRole: 'analyst', firmId: 'firm-1' };
    next();
  },
  getRolePermissions: jest.fn()
}));
jest.mock('../routes/auth/auth', () => ({
  authenticateToken: (req, res, next) => next()
}));
jest.mock('../models/Invoice', () => ({ find: jest.fn(), aggregate: jest.fn() }));
jest.mock('../models/Customer', () => ({ find: jest.fn(), aggregate: jest.fn() }));
jest.mock('../models/InventoryEntry', () => ({ find: jest.fn(), aggregate: jest.fn() }));
jest.mock('../models/SystemSettings', () => ({ findOne: jest.fn() }));
jest.mock('@google/generative-ai', () => ({ GoogleGenerativeAI: jest.fn() }));

const Invoice = require('../models/Invoice');
const InventoryEntry = require('../models/InventoryEntry');
const { getRolePermissions } = require('../middleware/authorize');
const SystemSettings = require('../models/SystemSettings');
const router = require('../routes/analytics/analytics');

describe('AI Analytics workspace query governance', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/analytics', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    getRolePermissions.mockResolvedValue(['report:view']);
    SystemSettings.findOne.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(null)
    });
  });

  test('returns finalized sales summaries grouped by month and currency', async () => {
    const month = new Date().toISOString().slice(0, 7);
    Invoice.aggregate.mockResolvedValue([
      { _id: { month, currency: 'INR' }, amount: 1000, invoiceCount: 1 },
      { _id: { month, currency: 'USD' }, amount: 25, invoiceCount: 1 }
    ]);

    const response = await request(app)
      .post('/api/analytics/ask')
      .send({ prompt: 'Show sales revenue' });

    expect(response.status).toBe(200);
    // The summary is a $group now, so the filter is the first stage.
    const pipeline = Invoice.aggregate.mock.calls[0][0];
    expect(pipeline[0].$match).toEqual(expect.objectContaining({
      type: 'sale',
      isFinalized: true,
      status: { $nin: ['Cancelled', 'cancelled'] },
      date: expect.objectContaining({ $gte: expect.any(Date), $lt: expect.any(Date) })
    }));
    expect(response.body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ currency: 'INR', invoiceAmount: 1000 }),
      expect.objectContaining({ currency: 'USD', invoiceAmount: 25 })
    ]));
  });

  test('refuses unsupported profit and GST calculations', async () => {
    const profit = await request(app).post('/api/analytics/ask').send({ prompt: 'Show profit margin' });
    const gst = await request(app).post('/api/analytics/ask').send({ prompt: 'What is GST tax liability?' });

    expect(profit.status).toBe(422);
    expect(profit.body.code).toBe('METRIC_NOT_GOVERNED');
    expect(gst.status).toBe(422);
    expect(gst.body.code).toBe('METRIC_NOT_GOVERNED');
    expect(Invoice.aggregate).not.toHaveBeenCalled();
  });

  test('does not query inventory for a role without inventory or product permission', async () => {
    getRolePermissions.mockResolvedValue(['analytics:query']);

    const response = await request(app)
      .post('/api/analytics/ask')
      .send({ prompt: 'Show warehouse inventory stock' });

    expect(response.status).toBe(403);
    expect(InventoryEntry.find).not.toHaveBeenCalled();
    expect(SystemSettings.findOne).not.toHaveBeenCalled();
  });

  test('validates prompt type and length before querying CRM data', async () => {
    const empty = await request(app).post('/api/analytics/ask').send({ prompt: ' ' });
    const oversized = await request(app).post('/api/analytics/ask').send({ prompt: 'x'.repeat(301) });

    expect(empty.status).toBe(400);
    expect(oversized.status).toBe(400);
    expect(Invoice.find).not.toHaveBeenCalled();
    expect(InventoryEntry.find).not.toHaveBeenCalled();
  });
  test('resolves permissions from the firm role, the same way authorize() does', async () => {
    getRolePermissions.mockResolvedValue(['analytics:query']);
    const denied = await request(app).post('/api/analytics/ask').send({ prompt: 'Show sales revenue' });
    expect(denied.status).toBe(403);
    expect(getRolePermissions).toHaveBeenCalledWith('analyst', 'firm-1');
    expect(Invoice.find).not.toHaveBeenCalled();
  });

  test('a full-access wildcard role may ask financial questions', async () => {
    getRolePermissions.mockResolvedValue(['*']);
    Invoice.find.mockReturnValue({ select: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue([]) });
    const response = await request(app).post('/api/analytics/ask').send({ prompt: 'Show sales revenue' });
    expect(response.status).toBe(200);
  });

  test('does not expose internal error text when a query fails', async () => {
    Invoice.aggregate.mockImplementation(() => { throw new Error('mongo connection string secret-host:27017'); });
    const response = await request(app).post('/api/analytics/ask').send({ prompt: 'Show sales revenue' });
    expect(response.status).toBe(500);
    expect(response.body.code).toBe('ANALYTICS_ASK_FAILED');
    expect(JSON.stringify(response.body)).not.toContain('secret-host');
  });
});

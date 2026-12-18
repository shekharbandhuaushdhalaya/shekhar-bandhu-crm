const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({
  authorize: () => (req, res, next) => {
    req.user = { id: '507f1f77bcf86cd799439011', role: 'analyst', firmId: 'firm-1' };
    next();
  },
  getRolePermissions: jest.fn()
}));
jest.mock('../models/Invoice', () => ({ find: jest.fn(), aggregate: jest.fn() }));
jest.mock('../models/InventoryEntry', () => ({ aggregate: jest.fn() }));
jest.mock('../models/Customer', () => ({ aggregate: jest.fn() }));
jest.mock('../models/InventorySnapshot', () => ({}));
jest.mock('@google/generative-ai', () => ({ GoogleGenerativeAI: jest.fn() }));

const Invoice = require('../models/Invoice');
const { getRolePermissions } = require('../middleware/authorize');
const router = require('../routes/analytics/analytics');

describe('AI analytics query governance', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use('/api/analytics', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    getRolePermissions.mockResolvedValue(['report:view']);
  });

  test('returns finalized sales by month without combining currencies', async () => {
    Invoice.aggregate.mockResolvedValue([
      { _id: { month: '2026-10', currency: 'USD' }, amount: 50, invoiceCount: 1 },
      { _id: { month: '2026-11', currency: 'INR' }, amount: 1200, invoiceCount: 1 },
      { _id: { month: '2026-11', currency: 'USD' }, amount: 100, invoiceCount: 1 }
    ]);

    const response = await request(app).get('/api/analytics/query?q=revenue');

    expect(response.status).toBe(200);
    // The table is a $group now, so the filter is the first stage.
    const pipeline = Invoice.aggregate.mock.calls[0][0];
    expect(pipeline[0].$match).toEqual(expect.objectContaining({
      type: 'sale',
      isFinalized: true,
      status: { $nin: ['Cancelled', 'cancelled'] },
      date: expect.objectContaining({ $gte: expect.any(Date), $lt: expect.any(Date) })
    }));
    expect(response.body.data).toHaveLength(3);
    expect(response.body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ month: '2026-11', currency: 'INR', revenue: 1200 }),
      expect.objectContaining({ month: '2026-11', currency: 'USD', revenue: 100 }),
      expect.objectContaining({ month: '2026-10', currency: 'USD', revenue: 50 })
    ]));
  });

  test('refuses to label revenue as profit or margin', async () => {
    const response = await request(app).get('/api/analytics/query?q=profit');

    expect(response.status).toBe(422);
    expect(response.body.code).toBe('METRIC_NOT_GOVERNED');
    expect(Invoice.aggregate).not.toHaveBeenCalled();
  });

  test('requires financial reporting permission before reading invoices', async () => {
    getRolePermissions.mockResolvedValue(['product:view']);

    const response = await request(app).get('/api/analytics/query?q=sales');

    expect(response.status).toBe(403);
    expect(Invoice.aggregate).not.toHaveBeenCalled();
  });

  test('rejects empty and oversized analytics queries', async () => {
    const empty = await request(app).get('/api/analytics/query?q=');
    const oversized = await request(app).get('/api/analytics/query?q=' + 'x'.repeat(121));

    expect(empty.status).toBe(400);
    expect(oversized.status).toBe(400);
    expect(Invoice.aggregate).not.toHaveBeenCalled();
  });
});

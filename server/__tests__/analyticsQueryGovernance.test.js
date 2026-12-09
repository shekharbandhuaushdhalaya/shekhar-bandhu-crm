const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({
  authorize: () => (req, res, next) => {
    req.user = { id: '507f1f77bcf86cd799439011', role: 'analyst' };
    next();
  }
}));
jest.mock('../models/Invoice', () => ({ find: jest.fn() }));
jest.mock('../models/InventoryEntry', () => ({ aggregate: jest.fn() }));
jest.mock('../models/Customer', () => ({ aggregate: jest.fn() }));
jest.mock('../models/InventorySnapshot', () => ({}));
jest.mock('../models/RolePermission', () => ({ findOne: jest.fn() }));
jest.mock('@google/generative-ai', () => ({ GoogleGenerativeAI: jest.fn() }));

const Invoice = require('../models/Invoice');
const RolePermission = require('../models/RolePermission');
const router = require('../routes/analytics/analytics');

describe('AI analytics query governance', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use('/api/analytics', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    RolePermission.findOne.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ permissions: ['report:view'] })
    });
  });

  test('returns finalized sales by month without combining currencies', async () => {
    const select = jest.fn().mockReturnThis();
    const lean = jest.fn().mockResolvedValue([
      { date: new Date('2026-11-04T00:00:00.000Z'), amount: 1200, currency: 'INR' },
      { date: new Date('2026-11-05T00:00:00.000Z'), amount: 100, currency: 'USD' },
      { date: new Date('2026-10-10T00:00:00.000Z'), amount: 50, currency: 'USD' }
    ]);
    Invoice.find.mockReturnValue({ select, lean });

    const response = await request(app).get('/api/analytics/query?q=revenue');

    expect(response.status).toBe(200);
    expect(Invoice.find).toHaveBeenCalledWith(expect.objectContaining({
      type: 'sale',
      isFinalized: true,
      status: { $nin: ['Cancelled', 'cancelled'] },
      date: expect.objectContaining({ $gte: expect.any(Date), $lt: expect.any(Date) })
    }));
    expect(select).toHaveBeenCalledWith('date amount currency');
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
    expect(Invoice.find).not.toHaveBeenCalled();
  });

  test('requires financial reporting permission before reading invoices', async () => {
    RolePermission.findOne.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ permissions: ['product:view'] })
    });

    const response = await request(app).get('/api/analytics/query?q=sales');

    expect(response.status).toBe(403);
    expect(Invoice.find).not.toHaveBeenCalled();
  });

  test('rejects empty and oversized analytics queries', async () => {
    const empty = await request(app).get('/api/analytics/query?q=');
    const oversized = await request(app).get('/api/analytics/query?q=' + 'x'.repeat(121));

    expect(empty.status).toBe(400);
    expect(oversized.status).toBe(400);
    expect(Invoice.find).not.toHaveBeenCalled();
  });
});

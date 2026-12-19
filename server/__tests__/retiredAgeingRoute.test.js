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
const router = require('../routes/analytics/analytics');

// The analytics ageing report disagreed with the finance one on three things that
// matter - it keyed parties by typed name, counted cancelled invoices as
// receivable, and ignored cash visibility - and nothing called it. It answers 410
// with a pointer now, and reads nothing on the way out.
describe('the retired analytics ageing report', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use('/api/analytics', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('answers 410 and names the report that replaced it', async () => {
    const response = await request(app).get('/api/analytics/receivables-ageing');

    expect(response.status).toBe(410);
    expect(response.body.code).toBe('AGEING_REPORT_RETIRED');
    expect(response.body.use).toBe('/api/payments/ageing');
    expect(response.body.payables).toBe('/api/payments/payables/ageing');
  });

  test('does not touch an invoice on the way out', async () => {
    await request(app).get('/api/analytics/receivables-ageing');

    expect(Invoice.find).not.toHaveBeenCalled();
    expect(Invoice.aggregate).not.toHaveBeenCalled();
  });
});

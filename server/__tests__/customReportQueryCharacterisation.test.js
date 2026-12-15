const express = require('express');
const request = require('supertest');

jest.mock('../models/Invoice');
jest.mock('../models/Product');
jest.mock('../middleware/authorize', () => ({
  authorize: () => (req, res, next) => {
    req.user = { id: '507f1f77bcf86cd799439011', role: 'admin', firmId: '507f1f77bcf86cd799439012' };
    next();
  },
}));

const Invoice = require('../models/Invoice');
const Product = require('../models/Product');
const router = require('../routes/analytics/customReports');

// Characterises the custom report builder as it behaves today: the response shape,
// the two-decimal rounding, the descending sort and the totalRecords count. Written
// before the query bounds were added, so the bound is provably behaviour-preserving
// for any result set under the cap.
describe('custom report builder query', () => {
  let app;
  let invoiceFind;
  let productFind;

  const invoices = [
    { customerName: 'Acharya Pharmacy', nettTotal: 1000.456, amount: 1 },
    { customerName: 'Acharya Pharmacy', nettTotal: 500, amount: 1 },
    { customerName: 'Bhringraj Stores', nettTotal: 2000, amount: 1 },
    { customerName: 'Unnamed', amount: 250 },
  ];
  const products = [
    { name: 'Ashwagandha 500mg', category: 'Churna', stockLevel: 12, price: 180 },
    { name: 'Brahmi Oil', category: 'Oil', stockLevel: 3, price: 240 },
    { name: 'Triphala Tablet', stockLevel: 0, price: 90 },
  ];

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/analytics/custom-reports', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    invoiceFind = { lean: jest.fn().mockResolvedValue(invoices) };
    productFind = { limit: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(products) };
    Invoice.find.mockReturnValue(invoiceFind);
    Product.find.mockReturnValue(productFind);
  });

  test('groups sale invoices by the requested field, rounds to two decimals and sorts by total', async () => {
    const res = await request(app)
      .post('/api/analytics/custom-reports/query')
      .send({ collection: 'invoices', groupBy: 'customerName' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      collection: 'invoices',
      groupBy: 'customerName',
      totalRecords: 3,
      data: [
        { groupKey: 'Bhringraj Stores', count: 1, totalAmount: 2000 },
        { groupKey: 'Acharya Pharmacy', count: 2, totalAmount: 1500.46 },
        { groupKey: 'Unnamed', count: 1, totalAmount: 250 },
      ],
    });
    expect(Invoice.find).toHaveBeenCalledWith({ type: 'sale', isFinalized: true });
  });

  test('applies the date range to the invoice filter', async () => {
    await request(app)
      .post('/api/analytics/custom-reports/query')
      .send({ collection: 'invoices', dateFrom: '2026-01-01', dateTo: '2026-01-31' });

    const filter = Invoice.find.mock.calls[0][0];
    expect(filter.date.$gte).toEqual(new Date('2026-01-01'));
    expect(filter.date.$lte).toEqual(new Date('2026-01-31'));
  });

  test('returns one row per product, with an uncategorised product reported as General', async () => {
    const res = await request(app)
      .post('/api/analytics/custom-reports/query')
      .send({ collection: 'products' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      collection: 'products',
      totalRecords: 3,
      data: [
        { groupKey: 'Churna', name: 'Ashwagandha 500mg', stockLevel: 12, price: 180 },
        { groupKey: 'Oil', name: 'Brahmi Oil', stockLevel: 3, price: 240 },
        { groupKey: 'General', name: 'Triphala Tablet', stockLevel: 0, price: 90 },
      ],
    });
  });

  test('bounds the product read at the list cap', async () => {
    await request(app)
      .post('/api/analytics/custom-reports/query')
      .send({ collection: 'products' });

    expect(productFind.limit).toHaveBeenCalledWith(500);
  });

  test('rejects a collection it does not build reports from', async () => {
    const res = await request(app)
      .post('/api/analytics/custom-reports/query')
      .send({ collection: 'payments' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Unsupported report collection: payments');
  });
});

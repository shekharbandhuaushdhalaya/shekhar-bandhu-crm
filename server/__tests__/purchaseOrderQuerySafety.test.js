const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({
  authorize: () => (req, res, next) => next()
}));
jest.mock('../models/PurchaseOrder');
jest.mock('../models/GoodsReceivedNote');
jest.mock('../models/Invoice');

const PurchaseOrder = require('../models/PurchaseOrder');
const router = require('../routes/procurement/purchaseOrders');

describe('purchase order Mongo filter input validation', () => {
  const app = express();

  beforeAll(() => {
    app.use(express.json());
    app.use('/api/purchase-orders', router);
  });

  beforeEach(() => jest.clearAllMocks());

  test('rejects repeated query values instead of passing arrays into Mongo filters', async () => {
    const search = await request(app).get('/api/purchase-orders?search=one&search=two');
    expect(search.status).toBe(400);

    const vendor = await request(app).get('/api/purchase-orders?vendorId=507f1f77bcf86cd799439011&vendorId=507f1f77bcf86cd799439012');
    expect(vendor.status).toBe(400);

    expect(PurchaseOrder.find).not.toHaveBeenCalled();
  });

  test('rejects object-shaped 3-way-match identifiers before querying MongoDB', async () => {
    const response = await request(app)
      .post('/api/purchase-orders/3-way-match')
      .send({ poId: { $ne: null }, purchaseInvoiceId: '507f1f77bcf86cd799439011' });

    expect(response.status).toBe(400);
  });
});

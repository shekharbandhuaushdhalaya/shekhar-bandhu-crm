const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({ authorize: () => (_req, _res, next) => next() }));
jest.mock('../middleware/idempotency', () => (_req, _res, next) => next());
jest.mock('../middleware/validate', () => ({ validate: () => (_req, _res, next) => next() }));
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn() }));
jest.mock('../models/Order');
jest.mock('../models/Challan');
jest.mock('../models/Invoice');
jest.mock('../models/Dispatch');

const Order = require('../models/Order');
const Challan = require('../models/Challan');
const Invoice = require('../models/Invoice');
const Dispatch = require('../models/Dispatch');
const router = require('../routes/sales/orders');

function selectedRows(model, rows) {
  model.find.mockReturnValue({
    select: jest.fn().mockReturnValue({
      lean: jest.fn().mockResolvedValue(rows)
    })
  });
}

describe('Customer fulfillment timeline source enrichment', () => {
  const app = express();
  const orderId = '507f1f77bcf86cd799439011';
  const challanId = '507f1f77bcf86cd799439012';
  const invoiceId = '507f1f77bcf86cd799439013';
  const dispatchId = '507f1f77bcf86cd799439014';
  const sourceDate = new Date('2026-12-08T10:00:00.000Z');

  beforeAll(() => {
    app.use(express.json());
    app.use('/api/orders', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    Order.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        skip: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue([{
              _id: orderId,
              orderNo: 'SO-100',
              customerId: '507f1f77bcf86cd799439015',
              createdAt: sourceDate,
              totalAmount: 1200,
              invoiceIds: []
            }])
          })
        })
      })
    });
    Order.countDocuments.mockResolvedValue(1);
    selectedRows(Challan, [{
      _id: challanId,
      salesOrderId: orderId,
      challanNo: 'CH-100',
      status: 'finalized',
      inventoryPostingStatus: 'posted',
      invoiceId,
      date: sourceDate,
      createdAt: sourceDate
    }]);
    selectedRows(Invoice, [{
      _id: invoiceId,
      invoiceNo: 'INV-100',
      status: 'unpaid',
      isFinalized: true,
      date: sourceDate,
      amount: 1200,
      createdAt: sourceDate
    }]);
    selectedRows(Dispatch, [{
      _id: dispatchId,
      challanId,
      dispatchNo: 'DSP-100',
      status: 'delivered',
      deliveredAt: sourceDate,
      createdAt: sourceDate
    }]);
  });

  test('returns linked challan, invoice and dispatch records with dates for Customer 360', async () => {
    const response = await request(app).get('/api/orders?customerId=507f1f77bcf86cd799439015');

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].challans[0]).toMatchObject({ challanNo: 'CH-100', date: sourceDate.toISOString() });
    expect(response.body[0].invoices[0]).toMatchObject({ invoiceNo: 'INV-100', date: sourceDate.toISOString(), amount: 1200 });
    expect(response.body[0].dispatches[0]).toMatchObject({ dispatchNo: 'DSP-100', deliveredAt: sourceDate.toISOString() });
    expect(Challan.find).toHaveBeenCalledWith({ salesOrderId: { $in: [expect.anything()] } });
    expect(Invoice.find).toHaveBeenCalledWith({ _id: { $in: [invoiceId] } });
    expect(Dispatch.find).toHaveBeenCalledWith({ challanId: { $in: [challanId] } });
  });
});

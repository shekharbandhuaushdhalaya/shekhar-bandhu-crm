const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({ authorize: () => (_req, _res, next) => next() }));
jest.mock('../models/PurchaseOrder');
jest.mock('../models/GoodsReceivedNote');
jest.mock('../models/SupplierReturn');

const PurchaseOrder = require('../models/PurchaseOrder');
const GoodsReceivedNote = require('../models/GoodsReceivedNote');
const SupplierReturn = require('../models/SupplierReturn');
const router = require('../routes/procurement/purchaseOrders');

function rowsQuery(model, rows) {
  model.find.mockReturnValue({
    select: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnValue({
        limit: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue(rows)
        })
      })
    })
  });
}

describe('vendor procurement activity timeline', () => {
  const app = express();
  const vendorId = '507f1f77bcf86cd799439011';

  beforeAll(() => {
    app.use(express.json());
    app.use('/api/purchase-orders', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    rowsQuery(PurchaseOrder, [{
      _id: '507f1f77bcf86cd799439012', poNo: 'PO-100', status: 'completed',
      orderDate: new Date('2026-12-01T10:00:00.000Z'), totalAmount: 2500
    }]);
    rowsQuery(GoodsReceivedNote, [{
      _id: '507f1f77bcf86cd799439013', grnNo: 'GRN-100', poNo: 'PO-100',
      status: 'verified', receivedDate: new Date('2026-12-02T10:00:00.000Z'), items: [{}, {}]
    }]);
    rowsQuery(SupplierReturn, [{
      _id: '507f1f77bcf86cd799439014', returnNo: 'SR-100', grnNo: 'GRN-100',
      itemName: 'Herbal raw material', batchNo: 'B-100', qty: 2, unit: 'kg',
      status: 'closed', createdAt: new Date('2026-12-03T10:00:00.000Z')
    }]);
  });

  test('returns date-sorted purchase, receipt and return source events scoped to the vendor', async () => {
    const response = await request(app).get(`/api/purchase-orders/vendor-activity/${vendorId}`);

    expect(response.status).toBe(200);
    expect(response.body.events.map((event) => event.type)).toEqual(['Supplier return', 'Goods receipt', 'Purchase order']);
    expect(response.body.events[0]).toMatchObject({ reference: 'SR-100', detail: expect.stringContaining('Batch B-100') });
    expect(response.body.events[0].sourceRoute).toBe('/grn?search=GRN-100&status=all');
    expect(response.body.events[1].sourceRoute).toBe('/grn?search=GRN-100&status=all');
    expect(response.body.events[2].sourceRoute).toBeUndefined();
    expect(response.body.events[2]).toMatchObject({ reference: 'PO-100', amount: 2500 });
    expect(PurchaseOrder.find).toHaveBeenCalledWith({ vendorId: { $eq: vendorId } });
    expect(GoodsReceivedNote.find).toHaveBeenCalledWith({ vendorId: { $eq: vendorId } });
    expect(SupplierReturn.find).toHaveBeenCalledWith({ vendorId: { $eq: vendorId } });
  });

  test('rejects invalid vendor identifiers before reading procurement records', async () => {
    const response = await request(app).get('/api/purchase-orders/vendor-activity/not-an-id');

    expect(response.status).toBe(400);
    expect(PurchaseOrder.find).not.toHaveBeenCalled();
    expect(GoodsReceivedNote.find).not.toHaveBeenCalled();
    expect(SupplierReturn.find).not.toHaveBeenCalled();
  });
});

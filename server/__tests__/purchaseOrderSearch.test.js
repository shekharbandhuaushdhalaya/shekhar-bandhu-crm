const express = require('express');
const request = require('supertest');

jest.mock('../models/PurchaseOrder');
jest.mock('../models/RolePermission');

const PurchaseOrder = require('../models/PurchaseOrder');
const RolePermission = require('../models/RolePermission');
RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['vendor:view'], mfaPermissions: [] });

const purchaseOrderRouter = require('../routes/procurement/purchaseOrders');
const { clearPermissionCache } = require('../middleware/authorize');

describe('purchase order discovery and exact detail', () => {
  let app;
  const purchaseOrderId = '507f1f77bcf86cd799439011';

  beforeAll(() => {
    app = express();
    app.use((req, res, next) => {
      req.user = { id: purchaseOrderId, role: 'procurement', firmId: 'firm-a' };
      next();
    });
    app.use('/api/procurement/purchase-orders', purchaseOrderRouter);
  });

  beforeEach(() => {
    clearPermissionCache();
    jest.clearAllMocks();
    RolePermission.getEffectivePermissions.mockResolvedValue({ permissions: ['vendor:view'], mfaPermissions: [] });
  });


  test('denies list and detail access without vendor:view', async () => {
    RolePermission.getEffectivePermissions.mockResolvedValue({ permissions: [], mfaPermissions: [] });
    clearPermissionCache();

    const listResponse = await request(app).get('/api/procurement/purchase-orders?search=PO-1');
    const detailResponse = await request(app).get(`/api/procurement/purchase-orders/${purchaseOrderId}`);

    expect(listResponse.status).toBe(403);
    expect(detailResponse.status).toBe(403);
    expect(PurchaseOrder.find).not.toHaveBeenCalled();
    expect(PurchaseOrder.findById).not.toHaveBeenCalled();
  });


  test('searches purchase orders by literal PO number/supplier text within the authorized list route', async () => {
    const rows = [{ _id: purchaseOrderId, poNo: 'PO/2026/001', vendorName: 'Herb Traders' }];
    const lean = jest.fn().mockResolvedValue(rows);
    const limit = jest.fn().mockReturnValue({ lean });
    const sort = jest.fn().mockReturnValue({ limit });
    PurchaseOrder.find.mockReturnValue({ sort });

    const response = await request(app).get('/api/procurement/purchase-orders?search=PO%2F2026%2F001');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(rows);
    expect(PurchaseOrder.find).toHaveBeenCalledWith({
      $or: [
        { poNo: { $regex: 'PO/2026/001', $options: 'i' } },
        { vendorName: { $regex: 'PO/2026/001', $options: 'i' } }
      ]
    });
    expect(RolePermission.getEffectivePermissions).toHaveBeenCalledWith('procurement');
  });


  test('bounds list result fan-out to at most 100 records', async () => {
    const response = await request(app).get('/api/procurement/purchase-orders?limit=101');
    expect(response.status).toBe(400);
    expect(PurchaseOrder.find).not.toHaveBeenCalled();
  });


  test('returns an exact tenant-scoped purchase order by validated identifier', async () => {
    const row = { _id: purchaseOrderId, poNo: 'PO/2026/001', vendorName: 'Herb Traders', items: [] };
    PurchaseOrder.findById.mockReturnValue({ lean: jest.fn().mockResolvedValue(row) });

    const response = await request(app).get(`/api/procurement/purchase-orders/${purchaseOrderId}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual(row);
    expect(PurchaseOrder.findById).toHaveBeenCalledWith(purchaseOrderId);
  });

  test('rejects malformed identifiers and does not query the model', async () => {
    const response = await request(app).get('/api/procurement/purchase-orders/not-an-id');

    expect(response.status).toBe(400);
    expect(PurchaseOrder.findById).not.toHaveBeenCalled();
  });

  test('does not reveal missing purchase orders', async () => {
    PurchaseOrder.findById.mockReturnValue({ lean: jest.fn().mockResolvedValue(null) });

    const response = await request(app).get(`/api/procurement/purchase-orders/${purchaseOrderId}`);

    expect(response.status).toBe(404);
  });
});

const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Firm = require('../models/Firm');
const PurchaseOrder = require('../models/PurchaseOrder');
const { runWithTenant } = require('../utils/tenantContext');

jest.mock('../middleware/authorize', () => ({
  authorize: () => (_req, _res, next) => next()
}));

const router = require('../routes/procurement/purchaseOrders');

let mongoServer;

describe('purchase order search tenant isolation', () => {
  let app;
  let firmA;
  let firmB;
  const vendorId = new mongoose.Types.ObjectId();

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());

    app = express();
    app.use((req, _res, next) => {
      const firmId = req.headers['x-test-firm'];
      req.user = { id: new mongoose.Types.ObjectId().toString(), role: 'procurement', firmId };
      runWithTenant({ firmId }, next);
    });
    app.use('/api/purchase-orders', router);
  }, 60000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
    [firmA, firmB] = await Firm.create([
      { name: 'Purchase Search Firm A', active: true },
      { name: 'Purchase Search Firm B', active: true }
    ]);

    await Promise.all([
      runWithTenant({ firmId: firmA._id }, () => PurchaseOrder.create({
        poNo: 'PO-FIRM-A-001', vendorId, vendorName: 'Firm A Botanicals', items: []
      })),
      runWithTenant({ firmId: firmB._id }, () => PurchaseOrder.create({
        poNo: 'PO-FIRM-B-001', vendorId, vendorName: 'Firm B Botanicals', items: []
      }))
    ]);
  });

  test('search results are restricted to the active firm', async () => {
    const response = await request(app)
      .get('/api/purchase-orders?search=Botanicals')
      .set('x-test-firm', String(firmA._id));

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].poNo).toBe('PO-FIRM-A-001');
    expect(String(response.body[0].firmId)).toBe(String(firmA._id));
  });

  test('exact detail lookup does not reveal another firm purchase order', async () => {
    const foreignOrder = await runWithTenant({ firmId: firmB._id }, async () =>
      await PurchaseOrder.findOne({ poNo: 'PO-FIRM-B-001' }).lean()
    );

    const response = await request(app)
      .get('/api/purchase-orders/' + foreignOrder._id)
      .set('x-test-firm', String(firmA._id));

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Purchase order not found' });
  });
});

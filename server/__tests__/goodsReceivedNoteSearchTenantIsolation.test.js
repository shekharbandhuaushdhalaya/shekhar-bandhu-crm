const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Firm = require('../models/Firm');
const GoodsReceivedNote = require('../models/GoodsReceivedNote');
const { runWithTenant } = require('../utils/tenantContext');

jest.mock('../middleware/authorize', () => ({
  authorize: () => (_req, _res, next) => next()
}));

const router = require('../routes/procurement/purchaseOrders');

let mongoServer;

describe('GRN search tenant isolation', () => {
  let app;
  let firmA;
  let firmB;
  const poId = new mongoose.Types.ObjectId();
  const vendorId = new mongoose.Types.ObjectId();
  const warehouseId = new mongoose.Types.ObjectId();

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
      { name: 'GRN Search Firm A', active: true },
      { name: 'GRN Search Firm B', active: true }
    ]);
    await Promise.all([
      runWithTenant({ firmId: firmA._id }, async () => await GoodsReceivedNote.create({
        grnNo: 'GRN-FIRM-A-001', poId, poNo: 'PO-A-001', vendorId,
        vendorName: 'Firm A Botanicals', warehouseId, items: []
      })),
      runWithTenant({ firmId: firmB._id }, async () => await GoodsReceivedNote.create({
        grnNo: 'GRN-FIRM-B-001', poId, poNo: 'PO-B-001', vendorId,
        vendorName: 'Firm B Botanicals', warehouseId, items: []
      }))
    ]);
  });

  test('GRN search returns only records belonging to the active firm', async () => {
    const response = await request(app)
      .get('/api/purchase-orders/grn?search=Botanicals&page=1&limit=25')
      .set('x-test-firm', String(firmA._id));

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(1);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].grnNo).toBe('GRN-FIRM-A-001');
    expect(String(response.body.items[0].firmId)).toBe(String(firmA._id));
    expect(JSON.stringify(response.body)).not.toContain('Firm B');
  });

  test('exact GRN detail lookup does not reveal another firm record', async () => {
    const foreignGrn = await runWithTenant({ firmId: firmB._id }, async () =>
      await GoodsReceivedNote.findOne({ grnNo: 'GRN-FIRM-B-001' }).lean()
    );
    const response = await request(app)
      .get('/api/purchase-orders/grn/' + foreignGrn._id)
      .set('x-test-firm', String(firmA._id));

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Goods Received Note not found' });
  });

  test('rejects non-string and oversized GRN search filters', async () => {
    const objectValue = await request(app)
      .get('/api/purchase-orders/grn?search[$ne]=x')
      .set('x-test-firm', String(firmA._id));
    const oversized = await request(app)
      .get('/api/purchase-orders/grn')
      .query({ search: 'x'.repeat(101) })
      .set('x-test-firm', String(firmA._id));

    expect(objectValue.status).toBe(400);
    expect(oversized.status).toBe(400);
  });
});

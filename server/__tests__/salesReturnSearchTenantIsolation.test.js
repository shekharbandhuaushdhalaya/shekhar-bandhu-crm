const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Firm = require('../models/Firm');
const SalesReturn = require('../models/SalesReturn');
const { runWithTenant } = require('../utils/tenantContext');

jest.mock('../middleware/authorize', () => ({
  authorize: () => (_req, _res, next) => next()
}));
jest.mock('../middleware/requiredIdempotency', () => (_req, _res, next) => next());
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn() }));

const router = require('../routes/sales/salesReturns');

let mongoServer;

describe('sales return search tenant isolation', () => {
  let app;
  let firmA;
  let firmB;
  const customerId = new mongoose.Types.ObjectId();
  const warehouseId = new mongoose.Types.ObjectId();

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    app = express();
    app.use((req, _res, next) => {
      const firmId = req.headers['x-test-firm'];
      req.user = { id: new mongoose.Types.ObjectId().toString(), role: 'sales', firmId };
      runWithTenant({ firmId }, next);
    });
    app.use('/api/sales-returns', router);
  }, 60000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
    [firmA, firmB] = await Firm.create([
      { name: 'Sales Return Search Firm A', active: true },
      { name: 'Sales Return Search Firm B', active: true }
    ]);
    await Promise.all([
      runWithTenant({ firmId: firmA._id }, () => SalesReturn.create({
        returnNo: 'SR-FIRM-A-001', customerId, customerName: 'Firm A Customer', warehouseId, status: 'posted'
      })),
      runWithTenant({ firmId: firmB._id }, () => SalesReturn.create({
        returnNo: 'SR-FIRM-B-001', customerId, customerName: 'Firm B Customer', warehouseId, status: 'posted'
      }))
    ]);
  });

  test('search results contain only returns belonging to the active firm', async () => {
    const response = await request(app)
      .get('/api/sales-returns?search=SR-FIRM')
      .set('x-test-firm', String(firmA._id));

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].returnNo).toBe('SR-FIRM-A-001');
    expect(String(response.body[0].firmId)).toBe(String(firmA._id));
  });

  test('exact return-id filter does not reveal another firm return', async () => {
    const foreignReturn = await runWithTenant({ firmId: firmB._id }, async () =>
      await SalesReturn.findOne({ returnNo: 'SR-FIRM-B-001' }).lean()
    );
    const response = await request(app)
      .get('/api/sales-returns?returnId=' + foreignReturn._id + '&page=1&limit=25')
      .set('x-test-firm', String(firmA._id));

    expect(response.status).toBe(200);
    expect(response.body.items).toEqual([]);
    expect(response.body.total).toBe(0);
  });
});
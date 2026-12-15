const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Firm = require('../models/Firm');
const BatchProduction = require('../models/BatchProduction');
const { runWithTenant } = require('../utils/tenantContext');

jest.mock('../middleware/authorize', () => {
  // Suites stub only the pieces they need; alias the OR-helper so the
  // batch stage route registers without a dedicated stub.
  const mod = ({
  authorize: () => (_req, _res, next) => next()
});
  mod.authorizeAny = mod.authorize;
  return mod;
});

const router = require('../routes/manufacturing/batchProductions');

let mongoServer;

describe('manufacturing batch search tenant isolation', () => {
// The hooks below do real database work (create a memory server, then clear it before
// every test). On a loaded CI runner that exceeds Jest's 5s default hook budget and the
// suite fails as a timeout with no assertion involved, which is how these two suites
// came to look flaky. The work is bounded, so the budget is what changes.
jest.setTimeout(30000);

  let app;
  let firmA;
  let firmB;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    app = express();
    app.use((req, _res, next) => {
      const firmId = req.headers['x-test-firm'];
      req.user = { id: new mongoose.Types.ObjectId().toString(), role: 'admin', firmId };
      runWithTenant({ firmId }, next);
    });
    app.use('/api/batch-productions', router);
  }, 60000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
    [firmA, firmB] = await Firm.create([
      { name: 'Batch Search Firm A', active: true },
      { name: 'Batch Search Firm B', active: true }
    ]);
    const sharedProductId = new mongoose.Types.ObjectId();
    const manufacturingUnitId = new mongoose.Types.ObjectId();
    await Promise.all([
      runWithTenant({ firmId: firmA._id }, async () => await BatchProduction.create({
        batchNo: 'SHARED-SEARCH-FIRM-A',
        productId: sharedProductId,
        manufacturingUnitId,
        plannedQty: 100
      })),
      runWithTenant({ firmId: firmB._id }, async () => await BatchProduction.create({
        batchNo: 'SHARED-SEARCH-FIRM-B',
        productId: sharedProductId,
        manufacturingUnitId,
        plannedQty: 200
      }))
    ]);
  });

  test('search returns only batches owned by the active firm', async () => {
    const response = await request(app)
      .get('/api/batch-productions?search=SHARED-SEARCH&limit=20&skip=0')
      .set('x-test-firm', String(firmA._id));

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(1);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].batchNo).toBe('SHARED-SEARCH-FIRM-A');
    expect(String(response.body.data[0].firmId)).toBe(String(firmA._id));
    expect(JSON.stringify(response.body)).not.toContain('FIRM-B');
  });

  test('search cannot retrieve a foreign batch by its exact batch number', async () => {
    const response = await request(app)
      .get('/api/batch-productions?search=SHARED-SEARCH-FIRM-B&limit=20&skip=0')
      .set('x-test-firm', String(firmA._id));

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(0);
    expect(response.body.data).toEqual([]);
  });
});

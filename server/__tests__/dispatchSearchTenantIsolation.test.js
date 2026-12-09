const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Firm = require('../models/Firm');
const Dispatch = require('../models/Dispatch');
const { runWithTenant } = require('../utils/tenantContext');

jest.mock('../middleware/authorize', () => ({
  authorize: () => (_req, _res, next) => next()
}));

const router = require('../routes/operations/dispatches');

let mongoServer;

describe('dispatch search tenant isolation and input validation', () => {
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
    app.use('/api/dispatches', router);
  }, 60000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
    [firmA, firmB] = await Firm.create([
      { name: 'Dispatch Search Firm A', active: true },
      { name: 'Dispatch Search Firm B', active: true }
    ]);
    await Promise.all([
      runWithTenant({ firmId: firmA._id }, async () => await Dispatch.create({
        dispatchNo: 'DSP-FIRM-A-001',
        customerName: 'Firm A Customer',
        trackingId: 'TRACK-SHARED-TERM'
      })),
      runWithTenant({ firmId: firmB._id }, async () => await Dispatch.create({
        dispatchNo: 'DSP-FIRM-B-001',
        customerName: 'Firm B Customer',
        trackingId: 'TRACK-SHARED-TERM'
      }))
    ]);
  });

  test('search results contain only dispatches belonging to the active firm', async () => {
    const response = await request(app)
      .get('/api/dispatches?search=TRACK-SHARED-TERM')
      .set('x-test-firm', String(firmA._id));

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].dispatchNo).toBe('DSP-FIRM-A-001');
    expect(String(response.body[0].firmId)).toBe(String(firmA._id));
    expect(JSON.stringify(response.body)).not.toContain('Firm B');
  });

  test('search cannot retrieve another firm dispatch by its unique number', async () => {
    const response = await request(app)
      .get('/api/dispatches?search=DSP-FIRM-B-001')
      .set('x-test-firm', String(firmA._id));

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  test('rejects operator-shaped query keys and oversized search terms before querying', async () => {
    const findSpy = jest.spyOn(Dispatch, 'find');
    const malformedUrls = [
      '/api/dispatches?search[$ne]=x',
      '/api/dispatches?search.foo=x',
      '/api/dispatches?search%24ne=x'
    ];
    const malformedResponses = await Promise.all(malformedUrls.map(url =>
      request(app).get(url).set('x-test-firm', String(firmA._id))
    ));
    const oversized = await request(app)
      .get('/api/dispatches')
      .query({ search: 'x'.repeat(101) })
      .set('x-test-firm', String(firmA._id));

    expect(malformedResponses.map(response => response.status)).toEqual([400, 400, 400]);
    expect(oversized.status).toBe(400);
    expect(findSpy).not.toHaveBeenCalled();
    findSpy.mockRestore();
  });
});

const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Firm = require('../models/Firm');
const AuditLog = require('../models/AuditLog');
const { runWithTenant } = require('../utils/tenantContext');

jest.mock('../routes/auth/auth', () => ({
  authenticateToken: (_req, _res, next) => next()
}));
const router = require('../routes/system/system');

let mongoServer;

describe('audit search tenant isolation', () => {
  let app;
  let firmA;
  let firmB;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());

    app = express();
    app.use((req, _res, next) => {
      const firmId = req.headers['x-test-firm'];
      req.user = { id: new mongoose.Types.ObjectId().toString(), role: req.headers['x-test-role'] || 'admin', firmId };
      runWithTenant({ firmId }, next);
    });
    app.use('/api/system', router);
  }, 60000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
    [firmA, firmB] = await Firm.create([
      { name: 'Audit Search Firm A', active: true },
      { name: 'Audit Search Firm B', active: true }
    ]);

    await Promise.all([
      runWithTenant({ firmId: firmA._id }, () => AuditLog.create({
        action: 'FIRM_A_APPROVAL',
        description: 'Firm A confidential approval event',
        userName: 'Firm A Operator'
      })),
      runWithTenant({ firmId: firmB._id }, () => AuditLog.create({
        action: 'FIRM_B_APPROVAL',
        description: 'Firm B confidential approval event',
        userName: 'Firm B Operator'
      }))
    ]);
  });

  test('search returns only matching audit events from the active firm', async () => {
    const response = await request(app)
      .get('/api/system/audit-logs?search=confidential')
      .set('x-test-firm', String(firmA._id));

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(1);
    expect(response.body.logs).toHaveLength(1);
    expect(response.body.logs[0].action).toBe('FIRM_A_APPROVAL');
    expect(String(response.body.logs[0].firmId)).toBe(String(firmA._id));
    expect(JSON.stringify(response.body)).not.toContain('Firm B');
  });

  test('audit search is denied when the active role lacks audit:view', async () => {
    const response = await request(app)
      .get('/api/system/audit-logs?search=confidential')
      .set('x-test-firm', String(firmA._id))
      .set('x-test-role', 'restricted-audit-role');

    expect(response.status).toBe(403);
    expect(response.body.missing).toContain('audit:view');
    expect(JSON.stringify(response.body)).not.toContain('Firm A confidential approval event');
  });

  test('search cannot retrieve another firm event by its unique action', async () => {
    const response = await request(app)
      .get('/api/system/audit-logs?search=FIRM_B_APPROVAL')
      .set('x-test-firm', String(firmA._id));

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(0);
    expect(response.body.logs).toEqual([]);
  });
});

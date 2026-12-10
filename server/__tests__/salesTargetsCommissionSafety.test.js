const express = require('express');
const request = require('supertest');

jest.mock('../models/Invoice');
jest.mock('../models/SalesTarget');
jest.mock('../models/User');
jest.mock('../models/RolePermission');

const Invoice = require('../models/Invoice');
const RolePermission = require('../models/RolePermission');
const router = require('../routes/sales/salesTargets');

describe('sales target commission report safety', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use((req, _res, next) => {
      req.user = { id: '507f1f77bcf86cd799439099', name: 'Finance Reviewer', role: 'admin' };
      next();
    });
    app.use('/api/sales-targets', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({
      permissions: ['report:view'], mfaPermissions: []
    });
  });

  test('never accepts a caller-supplied commission rate or invents a default payout', async () => {
    Invoice.find.mockReturnValue({
      select: jest.fn().mockResolvedValue([
        { _id: '1', agentId: '507f1f77bcf86cd799439001', agentName: 'MR One', amount: 10000 },
        { _id: '2', agentId: '507f1f77bcf86cd799439001', agentName: 'MR One', amount: 5000 }
      ])
    });

    const response = await request(app)
      .get('/api/sales-targets/commission?commissionRate=99');

    expect(response.status).toBe(200);
    expect(response.body.commissionPolicyConfigured).toBe(false);
    expect(response.body.commissionRate).toBeNull();
    expect(response.body.agents).toHaveLength(1);
    expect(response.body.agents[0]).toMatchObject({
      totalSales: 15000,
      grossInvoicedSales: 15000,
      invoiceCount: 2,
      commission: null,
      commissionStatus: 'policy_not_configured'
    });
    expect(response.body.message).toMatch(/approved effective-dated commission policy/i);
  });

  test('rejects incomplete or invalid reporting periods', async () => {
    const response = await request(app).get('/api/sales-targets/commission?month=13');
    expect(response.status).toBe(400);
    expect(Invoice.find).not.toHaveBeenCalled();
  });
});

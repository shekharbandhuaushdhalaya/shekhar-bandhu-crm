const request = require('supertest');
const express = require('express');

jest.mock('../models/Vendor');
jest.mock('../middleware/authorize', () => ({ authorize: () => (_req, _res, next) => next() }));

const Vendor = require('../models/Vendor');
const router = require('../routes/sales/vendors');

function createApp(canAccessCash) {
  const app = express();
  app.use((req, _res, next) => {
    req.user = { id: 'test-user', role: 'admin', canAccessCash };
    next();
  });
  app.use('/api/vendors', router);
  return app;
}

describe('vendor cash balance visibility', () => {
  beforeEach(() => jest.clearAllMocks());

  function mockVendorList() {
    const rows = [{ _id: 'vendor-1', regularBalance: 100, cashBalance: 75 }];
    Vendor.find.mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(rows),
    });
    return rows;
  }

  test('preserves vendor cash balance for users with cash access', async () => {
    mockVendorList();
    const response = await request(createApp(true)).get('/api/vendors');
    expect(response.status).toBe(200);
    expect(response.body[0].cashBalance).toBe(75);
  });

  test('masks vendor cash balance for users without cash access', async () => {
    mockVendorList();
    const response = await request(createApp(false)).get('/api/vendors');
    expect(response.status).toBe(200);
    expect(response.body[0].cashBalance).toBe(0);
  });
});

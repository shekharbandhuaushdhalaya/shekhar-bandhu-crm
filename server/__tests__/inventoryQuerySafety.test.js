const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({
  authorize: () => (req, res, next) => { req.user = { role: 'admin', firmRole: 'admin' }; next(); },
  getRolePermissions: jest.fn().mockResolvedValue(['inventory:view'])
}));
jest.mock('../middleware/validate', () => ({ validate: () => (req, res, next) => next() }));
jest.mock('../middleware/idempotency', () => (req, res, next) => next());
jest.mock('../models/Inventory');
jest.mock('../models/Warehouse');
jest.mock('../models/Customer');
jest.mock('../models/Product');

const Inventory = require('../models/Inventory');
const Warehouse = require('../models/Warehouse');
const router = require('../routes/inventory/inventories');

describe('inventory query input validation', () => {
  const app = express();

  beforeAll(() => {
    app.use(express.json());
    app.use('/api/inventories', router);
  });

  beforeEach(() => jest.clearAllMocks());

  test('rejects repeated search parameters before creating a Mongo filter', async () => {
    const response = await request(app).get('/api/inventories?search=one&search=two');
    expect(response.status).toBe(400);
    expect(Inventory.find).not.toHaveBeenCalled();
  });

  test('rejects object-shaped warehouse and customer identifiers before lookup', async () => {
    const response = await request(app).post('/api/inventories/consignment/dispatch').send({
      sourceWarehouseId: { $ne: null },
      customerId: '507f1f77bcf86cd799439011',
      items: [{ productId: '507f1f77bcf86cd799439012' }]
    });
    expect(response.status).toBe(400);
    expect(Warehouse.findById).not.toHaveBeenCalled();
  });
});

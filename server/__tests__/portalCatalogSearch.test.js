const express = require('express');
const request = require('supertest');

jest.mock('../models/Invoice');
jest.mock('../models/Product');
jest.mock('../models/InventoryEntry');
jest.mock('../models/Order');
jest.mock('../models/Challan');
jest.mock('../models/Dispatch');
jest.mock('../middleware/authenticatePortalCustomer', () => ({
  authenticatePortalCustomer: (req, _res, next) => { req.customer = { _id: 'c1', name: 'Portal Customer' }; next(); }
}));
jest.mock('../middleware/idempotency', () => (_req, _res, next) => next());
jest.mock('../utils/documentCounter', () => ({ generateAtomicDocumentNumber: jest.fn() }));
jest.mock('../services/salesOrderService', () => ({ createSalesOrder: jest.fn() }));
jest.mock('../services/salesPricingService', () => ({
  resolvePrice: jest.fn().mockResolvedValue({ rate: 100, discountPercent: 0, pricingSource: 'list' }),
  resolveScheme: jest.fn(),
  money: jest.fn(value => value)
}));

const Product = require('../models/Product');
const InventoryEntry = require('../models/InventoryEntry');
const router = require('../routes/portal/portal');

describe('portal catalog search and availability', () => {
  let app;
  const productChain = value => { const c = { sort: jest.fn(() => c), skip: jest.fn(() => c), limit: jest.fn(() => c), lean: jest.fn(() => Promise.resolve(value)) }; return c; };
  const entryChain = value => { const c = { select: jest.fn(() => c), limit: jest.fn(() => c), lean: jest.fn(() => Promise.resolve(value)) }; return c; };

  beforeAll(() => {
    app = express();
    app.use('/api/portal', router);
  });
  beforeEach(() => {
    jest.clearAllMocks();
    Product.find.mockImplementation(() => productChain([{ _id: 'p1', name: 'Tonic', sku: 'T-1' }]));
    Product.countDocuments.mockResolvedValue(1);
    InventoryEntry.find.mockImplementation(() => entryChain([{ productId: 'p1', qtyBoxes: 4 }]));
  });

  test('escapes regex metacharacters so a customer cannot inject or cause catastrophic backtracking', async () => {
    const res = await request(app).get('/api/portal/catalog').query({ q: '(a+)+$' });
    expect(res.status).toBe(200);
    const filter = Product.find.mock.calls[0][0];
    for (const clause of filter.$or) expect(Object.values(clause)[0].$regex).toBe('\\(a\\+\\)\\+\\$');
  });

  test('rejects oversized search text before querying', async () => {
    const res = await request(app).get('/api/portal/catalog').query({ q: 'a'.repeat(101) });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_CATALOG_SEARCH');
    expect(Product.find).not.toHaveBeenCalled();
  });

  test('rejects a repeated q parameter that arrives as an array', async () => {
    const res = await request(app).get('/api/portal/catalog?q=a&q=b');
    expect(res.status).toBe(400);
    expect(Product.find).not.toHaveBeenCalled();
  });

  test('only counts QC-approved, unexpired lots that have been released to market', async () => {
    const res = await request(app).get('/api/portal/catalog');
    expect(res.status).toBe(200);
    const availability = InventoryEntry.find.mock.calls[0][0];
    expect(availability).toMatchObject({ qcStatus: 'approved', marketReleased: { $ne: false } });
    expect(res.body.data[0]).toMatchObject({ availableQty: 4, inStock: true });
  });
});

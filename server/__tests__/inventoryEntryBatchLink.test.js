jest.mock('../models/InventoryEntry', () => {
  const Model = jest.fn().mockImplementation(function (values) {
    Object.assign(this, values);
    this.save = jest.fn().mockResolvedValue(this);
  });
  Model.findOne = jest.fn();
  return Model;
});
jest.mock('../models/StockLedger', () => ({ create: jest.fn().mockResolvedValue([]) }));
jest.mock('../models/Product', () => ({ findById: jest.fn(), updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }) }));
jest.mock('../models/Warehouse', () => ({ findById: jest.fn() }));
jest.mock('../models/BatchProduction', () => ({ findOne: jest.fn() }));
jest.mock('../models/Recall', () => ({ findOne: jest.fn() }));
jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/validate', () => ({ validate: () => (req, res, next) => next() }));
jest.mock('../middleware/requiredIdempotency', () => (req, res, next) => next());
jest.mock('../utils/withTransaction', () => ({ withTransaction: jest.fn() }));
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../utils/tenantContext', () => ({ getFirmId: () => '65a000000000000000000099' }));

const express = require('express');
const request = require('supertest');
const InventoryEntry = require('../models/InventoryEntry');
const Product = require('../models/Product');
const Warehouse = require('../models/Warehouse');
const BatchProduction = require('../models/BatchProduction');
const Recall = require('../models/Recall');
const { withTransaction } = require('../utils/withTransaction');
const router = require('../routes/inventory/inventory-entries');

describe('finished-goods receipt to production batch linkage', () => {
  let app;
  const batchId = '65a000000000000000000001';
  const productId = '65a000000000000000000010';
  const warehouseId = '65a000000000000000000020';
  const userId = '65a000000000000000000030';

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => { req.user = { id: userId, name: 'Store Officer' }; next(); });
    app.use('/api/inventory-entries', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    withTransaction.mockImplementation(callback => callback({}));
    Warehouse.findById.mockReturnValue({ session: jest.fn().mockResolvedValue({ _id: warehouseId, name: 'Finished Goods' }) });
    Product.findById.mockReturnValue({ session: jest.fn().mockResolvedValue({ _id: productId, name: 'Medicine', productType: 'Tablet' }) });
    InventoryEntry.findOne.mockReturnValue({ session: jest.fn().mockResolvedValue(null) });
    Recall.findOne.mockReturnValue({ session: jest.fn().mockResolvedValue(null) });
    Product.updateOne.mockResolvedValue({ modifiedCount: 1 });
  });

  test('links a receipt to its production batch and holds it until independent release', async () => {
    BatchProduction.findOne.mockReturnValue({ session: jest.fn().mockResolvedValue({
      _id: batchId, productId, status: 'completed', qcStatus: 'approved',
      qcApprovedByUser: 'qa-user', qcApprovedAt: new Date(), releasedBy: null, releasedAt: null,
      plannedYields: [], yields: []
    }) });
    const response = await request(app).post('/api/inventory-entries').send({
      warehouseId, productId, qtyBoxes: 10, packing: 6, batchNo: 'AY-2026-001', reference: 'BATCH-LINK-TEST'
    });
    expect(response.status).toBe(201);
    expect(response.body.productionBatchId).toBe(batchId);
    expect(response.body.marketReleased).toBe(false);
    expect(response.body.marketReleasedAt).toBeNull();
  });

  test('post-release receipts inherit the parent batch release evidence', async () => {
    const releasedAt = new Date('2026-12-05T10:00:00.000Z');
    BatchProduction.findOne.mockReturnValue({ session: jest.fn().mockResolvedValue({
      _id: batchId, productId, status: 'completed', qcStatus: 'approved',
      qcApprovedByUser: 'qa-user', qcApprovedAt: new Date(), releasedBy: userId, releasedAt,
      plannedYields: [], yields: []
    }) });
    const response = await request(app).post('/api/inventory-entries').send({
      warehouseId, productId, qtyBoxes: 10, packing: 6, batchNo: 'AY-2026-001', reference: 'BATCH-LINK-TEST'
    });
    expect(response.status).toBe(201);
    expect(response.body.productionBatchId).toBe(batchId);
    expect(response.body.marketReleased).toBe(true);
    expect(new Date(response.body.marketReleasedAt).toISOString()).toBe(releasedAt.toISOString());
    expect(response.body.marketReleasedBy).toBe(userId);
  });


  test('blocks any new finished-goods receipt against a recalled batch', async () => {
    BatchProduction.findOne.mockReturnValue({ session: jest.fn().mockResolvedValue({
      _id: batchId, productId, status: 'completed', qcStatus: 'approved',
      qcApprovedByUser: userId, qcApprovedAt: new Date(), releasedBy: userId, releasedAt: new Date(),
      plannedYields: [], yields: []
    }) });
    Recall.findOne.mockReturnValue({ session: jest.fn().mockResolvedValue({ _id: 'recall-1', status: 'closed' }) });
    const response = await request(app).post('/api/inventory-entries').send({
      warehouseId, productId, qtyBoxes: 5, packing: 6, batchNo: 'AY-2026-001', reference: 'BATCH-LINK-TEST'
    });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('RECALLED_BATCH_RECEIPT_BLOCKED');
    expect(InventoryEntry.findOne).not.toHaveBeenCalled();
  });

  test('rejects a receipt product that is not part of the batch yield', async () => {
    BatchProduction.findOne.mockReturnValue({ session: jest.fn().mockResolvedValue({
      _id: batchId, productId: '65a000000000000000000099', status: 'completed', plannedYields: [], yields: []
    }) });
    const response = await request(app).post('/api/inventory-entries').send({
      warehouseId, productId, qtyBoxes: 10, packing: 6, batchNo: 'AY-2026-001', reference: 'BATCH-LINK-TEST'
    });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PRODUCTION_BATCH_PRODUCT_MISMATCH');
  });
});

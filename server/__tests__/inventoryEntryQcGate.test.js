const express = require('express');
const request = require('supertest');

jest.mock('../models/InventoryEntry');
jest.mock('../models/StockLedger');
jest.mock('../models/Product');
jest.mock('../models/Warehouse');
jest.mock('../middleware/authorize', () => ({
  authorize: () => (req, res, next) => next()
}));
jest.mock('../middleware/validate', () => ({
  validate: () => (req, res, next) => next()
}));
jest.mock('../middleware/requiredIdempotency', () => (req, res, next) => next());
jest.mock('../utils/withTransaction', () => ({
  withTransaction: jest.fn()
}));
jest.mock('../utils/auditLogger', () => ({
  logAction: jest.fn()
}));
jest.mock('../utils/tenantContext', () => ({
  getFirmId: jest.fn(() => 'firm-1')
}));
jest.mock('../services/productStockService', () => ({
  applyProductStockDelta: jest.fn(async () => ({ conflict: false }))
}));

const InventoryEntry = require('../models/InventoryEntry');
const StockLedger = require('../models/StockLedger');
const { withTransaction } = require('../utils/withTransaction');
const router = require('../routes/inventory/inventory-entries');

describe('Manual finished-goods receipt QC gate', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/inventory-entries', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    withTransaction.mockImplementation(callback => callback({}));
  });

  test.each(['approved', 'rejected'])(
    'rejects caller-supplied %s disposition before any stock transaction',
    async qcStatus => {
      const response = await request(app)
        .post('/api/inventory-entries')
        .send({
          warehouseId: '507f1f77bcf86cd799439011',
          warehouseName: 'Finished Goods',
          productId: '507f1f77bcf86cd799439012',
          qtyBoxes: 10,
          packing: 1,
          batchNo: 'MANUAL-RECEIPT-01',
          qcStatus
        });

      expect(response.status).toBe(409);
      expect(response.body.code).toBe('INVENTORY_RECEIPT_QC_RELEASE_REQUIRED');
      expect(withTransaction).not.toHaveBeenCalled();
      expect(InventoryEntry.findOne).not.toHaveBeenCalled();
    }
  );
});


describe('Inventory entry metadata identity protection', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/inventory-entries', router);
  });

  test('does not allow batch number changes through metadata PATCH', async () => {
    const response = await request(app)
      .patch('/api/inventory-entries/507f1f77bcf86cd799439013')
      .send({ batchNo: 'RENUMBERED-BATCH' });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('No valid fields to update');
    expect(InventoryEntry.findByIdAndUpdate).not.toHaveBeenCalled();
  });
});

describe('manual stock writes need a source and a reason', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.user = { id: 'actor-1', name: 'Session User' }; next(); });
    app.use('/api/inventory-entries', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    withTransaction.mockImplementation(callback => callback({}));
  });

  test('a receipt with no reference and no note is refused before any stock moves', async () => {
    const response = await request(app).post('/api/inventory-entries').send({
      warehouseId: '507f1f77bcf86cd799439011',
      productId: '507f1f77bcf86cd799439012',
      qtyBoxes: 5,
    });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVENTORY_RECEIPT_SOURCE_REQUIRED');
    expect(withTransaction).not.toHaveBeenCalled();
  });

  test('a note too short to say anything is not a source', async () => {
    const response = await request(app).post('/api/inventory-entries').send({
      warehouseId: '507f1f77bcf86cd799439011',
      productId: '507f1f77bcf86cd799439012',
      qtyBoxes: 5,
      note: 'stock',
    });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVENTORY_RECEIPT_SOURCE_REQUIRED');
    expect(withTransaction).not.toHaveBeenCalled();
  });

  test('an adjustment with no reason is refused before any stock moves', async () => {
    const response = await request(app)
      .put('/api/inventory-entries/507f1f77bcf86cd799439013')
      .send({ qtyBoxes: 3 });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVENTORY_ADJUSTMENT_REASON_REQUIRED');
    expect(withTransaction).not.toHaveBeenCalled();
  });

  test('an adjustment records the reason, the quantity and the signed-in actor', async () => {
    const entry = {
      _id: '507f1f77bcf86cd799439013',
      qtyBoxes: 10,
      packing: 1,
      productId: '507f1f77bcf86cd799439012',
      warehouseId: '507f1f77bcf86cd799439011',
      warehouseName: 'Main',
      save: jest.fn(async () => {}),
    };
    InventoryEntry.findById.mockReturnValue({ session: async () => entry });
    StockLedger.create.mockResolvedValue([{}]);

    const response = await request(app)
      .put('/api/inventory-entries/507f1f77bcf86cd799439013')
      .send({ qtyBoxes: 7, note: 'four boxes returned from the Kanpur depot' });

    expect(response.status).toBe(200);
    const [rows] = StockLedger.create.mock.calls[0];
    expect(rows[0]).toMatchObject({
      qtyBoxes: -3,
      balanceBoxes: 7,
      note: 'four boxes returned from the Kanpur depot',
      createdBy: 'Session User',
    });
  });
});

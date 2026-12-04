const request = require('supertest');
const express = require('express');
const analyticsRouter = require('../routes/analytics/analytics');
const BatchProduction = require('../models/BatchProduction');
const Product = require('../models/Product');
const RawMaterialEntry = require('../models/RawMaterialEntry');
const InventoryEntry = require('../models/InventoryEntry');
const InventorySnapshot = require('../models/InventorySnapshot');
const RolePermission = require('../models/RolePermission');

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  req.user = { id: 'test-user', role: 'admin', permissions: ['manufacturing:view'] };
  next();
});
app.use('/api/analytics', analyticsRouter);

function mockLeanFind(rows) {
  return {
    populate: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(rows),
  };
}

describe('Manufacturing dashboard date range', () => {
  beforeEach(() => {
    jest.spyOn(RolePermission, 'getEffectivePermissions').mockResolvedValue({ permissions: ['*'] });
  });

  afterEach(() => jest.restoreAllMocks());

  it('rejects an incomplete date range before querying manufacturing records', async () => {
    const countSpy = jest.spyOn(BatchProduction, 'countDocuments');

    const response = await request(app)
      .get('/api/analytics/manufacturing?from=2026-12-01T00%3A00%3A00.000Z');

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVALID_DATE_RANGE');
    expect(countSpy).not.toHaveBeenCalled();
  });

  it('rejects invalid or reversed date bounds before querying manufacturing records', async () => {
    const countSpy = jest.spyOn(BatchProduction, 'countDocuments');

    const invalid = await request(app).get('/api/analytics/manufacturing?from=not-a-date&to=2026-12-04');
    const reversed = await request(app).get('/api/analytics/manufacturing?from=2026-12-05&to=2026-12-04');

    expect(invalid.status).toBe(400);
    expect(reversed.status).toBe(400);
    expect(invalid.body.code).toBe('INVALID_DATE_RANGE');
    expect(reversed.body.code).toBe('INVALID_DATE_RANGE');
    expect(countSpy).not.toHaveBeenCalled();
  });

  it('applies one start-date cohort to batch counts, yield, waste and timeline while keeping stock valuation current', async () => {
    const from = '2026-12-01T00:00:00.000Z';
    const to = '2026-12-04T19:00:00.000Z';
    const batchFilter = { startDate: { $gte: new Date(from), $lte: new Date(to) } };

    jest.spyOn(BatchProduction, 'countDocuments')
      .mockResolvedValueOnce(8)
      .mockResolvedValueOnce(4)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(1);
    jest.spyOn(BatchProduction, 'find')
      .mockReturnValueOnce(mockLeanFind([{ batchNo: 'B-1', plannedQty: 100, actualYieldQty: 95, productId: { name: 'Test product' } }]))
      .mockReturnValueOnce(mockLeanFind([{ _id: 'batch-id', batchNo: 'B-1', productId: { name: 'Test product', sku: 'SKU-1' }, startDate: new Date(from), status: 'completed' }]));
    jest.spyOn(BatchProduction, 'aggregate')
      .mockResolvedValueOnce([{ total: 95 }])
      .mockResolvedValueOnce([{ total: 5 }])
      .mockResolvedValueOnce([{ productId: 'product-1', productName: 'Test product', sku: 'SKU-1', batchCount: 8, completedCount: 4, totalYield: 95, totalWaste: 5 }])
      .mockResolvedValueOnce([{ manufacturingUnitId: 'unit-1', manufacturingUnitName: 'Unit A', batchCount: 8, completedCount: 4, totalYield: 95 }])
      .mockResolvedValueOnce([{ status: 'approved', batchCount: 4 }, { status: 'pending', batchCount: 4 }]);
    jest.spyOn(RawMaterialEntry, 'find').mockReturnValue({ lean: jest.fn().mockResolvedValue([{ qty: 2, purchaseRate: 10 }]) });
    jest.spyOn(InventoryEntry, 'find').mockReturnValue({ lean: jest.fn().mockResolvedValue([{ qtyBoxes: 3, purchaseRate: 20 }]) });
    jest.spyOn(InventorySnapshot, 'updateOne').mockResolvedValue({ acknowledged: true });

    const response = await request(app)
      .get(`/api/analytics/manufacturing?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);

    expect(response.status).toBe(200);
    expect(response.body.batchesCount).toEqual({ total: 8, completed: 4, rejected: 1, inProgress: 2, qcHold: 1 });
    expect(response.body.yieldStats).toEqual({ totalYield: 95, totalWaste: 5 });
    expect(response.body.productSummary).toEqual([{ productId: 'product-1', productName: 'Test product', sku: 'SKU-1', batchCount: 8, completedCount: 4, totalYield: 95, totalWaste: 5 }]);
    expect(response.body.teamSummary).toEqual([{ manufacturingUnitId: 'unit-1', manufacturingUnitName: 'Unit A', batchCount: 8, completedCount: 4, totalYield: 95 }]);
    expect(response.body.qcSummary).toEqual({ pending: 4, pendingQaReview: 0, approved: 4, rejected: 0 });
    expect(response.body.netRawMaterialValue).toBe(20);
    expect(response.body.netFinishedGoodsValue).toBe(60);
    expect(BatchProduction.countDocuments).toHaveBeenNthCalledWith(1, batchFilter);
    expect(BatchProduction.countDocuments).toHaveBeenNthCalledWith(2, { ...batchFilter, status: 'completed' });
    expect(BatchProduction.countDocuments).toHaveBeenNthCalledWith(3, { ...batchFilter, status: 'rejected' });
    expect(BatchProduction.countDocuments).toHaveBeenNthCalledWith(4, { ...batchFilter, status: 'in_progress' });
    expect(BatchProduction.countDocuments).toHaveBeenNthCalledWith(5, { ...batchFilter, status: 'qc_hold' });
    expect(BatchProduction.find).toHaveBeenNthCalledWith(1, { ...batchFilter, status: 'completed' });
    expect(BatchProduction.find).toHaveBeenNthCalledWith(2, batchFilter);
    expect(BatchProduction.aggregate).toHaveBeenNthCalledWith(1, [
      { $match: { ...batchFilter, status: 'completed' } },
      { $group: { _id: null, total: { $sum: '$actualYieldQty' } } },
    ]);
    expect(BatchProduction.aggregate).toHaveBeenNthCalledWith(2, [
      { $match: batchFilter },
      { $group: { _id: null, total: { $sum: '$wasteQty' } } },
    ]);
    expect(BatchProduction.aggregate).toHaveBeenNthCalledWith(3, expect.arrayContaining([
      { $match: batchFilter },
      expect.objectContaining({ $group: expect.objectContaining({ batchCount: { $sum: 1 } }) }),
      { $lookup: { from: Product.collection.name, localField: '_id', foreignField: '_id', as: 'product' } },
    ]));
    expect(BatchProduction.aggregate).toHaveBeenNthCalledWith(4, expect.arrayContaining([
      { $match: batchFilter },
      expect.objectContaining({ $group: expect.objectContaining({ batchCount: { $sum: 1 } }) }),
    ]));
    expect(BatchProduction.aggregate).toHaveBeenNthCalledWith(5, [
      { $match: batchFilter },
      { $group: { _id: { $ifNull: ['$qcStatus', 'pending'] }, batchCount: { $sum: 1 } } },
      { $project: { _id: 0, status: '$_id', batchCount: 1 } },
      { $sort: { status: 1 } },
    ]);
  });
});

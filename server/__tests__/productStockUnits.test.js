const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Product = require('../models/Product');
const InventoryEntry = require('../models/InventoryEntry');
const { applyProductStockDelta, lowStockProducts } = require('../services/productStockService');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([Product.deleteMany({}), InventoryEntry.deleteMany({})]);
});

describe('the cache moves in pieces', () => {
  test('receiving two boxes of ten adds twenty, not two', async () => {
    const product = await asFirm(() => Product.create({ name: 'Chyawanprash', sku: 'CHY-1', packing: 10, stockLevel: 0 }));
    await asFirm(() => applyProductStockDelta({ productId: product._id, boxes: 2, packing: 10 }));
    expect((await asFirm(() => Product.findById(product._id).lean())).stockLevel).toBe(20);
  });

  test('dispatching one box of ten removes ten', async () => {
    const product = await asFirm(() => Product.create({ name: 'Chyawanprash', sku: 'CHY-1', packing: 10, stockLevel: 40 }));
    const result = await asFirm(() => applyProductStockDelta({ productId: product._id, boxes: -1, packing: 10 }));
    expect(result.baseDelta).toBe(-10);
    expect((await asFirm(() => Product.findById(product._id).lean())).stockLevel).toBe(30);
  });

  test('a dispatch larger than the cache holds is a conflict, not a negative stock figure', async () => {
    const product = await asFirm(() => Product.create({ name: 'Chyawanprash', sku: 'CHY-1', packing: 10, stockLevel: 5 }));
    const result = await asFirm(() => applyProductStockDelta({ productId: product._id, boxes: -1, packing: 10 }));
    expect(result.conflict).toBe(true);
    expect((await asFirm(() => Product.findById(product._id).lean())).stockLevel).toBe(5);
  });

  test('a lot with no packing size leaves the cache alone rather than writing a guess', async () => {
    const product = await asFirm(() => Product.create({ name: 'Chyawanprash', sku: 'CHY-1', packing: 10, stockLevel: 12 }));
    const result = await asFirm(() => applyProductStockDelta({ productId: product._id, boxes: 3, packing: 0 }));
    expect(result.applied).toBe(false);
    expect(result.reason).toBe('unknown packing');
    expect((await asFirm(() => Product.findById(product._id).lean())).stockLevel).toBe(12);
  });

  test('a zero delta writes nothing', async () => {
    const product = await asFirm(() => Product.create({ name: 'Chyawanprash', sku: 'CHY-1', packing: 10, stockLevel: 7 }));
    const result = await asFirm(() => applyProductStockDelta({ productId: product._id, boxes: 0, packing: 10 }));
    expect(result.applied).toBe(false);
    expect(result.reason).toBe('no change');
  });
});

describe('low stock is decided in pieces, like minReorder', () => {
  test('one box of ten against a minimum of five is not low, though one box is', async () => {
    const product = await asFirm(() => Product.create({ name: 'Chyawanprash', sku: 'CHY-1', packing: 10, stockLevel: 10, minReorder: 5 }));
    await asFirm(() => InventoryEntry.create({
      warehouseId: new mongoose.Types.ObjectId(), warehouseName: 'Main', productId: product._id,
      packing: 10, qtyBoxes: 1, baseQty: 10, qcStatus: 'approved', marketReleased: true, batchNo: 'B-1',
    }));

    expect(await asFirm(() => lowStockProducts())).toEqual([]);
  });

  test('a stale cache does not decide it: the lots do', async () => {
    // The cache claims a hundred; the lots hold four pieces against a minimum of five.
    const product = await asFirm(() => Product.create({ name: 'Chyawanprash', sku: 'CHY-1', packing: 10, stockLevel: 100, minReorder: 5 }));
    await asFirm(() => InventoryEntry.create({
      warehouseId: new mongoose.Types.ObjectId(), warehouseName: 'Main', productId: product._id,
      packing: 10, qtyBoxes: 1, baseQty: 4, qcStatus: 'approved', marketReleased: true, batchNo: 'B-1',
    }));

    const low = await asFirm(() => lowStockProducts());
    expect(low.map((row) => row.name)).toEqual(['Chyawanprash']);
    expect(low[0].stockLevel).toBe(4);
  });

  test('stock not yet released to market does not count towards the reorder point', async () => {
    const product = await asFirm(() => Product.create({ name: 'Chyawanprash', sku: 'CHY-1', packing: 10, stockLevel: 0, minReorder: 5 }));
    await asFirm(() => InventoryEntry.create({
      warehouseId: new mongoose.Types.ObjectId(), warehouseName: 'Main', productId: product._id,
      packing: 10, qtyBoxes: 3, baseQty: 30, qcStatus: 'approved', marketReleased: false, batchNo: 'B-1',
    }));

    const low = await asFirm(() => lowStockProducts());
    expect(low.map((row) => row.name)).toEqual(['Chyawanprash']);
  });
});

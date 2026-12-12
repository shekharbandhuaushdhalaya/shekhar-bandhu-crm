jest.mock('../models/MrSampleBag', () => {
  const Model = jest.fn(function (data) {
    Object.assign(this, data);
    this.save = jest.fn().mockResolvedValue(true);
  });
  Model.find = jest.fn();
  return Model;
});
jest.mock('../models/Product', () => ({ find: jest.fn() }));
jest.mock('../models/InventoryEntry', () => ({ find: jest.fn() }));
jest.mock('../models/Warehouse', () => ({ findOne: jest.fn() }));
jest.mock('../models/StockLedger', () => ({ create: jest.fn() }));
jest.mock('../utils/withTransaction', () => ({
  withTransaction: jest.fn(callback => callback({ id: 'mr-issue-batch-session' }))
}));

const MrSampleBag = require('../models/MrSampleBag');
const Product = require('../models/Product');
const InventoryEntry = require('../models/InventoryEntry');
const Warehouse = require('../models/Warehouse');
const StockLedger = require('../models/StockLedger');
const { issueSamplesToMr } = require('../services/mrSampleInventoryService');

const MR_ID = '507f1f77bcf86cd799439011';
const PRODUCT_ID = '507f1f77bcf86cd799439012';
const WAREHOUSE_ID = '507f1f77bcf86cd799439013';
const ENTRY_ID = '507f1f77bcf86cd799439014';
const session = { id: 'mr-issue-batch-session' };

function makeProduct({ stockLevel = 10 } = {}) {
  return {
    _id: PRODUCT_ID,
    name: 'Sample Product',
    stockLevel,
    save: jest.fn().mockResolvedValue(true)
  };
}

function makeEntry({ batchNo = 'BATCH-A', qtyBoxes = 5, id = ENTRY_ID } = {}) {
  return {
    _id: id,
    productId: PRODUCT_ID,
    warehouseId: WAREHOUSE_ID,
    batchNo,
    qtyBoxes,
    packing: 10,
    expiryDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    marketReleased: true,
    purchaseRate: 2,
    purchaseRateBasis: 'per_box',
    save: jest.fn().mockResolvedValue(true)
  };
}

function setup({ products, entries, bags = [] }) {
  const warehouse = { _id: WAREHOUSE_ID, name: 'Main Warehouse' };
  Warehouse.findOne.mockReturnValue({ session: jest.fn().mockResolvedValue(warehouse) });
  Product.find.mockReturnValue({ session: jest.fn().mockResolvedValue(products) });
  InventoryEntry.find.mockReturnValue({
    session: jest.fn().mockReturnValue({
      sort: jest.fn().mockResolvedValue(entries)
    })
  });
  MrSampleBag.find.mockReturnValue({ session: jest.fn().mockResolvedValue(bags) });
  StockLedger.create.mockResolvedValue([]);
  return warehouse;
}

describe('MR sample issuance read batching', () => {
  beforeEach(() => jest.clearAllMocks());

  test('batches product, warehouse-lot and field-bag reads while duplicate lines share live documents', async () => {
    const product = makeProduct();
    const entry = makeEntry();
    setup({ products: [product], entries: [entry] });

    const result = await issueSamplesToMr({
      mrId: MR_ID,
      warehouseId: WAREHOUSE_ID,
      actorName: 'Field Operator',
      items: [
        { productId: PRODUCT_ID, batchNo: 'BATCH-A', qty: 2 },
        { productId: PRODUCT_ID, batchNo: 'BATCH-A', qty: 2 }
      ]
    });

    expect(Product.find).toHaveBeenCalledTimes(1);
    expect(Product.find).toHaveBeenCalledWith({ _id: { $in: [PRODUCT_ID] } });
    expect(InventoryEntry.find).toHaveBeenCalledTimes(1);
    expect(InventoryEntry.find.mock.calls[0][0]).toEqual(expect.objectContaining({
      warehouseId: WAREHOUSE_ID,
      qcStatus: 'approved',
      marketReleased: true,
      qtyBoxes: { $gt: 0 },
      expiryDate: { $gte: expect.any(Date) },
      $or: [{ productId: { $eq: PRODUCT_ID }, batchNo: { $eq: 'BATCH-A' } }]
    }));
    expect(MrSampleBag.find).toHaveBeenCalledTimes(1);
    expect(MrSampleBag.find.mock.calls[0][0].$or).toEqual([
      { productId: { $eq: PRODUCT_ID }, batchNo: { $eq: 'BATCH-A' } }
    ]);
    expect(product.stockLevel).toBe(6);
    expect(product.save).toHaveBeenCalledTimes(2);
    expect(entry.qtyBoxes).toBe(1);
    expect(entry.save).toHaveBeenCalledTimes(2);
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toBe(result.items[1]);
    expect(result.items[0].qty).toBe(4);
    expect(result.items[0].sourceAllocations).toEqual([
      expect.objectContaining({ sourceInventoryEntryId: ENTRY_ID, qty: 4, batchNo: 'BATCH-A' })
    ]);
    expect(result.items[0].save).toHaveBeenCalledTimes(2);
    expect(StockLedger.create).toHaveBeenCalledTimes(2);
    expect(StockLedger.create).toHaveBeenNthCalledWith(1, [expect.objectContaining({ qtyBoxes: -2 })], { session });
    expect(StockLedger.create).toHaveBeenNthCalledWith(2, [expect.objectContaining({ qtyBoxes: -2 })], { session });
  });

  test('keeps batch-specific requests isolated while loading all requested scopes together', async () => {
    const product = makeProduct();
    const requested = makeEntry({ batchNo: 'REQUESTED', qtyBoxes: 3 });
    const unrelated = makeEntry({ batchNo: 'UNRELATED', qtyBoxes: 8, id: '507f1f77bcf86cd799439015' });
    setup({ products: [product], entries: [requested, unrelated] });

    const result = await issueSamplesToMr({
      mrId: MR_ID,
      warehouseId: WAREHOUSE_ID,
      items: [{ productId: PRODUCT_ID, batchNo: 'REQUESTED', qty: 2 }]
    });

    expect(InventoryEntry.find).toHaveBeenCalledTimes(1);
    expect(requested.qtyBoxes).toBe(1);
    expect(unrelated.qtyBoxes).toBe(8);
    expect(unrelated.save).not.toHaveBeenCalled();
    expect(result.items[0].batchNo).toBe('REQUESTED');
  });

  test('does not issue a bag read when no eligible warehouse lot was loaded', async () => {
    const product = makeProduct();
    setup({ products: [product], entries: [] });

    await expect(issueSamplesToMr({
      mrId: MR_ID,
      warehouseId: WAREHOUSE_ID,
      items: [{ productId: PRODUCT_ID, qty: 1 }]
    })).rejects.toMatchObject({ code: 'INSUFFICIENT_SAMPLE_STOCK' });

    expect(MrSampleBag.find).not.toHaveBeenCalled();
    expect(product.save).not.toHaveBeenCalled();
    expect(StockLedger.create).not.toHaveBeenCalled();
  });
});

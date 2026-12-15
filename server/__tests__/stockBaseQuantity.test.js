const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const InventoryEntry = require('../models/InventoryEntry');
const StockLedger = require('../models/StockLedger');
const stockQuantity = require('../services/stockQuantityService');
const backfill = require('../migrations/0002-backfill-stock-base-qty');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);

const warehouseId = new mongoose.Types.ObjectId();
const productId = new mongoose.Types.ObjectId();

function entry(overrides = {}) {
  return {
    warehouseId,
    warehouseName: 'Main store',
    productId,
    packing: 12,
    qtyBoxes: 5,
    ...overrides,
  };
}

function ledger(overrides = {}) {
  return {
    warehouseId,
    warehouseName: 'Main store',
    productId,
    type: 'IN',
    qtyBoxes: 5,
    balanceBoxes: 5,
    packing: 12,
    ...overrides,
  };
}

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([
    InventoryEntry.deleteMany({}),
    StockLedger.deleteMany({}),
    mongoose.connection.db.collection('migrationreview').deleteMany({}),
  ]);
});

describe('base quantity of a stock row', () => {
  test('multiplies boxes by packing when baseQty is absent', () => {
    expect(stockQuantity.baseQtyOf({ qtyBoxes: 3, packing: 10 })).toBe(30);
  });

  test('prefers a stored baseQty over recomputing', () => {
    expect(stockQuantity.baseQtyOf({ qtyBoxes: 3, packing: 10, baseQty: 31 })).toBe(31);
  });

  test('a zero quantity is zero, not ambiguous', () => {
    expect(stockQuantity.baseQtyOf({ qtyBoxes: 0, packing: 0 })).toBe(0);
    expect(stockQuantity.isAmbiguous({ qtyBoxes: 0, packing: 0 })).toBe(false);
  });

  test('boxes with no packing size is ambiguous and must not be guessed', () => {
    expect(stockQuantity.baseQtyOf({ qtyBoxes: 4, packing: 0 })).toBeNull();
    expect(stockQuantity.isAmbiguous({ qtyBoxes: 4, packing: 0 })).toBe(true);
  });

  test('a ledger balance converts with its own packing size', () => {
    expect(stockQuantity.balanceBaseQtyOf({ balanceBoxes: 4, packing: 12 })).toBe(48);
    expect(stockQuantity.balanceBaseQtyOf({ balanceBoxes: 4, packing: 12, balanceBaseQty: 50 })).toBe(50);
  });
});

describe('writes derive the base quantity', () => {
  test('a new entry gets baseQty without any caller change', async () => {
    const saved = await asFirm(() => InventoryEntry.create(entry({ qtyBoxes: 3, packing: 12 })));
    expect(saved.baseQty).toBe(36);
    expect(saved.entryUom).toBe('box');
  });

  test('a new ledger row gets both the movement and the running balance', async () => {
    const saved = await asFirm(() => StockLedger.create(ledger({ qtyBoxes: 2, balanceBoxes: 9, packing: 12 })));
    expect(saved.baseQty).toBe(24);
    expect(saved.balanceBaseQty).toBe(108);
  });

  test('insertMany derives too, because the challan path writes that way', async () => {
    const rows = await asFirm(() => StockLedger.insertMany([
      ledger({ qtyBoxes: 1, balanceBoxes: 1, packing: 10 }),
      ledger({ qtyBoxes: 2, balanceBoxes: 3, packing: 10, batchNo: 'B2' }),
    ]));
    expect(rows.map((row) => row.baseQty)).toEqual([10, 20]);
    expect(rows.map((row) => row.balanceBaseQty)).toEqual([10, 30]);
  });

  test('an explicit baseQty is never overwritten', async () => {
    const saved = await asFirm(() => InventoryEntry.create(entry({ qtyBoxes: 3, packing: 12, baseQty: 40 })));
    expect(saved.baseQty).toBe(40);
  });

  test('an unconvertible write is stored without a baseQty rather than a wrong one', async () => {
    const saved = await asFirm(() => InventoryEntry.create(entry({ qtyBoxes: 3, packing: 0 })));
    expect(saved.baseQty).toBeUndefined();
  });
});

describe('backfill migration', () => {
  test('fills baseQty on entries and ledger rows', async () => {
    await asFirm(() => InventoryEntry.create(entry()));
    await asFirm(() => StockLedger.create(ledger()));

    await backfill.up({ mongoose, log: () => {} });

    const storedEntry = await asFirm(() => InventoryEntry.findOne({}));
    const storedLedger = await asFirm(() => StockLedger.findOne({}));
    expect(storedEntry.baseQty).toBe(60);
    expect(storedLedger.baseQty).toBe(60);
    expect(storedLedger.balanceBaseQty).toBe(60);
  });

  test('parks an unconvertible row instead of inventing a number', async () => {
    await asFirm(() => InventoryEntry.create(entry({ packing: 0, qtyBoxes: 7 })));

    await backfill.up({ mongoose, log: () => {} });

    const storedEntry = await asFirm(() => InventoryEntry.findOne({}));
    expect(storedEntry.baseQty).toBeUndefined();
    const parked = await mongoose.connection.db.collection('migrationreview').find({}).toArray();
    expect(parked).toHaveLength(1);
    expect(parked[0].qtyBoxes).toBe(7);
  });

  test('a second run changes nothing', async () => {
    await asFirm(() => InventoryEntry.create(entry()));
    await backfill.up({ mongoose, log: () => {} });
    const first = await asFirm(() => InventoryEntry.findOne({}));

    await asFirm(() => InventoryEntry.updateOne({ _id: first._id }, { $set: { baseQty: 999 } }));
    await backfill.up({ mongoose, log: () => {} });

    const second = await asFirm(() => InventoryEntry.findOne({}));
    expect(second.baseQty).toBe(999);
  });

  test('leaves a zero-quantity row at zero rather than parking it', async () => {
    await asFirm(() => InventoryEntry.create(entry({ packing: 0, qtyBoxes: 0 })));
    await backfill.up({ mongoose, log: () => {} });
    const stored = await asFirm(() => InventoryEntry.findOne({}));
    expect(stored.baseQty).toBe(0);
    expect(await mongoose.connection.db.collection('migrationreview').countDocuments()).toBe(0);
  });
});

describe('reconciliation between stock slots and the ledger', () => {
  test('consistent stock reconciles to zero drift', async () => {
    await asFirm(() => InventoryEntry.create(entry({ qtyBoxes: 5, packing: 12 })));
    await asFirm(() => InventoryEntry.create(entry({ qtyBoxes: 2, packing: 12, batchNo: 'B2' })));
    await asFirm(() => StockLedger.create(ledger({ qtyBoxes: 7, balanceBoxes: 7, packing: 12 })));

    const result = await asFirm(() => stockQuantity.reconcile({ productId, warehouseId }));
    expect(result.entryBaseQty).toBe(84);
    expect(result.ledgerBaseQty).toBe(84);
    expect(result.drift).toBe(0);
  });

  test('a movement written on one side only is reported as drift', async () => {
    await asFirm(() => InventoryEntry.create(entry({ qtyBoxes: 5, packing: 12 })));
    await asFirm(() => StockLedger.create(ledger({ qtyBoxes: 3, balanceBoxes: 3, packing: 12 })));

    const result = await asFirm(() => stockQuantity.reconcile({ productId, warehouseId }));
    expect(result.drift).toBe(24);
  });

  test('ambiguous entries are counted, not silently treated as zero', async () => {
    await asFirm(() => InventoryEntry.create(entry({ qtyBoxes: 4, packing: 0 })));
    const result = await asFirm(() => stockQuantity.reconcile({ productId, warehouseId }));
    expect(result.ambiguousEntries).toBe(1);
  });
});

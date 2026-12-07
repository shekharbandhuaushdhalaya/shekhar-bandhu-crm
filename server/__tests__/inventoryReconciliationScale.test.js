const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Firm = require('../models/Firm');
const InventoryEntry = require('../models/InventoryEntry');
const StockLedger = require('../models/StockLedger');
const RawMaterialEntry = require('../models/RawMaterialEntry');
const { runWithTenant } = require('../utils/tenantContext');
const { reconcileInventory } = require('../utils/inventoryReconciliation');

let mongoServer;

describe('bounded tenant-scoped inventory reconciliation', () => {
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  }, 60000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
  });

  test('compares the union of stored and ledger-only slots without leaking another firm', async () => {
    const [firmA, firmB] = await Firm.create([
      { name: 'Reconciliation Firm A' },
      { name: 'Reconciliation Firm B' }
    ]);
    const warehouseA = new mongoose.Types.ObjectId();
    const productMatched = new mongoose.Types.ObjectId();
    const productStoredOnly = new mongoose.Types.ObjectId();
    const productLedgerOnly = new mongoose.Types.ObjectId();

    await runWithTenant({ firmId: firmA._id }, async () => {
      await InventoryEntry.create([
        {
          warehouseId: warehouseA, warehouseName: 'A Warehouse', productId: productMatched,
          qtyBoxes: 5, packing: 10, batchNo: 'MATCH-001'
        },
        {
          warehouseId: warehouseA, warehouseName: 'A Warehouse', productId: productStoredOnly,
          qtyBoxes: 4, packing: 10, batchNo: 'STORED-ONLY'
        }
      ]);
      await StockLedger.create([
        {
          warehouseId: warehouseA, warehouseName: 'A Warehouse', productId: productMatched,
          type: 'IN', qtyBoxes: 5, balanceBoxes: 5, packing: 10, batchNo: 'MATCH-001'
        },
        {
          warehouseId: warehouseA, warehouseName: 'A Warehouse', productId: productLedgerOnly,
          type: 'IN', qtyBoxes: 2, balanceBoxes: 2, packing: 10, batchNo: 'LEDGER-ONLY'
        }
      ]);
      await RawMaterialEntry.create({
        rawMaterialId: new mongoose.Types.ObjectId(), warehouseId: warehouseA,
        warehouseName: 'A Warehouse', batchNo: 'RAW-ONLY', purchaseRate: 1, qty: 3
      });
    });

    await runWithTenant({ firmId: firmB._id }, () => InventoryEntry.create({
      warehouseId: new mongoose.Types.ObjectId(), warehouseName: 'B Warehouse',
      productId: new mongoose.Types.ObjectId(), qtyBoxes: 99, packing: 10, batchNo: 'OTHER-FIRM'
    }));

    const report = await runWithTenant(
      { firmId: firmA._id },
      () => reconcileInventory({ limit: 10 })
    );

    expect(report.complete).toBe(true);
    expect(report.ok).toBe(false);
    expect(report.checkedInventorySlots).toBe(3);
    expect(report.checkedLedgerRows).toBe(2);
    expect(report.discrepancies).toHaveLength(2);
    expect(report.discrepancies.map((row) => row.batchNo).sort())
      .toEqual(['LEDGER-ONLY', 'STORED-ONLY']);
    expect(report.rawMaterialDiscrepancies).toHaveLength(1);
    expect(report.rawMaterialDiscrepancies[0].batchNo).toBe('RAW-ONLY');
    expect(JSON.stringify(report)).not.toContain('OTHER-FIRM');
  });

  test('marks a capped discrepancy report incomplete instead of reporting a clean result', async () => {
    const firm = await Firm.create({ name: 'Capped Reconciliation Firm' });
    await runWithTenant({ firmId: firm._id }, () => InventoryEntry.create([
      {
        warehouseId: new mongoose.Types.ObjectId(), warehouseName: 'Warehouse',
        productId: new mongoose.Types.ObjectId(), qtyBoxes: 2, packing: 1, batchNo: 'DIFF-1'
      },
      {
        warehouseId: new mongoose.Types.ObjectId(), warehouseName: 'Warehouse',
        productId: new mongoose.Types.ObjectId(), qtyBoxes: 3, packing: 1, batchNo: 'DIFF-2'
      }
    ]));

    const report = await runWithTenant(
      { firmId: firm._id },
      () => reconcileInventory({ limit: 1 })
    );

    expect(report.complete).toBe(false);
    expect(report.truncated).toBe(true);
    expect(report.ok).toBe(false);
    expect(report.discrepancyCounts.inventory).toBe(2);
    expect(report.discrepancies).toHaveLength(1);
  });

  test('refuses to reconcile outside a firm context', async () => {
    await expect(runWithTenant({}, () => reconcileInventory()))
      .rejects.toMatchObject({ status: 403 });
  });
});

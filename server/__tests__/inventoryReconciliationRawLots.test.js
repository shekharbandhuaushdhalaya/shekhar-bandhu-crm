const InventoryEntry = require('../models/InventoryEntry');
const StockLedger = require('../models/StockLedger');
const Challan = require('../models/Challan');
const RawMaterialEntry = require('../models/RawMaterialEntry');
const RawMaterialLedger = require('../models/RawMaterialLedger');
const { runWithTenant } = require('../utils/tenantContext');
const { reconcileInventory } = require('../utils/inventoryReconciliation');

jest.mock('../models/InventoryEntry');
jest.mock('../models/StockLedger');
jest.mock('../models/Challan');
jest.mock('../models/RawMaterialEntry');
jest.mock('../models/RawMaterialLedger');

const FIRM_ID = '507f1f77bcf86cd799439099';

function aggregate(value) {
  const result = { option: jest.fn().mockReturnThis(), exec: jest.fn().mockResolvedValue(value) };
  return result;
}

function query(value) {
  return {
    select: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(value)
  };
}

function withFirm(callback) {
  return runWithTenant({ firmId: FIRM_ID }, callback);
}

describe('inventory reconciliation raw-material coverage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    InventoryEntry.aggregate.mockReturnValue(aggregate([]));
    RawMaterialEntry.aggregate.mockReturnValue(aggregate([{
      discrepancies: [], discrepancyCount: [], slotCount: []
    }]));
    StockLedger.countDocuments.mockResolvedValue(0);
    RawMaterialLedger.countDocuments.mockResolvedValue(0);
    Challan.countDocuments.mockResolvedValue(0);
    Challan.find.mockReturnValue(query([]));
    StockLedger.distinct.mockResolvedValue([]);
    StockLedger.collection = { name: 'stockledgers' };
    RawMaterialLedger.collection = { name: 'rawmaterialledgers' };
  });

  test('rejects operator-shaped identifiers before issuing database queries', async () => {
    await expect(reconcileInventory({ warehouseId: { $ne: null } })).rejects.toMatchObject({
      name: 'TypeError', status: 400
    });
    expect(InventoryEntry.aggregate).not.toHaveBeenCalled();
    expect(StockLedger.countDocuments).not.toHaveBeenCalled();
  });

  test('rejects malformed identifier strings before issuing database queries', async () => {
    await expect(reconcileInventory({ productId: 'not-an-object-id' })).rejects.toMatchObject({
      name: 'TypeError', status: 400
    });
    expect(InventoryEntry.aggregate).not.toHaveBeenCalled();
  });

  test('requires a firm context before querying tenant data', async () => {
    await expect(reconcileInventory()).rejects.toMatchObject({ status: 403 });
    expect(InventoryEntry.aggregate).not.toHaveBeenCalled();
    expect(RawMaterialEntry.aggregate).not.toHaveBeenCalled();
  });

  test('flags stored raw-material lots with no ledger rows', async () => {
    RawMaterialEntry.aggregate.mockReturnValue(aggregate([{
      discrepancies: [{
        rawMaterialId: 'material-a', warehouseId: 'warehouse-a', batchNo: 'LOT-A',
        storedQty: 12, ledgerQty: 0, difference: 12
      }],
      discrepancyCount: [{ count: 1 }],
      slotCount: [{ count: 1 }]
    }]));

    const report = await withFirm(() => reconcileInventory());

    expect(report.ok).toBe(false);
    expect(report.checkedRawMaterialLots).toBe(1);
    expect(report.rawMaterialDiscrepancies).toEqual([{
      rawMaterialId: 'material-a', warehouseId: 'warehouse-a', batchNo: 'LOT-A',
      storedQty: 12, ledgerQty: 0, difference: 12
    }]);
    const pipeline = RawMaterialEntry.aggregate.mock.calls[0][0];
    // The source-side projection precedes the union; the union is stage 2.
    expect(pipeline[2].$unionWith.coll).toBe('rawmaterialledgers');
    expect(pipeline[2].$unionWith.pipeline[0].$match.firmId.toString()).toBe(FIRM_ID);
  });

  test('flags ledger-only raw-material lots and preserves matched lots', async () => {
    RawMaterialEntry.aggregate.mockReturnValue(aggregate([{
      discrepancies: [{
        rawMaterialId: 'material-b', warehouseId: 'warehouse-a', batchNo: 'ORPHAN',
        storedQty: 0, ledgerQty: 3, difference: -3
      }],
      discrepancyCount: [{ count: 1 }],
      slotCount: [{ count: 2 }]
    }]));

    const report = await withFirm(() => reconcileInventory());

    expect(report.ok).toBe(false);
    expect(report.checkedRawMaterialLots).toBe(2);
    expect(report.rawMaterialDiscrepancies).toEqual([{
      rawMaterialId: 'material-b', warehouseId: 'warehouse-a', batchNo: 'ORPHAN',
      storedQty: 0, ledgerQty: 3, difference: -3
    }]);
  });
});

const InventoryEntry = require('../models/InventoryEntry');
const StockLedger = require('../models/StockLedger');
const Challan = require('../models/Challan');
const RawMaterialEntry = require('../models/RawMaterialEntry');
const RawMaterialLedger = require('../models/RawMaterialLedger');
const { reconcileInventory } = require('../utils/inventoryReconciliation');

jest.mock('../models/InventoryEntry');
jest.mock('../models/StockLedger');
jest.mock('../models/Challan');
jest.mock('../models/RawMaterialEntry');
jest.mock('../models/RawMaterialLedger');

function query(value) {
  return {
    select: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(value)
  };
}

describe('inventory reconciliation raw-material coverage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    InventoryEntry.find.mockReturnValue({ lean: jest.fn().mockResolvedValue([]) });
    StockLedger.aggregate.mockResolvedValue([]);
    StockLedger.countDocuments.mockResolvedValue(0);
    StockLedger.find.mockReturnValue(query([]));
    Challan.find.mockReturnValue(query([]));
  });

  test('rejects operator-shaped identifiers before issuing database queries', async () => {
    await expect(reconcileInventory({ warehouseId: { $ne: null } })).rejects.toMatchObject({
      name: 'TypeError',
      status: 400
    });
    expect(InventoryEntry.find).not.toHaveBeenCalled();
    expect(StockLedger.aggregate).not.toHaveBeenCalled();
    expect(StockLedger.countDocuments).not.toHaveBeenCalled();
  });

  test('rejects malformed identifier strings before issuing database queries', async () => {
    await expect(reconcileInventory({ productId: 'not-an-object-id' })).rejects.toMatchObject({
      name: 'TypeError',
      status: 400
    });
    expect(InventoryEntry.find).not.toHaveBeenCalled();
    expect(StockLedger.aggregate).not.toHaveBeenCalled();
  });

  test('flags stored raw-material lots with no ledger rows', async () => {
    RawMaterialEntry.find.mockReturnValue(query([
      { rawMaterialId: 'material-a', warehouseId: 'warehouse-a', batchNo: 'LOT-A', qty: 12 }
    ]));
    RawMaterialLedger.aggregate.mockResolvedValue([]);

    const report = await reconcileInventory();

    expect(report.ok).toBe(false);
    expect(report.checkedRawMaterialLots).toBe(1);
    expect(report.rawMaterialDiscrepancies).toEqual([{
      rawMaterialId: 'material-a',
      warehouseId: 'warehouse-a',
      batchNo: 'LOT-A',
      storedQty: 12,
      ledgerQty: 0,
      difference: 12
    }]);
  });

  test('flags ledger-only raw-material lots and preserves matched lots', async () => {
    RawMaterialEntry.find.mockReturnValue(query([
      { rawMaterialId: 'material-a', warehouseId: 'warehouse-a', batchNo: 'MATCH', qty: 7 }
    ]));
    RawMaterialLedger.aggregate.mockResolvedValue([
      { _id: { rawMaterialId: 'material-a', warehouseId: 'warehouse-a', batchNo: 'MATCH' }, qty: 7 },
      { _id: { rawMaterialId: 'material-b', warehouseId: 'warehouse-a', batchNo: 'ORPHAN' }, qty: 3 }
    ]);

    const report = await reconcileInventory();

    expect(report.ok).toBe(false);
    expect(report.checkedRawMaterialLots).toBe(2);
    expect(report.rawMaterialDiscrepancies).toEqual([{
      rawMaterialId: 'material-b',
      warehouseId: 'warehouse-a',
      batchNo: 'ORPHAN',
      storedQty: 0,
      ledgerQty: 3,
      difference: -3
    }]);
  });
});

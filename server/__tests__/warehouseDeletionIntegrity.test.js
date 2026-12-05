const fs = require('fs');
const path = require('path');

describe('warehouse deletion integrity guard', () => {
  test('checks every stock and historical document reference before deletion', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/inventory/warehouses.js'), 'utf8');
    const checksStart = route.indexOf('const warehouseReferenceChecks = [');
    const checksEnd = route.indexOf('];', checksStart);
    const referenceChecks = route.slice(checksStart, checksEnd);
    const deleteHandler = route.slice(route.indexOf("router.delete('/:id'"));

    for (const model of [
      'InventoryEntry',
      'StockLedger',
      'RawMaterialEntry',
      'RawMaterialLedger',
      'Stocktake',
      'StockTransfer',
      'Challan',
    ]) {
      expect(referenceChecks).toMatch(new RegExp(`model: ${model}\\b`));
    }
    expect(deleteHandler).toContain('warehouseReferenceChecks.map');
    expect(deleteHandler).toContain('model.countDocuments(filter(warehouse._id))');
    expect(deleteHandler).toContain("code: 'WAREHOUSE_IN_USE'");
    expect(deleteHandler).toContain('await Warehouse.deleteOne({ _id: warehouse._id })');
    expect(deleteHandler.indexOf('Promise.all(warehouseReferenceChecks'))
      .toBeLessThan(deleteHandler.indexOf('await Warehouse.deleteOne('));
    expect(deleteHandler.indexOf('blockingReferences.length'))
      .toBeLessThan(deleteHandler.indexOf('await Warehouse.deleteOne('));
  });

  test('returns not-found instead of reporting a successful deletion for an unknown warehouse', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/inventory/warehouses.js'), 'utf8');
    const deleteHandler = route.slice(route.indexOf("router.delete('/:id'"));
    expect(deleteHandler).toContain("return res.status(404).json({ error: 'Warehouse not found', code: 'WAREHOUSE_NOT_FOUND' })");
  });
});

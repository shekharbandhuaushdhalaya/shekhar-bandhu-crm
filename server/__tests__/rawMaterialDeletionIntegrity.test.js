const fs = require('fs');
const path = require('path');

describe('raw material deletion integrity guard', () => {
  test('blocks deletion while stock, purchasing, manufacturing, or compliance history references the material', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/manufacturing/rawMaterials.js'), 'utf8');
    const checksStart = route.indexOf('const rawMaterialReferenceChecks = [');
    const checksEnd = route.indexOf('];', checksStart);
    const referenceChecks = route.slice(checksStart, checksEnd);
    const deleteHandler = route.slice(route.indexOf("router.delete('/:id'"));

    for (const model of [
      'RawMaterialEntry',
      'RawMaterialLedger',
      'RawMaterialQuarantine',
      'MaterialDispensing',
      'GoodsReceivedNote',
      'SupplierReturn',
      'PurchaseOrder',
      'PurchaseRequisition',
      'BillOfMaterials',
      'BatchProduction',
      'ProductionPlan',
      'Invoice',
    ]) {
      expect(referenceChecks).toMatch(new RegExp(`model: ${model}\\b`));
    }

    expect(deleteHandler).toContain('rawMaterialReferenceChecks.map');
    expect(deleteHandler).toContain('check.model.countDocuments(check.filter)');
    expect(deleteHandler).toContain("code: 'RAW_MATERIAL_IN_USE'");
    expect(deleteHandler).toContain('await RawMaterial.deleteOne({ _id: rawMaterialId })');
    expect(deleteHandler.indexOf('Promise.all(rawMaterialReferenceChecks'))
      .toBeLessThan(deleteHandler.indexOf('await RawMaterial.deleteOne('));
    expect(deleteHandler.indexOf('blockingReferences.length'))
      .toBeLessThan(deleteHandler.indexOf('await RawMaterial.deleteOne('));
  });

  test('retains the stock-positive deletion guard', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/manufacturing/rawMaterials.js'), 'utf8');
    const deleteHandler = route.slice(route.indexOf("router.delete('/:id'"));
    expect(deleteHandler).toContain('if (currentStock > 0)');
    expect(deleteHandler).toContain('Stock must be 0 before deletion');
  });
});

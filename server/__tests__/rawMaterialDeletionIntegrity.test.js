const fs = require('fs');
const path = require('path');

describe('raw material reference integrity', () => {
  test('blocks deletion while stock, purchasing, manufacturing, or compliance history references the material', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/manufacturing/rawMaterials.js'), 'utf8');
    const checksStart = route.indexOf('const getRawMaterialReferenceChecks =');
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

    expect(route).toContain('async function findRawMaterialReferences(rawMaterialId)');
    expect(route).toContain('getRawMaterialReferenceChecks(rawMaterialId).map');
    expect(deleteHandler).toContain('findRawMaterialReferences(rawMaterialId)');
    expect(deleteHandler).toContain("code: 'RAW_MATERIAL_IN_USE'");
    expect(deleteHandler).toContain('await RawMaterial.deleteOne({ _id: rawMaterialId })');
    expect(deleteHandler.indexOf('findRawMaterialReferences(rawMaterialId)'))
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

  test('prevents changing a raw material unit when existing records depend on it', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/manufacturing/rawMaterials.js'), 'utf8');
    const updateHandler = route.slice(route.indexOf("router.put('/:id'"), route.indexOf("router.delete('/:id'"));
    expect(updateHandler).toContain('unit !== existingRM.unit');
    expect(updateHandler).toContain('findRawMaterialReferences(existingRM._id)');
    expect(updateHandler).toContain("code: 'RAW_MATERIAL_UNIT_IN_USE'");
  });
});

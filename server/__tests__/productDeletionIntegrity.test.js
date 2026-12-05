const fs = require('fs');
const path = require('path');

describe('product deletion integrity guard', () => {
  test('blocks deletion while stock, manufacturing, commercial, or compliance records reference the product', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/inventory/products.js'), 'utf8');
    const checksStart = route.indexOf('const productReferenceChecks = [');
    const checksEnd = route.indexOf('];', checksStart);
    const referenceChecks = route.slice(checksStart, checksEnd);
    const deleteHandler = route.slice(route.indexOf("router.delete('/:id'"));

    for (const model of [
      'InventoryEntry',
      'StockLedger',
      'BillOfMaterials',
      'BatchProduction',
      'ProductionPlan',
      'Invoice',
      'Order',
      'Quotation',
      'SalesReturn',
      'Challan',
      'ProductRating',
      'ProductQuery',
      'ProductQualitySpecification',
      'Product',
    ]) {
      expect(referenceChecks).toMatch(new RegExp(`model: ${model}\\b`));
    }

    expect(deleteHandler).toContain('productReferenceChecks.map');
    expect(deleteHandler).toContain('check.model.countDocuments(check.filter)');
    expect(deleteHandler).toContain("code: 'PRODUCT_IN_USE'");
    expect(deleteHandler).toContain('await Product.deleteOne({ _id: product._id })');
    expect(deleteHandler.indexOf('Promise.all(productReferenceChecks'))
      .toBeLessThan(deleteHandler.indexOf('await Product.deleteOne('));
    expect(deleteHandler.indexOf('blockingReferences.length'))
      .toBeLessThan(deleteHandler.indexOf('await Product.deleteOne('));
  });

  test('returns not-found for an unknown product', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/inventory/products.js'), 'utf8');
    const deleteHandler = route.slice(route.indexOf("router.delete('/:id'"));
    expect(deleteHandler).toContain("return res.status(404).json({ error: 'Product not found' })");
  });
});

const fs = require('fs');
const path = require('path');
const {
  normalizeStocktakeInput,
  assertStocktakeCanComplete,
} = require('../utils/stocktakeLifecycle');

const warehouseId = '64b000000000000000000001';
const productId = '64b000000000000000000002';

describe('stocktake lifecycle validation', () => {
  test('normalizes valid stocktake quantities and calculates variance', () => {
    expect(normalizeStocktakeInput({
      warehouseId,
      warehouseName: ' Main Warehouse ',
      items: [{ productId, expectedQty: 12, countedQty: 10, batchNo: ' B-01 ' }],
    })).toEqual({
      warehouseId,
      warehouseName: 'Main Warehouse',
      items: [{
        productId,
        productName: 'Product',
        batchNo: 'B-01',
        expectedQty: 12,
        countedQty: 10,
        varianceQty: -2,
        notes: '',
      }],
      totalVarianceBoxes: -2,
    });
  });

  test.each([
    [null, 'INVALID_STOCKTAKE_WAREHOUSE'],
    ['bad-id', 'INVALID_STOCKTAKE_WAREHOUSE'],
  ])('rejects invalid warehouse identifiers', (id, code) => {
    expect(() => normalizeStocktakeInput({ warehouseId: id, warehouseName: 'Warehouse', items: [{ productId }] }))
      .toThrow(expect.objectContaining({ code }));
  });

  test('rejects invalid product identifiers', () => {
    expect(() => normalizeStocktakeInput({
      warehouseId, warehouseName: 'Warehouse', items: [{ productId: 'invalid' }],
    })).toThrow(expect.objectContaining({ code: 'INVALID_STOCKTAKE_PRODUCT' }));
  });

  test.each([
    [-1, 2],
    [1, -2],
    [Number.NaN, 2],
    [1, Number.POSITIVE_INFINITY],
  ])('rejects negative or non-finite quantities', (expectedQty, countedQty) => {
    expect(() => normalizeStocktakeInput({
      warehouseId, warehouseName: 'Warehouse', items: [{ productId, expectedQty, countedQty }],
    })).toThrow(expect.objectContaining({ code: 'INVALID_STOCKTAKE_QUANTITY' }));
  });

  test('rejects duplicate product and batch rows to prevent double posting', () => {
    expect(() => normalizeStocktakeInput({
      warehouseId, warehouseName: 'Warehouse',
      items: [
        { productId, batchNo: 'B-01', expectedQty: 1, countedQty: 2 },
        { productId, batchNo: ' b-01 ', expectedQty: 1, countedQty: 3 },
      ],
    })).toThrow(expect.objectContaining({ code: 'DUPLICATE_STOCKTAKE_ITEM' }));
  });

  test('rejects empty and oversized item lists', () => {
    expect(() => normalizeStocktakeInput({ warehouseId, warehouseName: 'Warehouse', items: [] }))
      .toThrow(expect.objectContaining({ code: 'INVALID_STOCKTAKE_ITEMS' }));
    expect(() => normalizeStocktakeInput({ warehouseId, warehouseName: 'Warehouse', items: Array(501).fill({ productId }) }))
      .toThrow(expect.objectContaining({ code: 'INVALID_STOCKTAKE_ITEMS' }));
  });

  test('allows only draft stocktakes to complete', () => {
    expect(() => assertStocktakeCanComplete({ status: 'draft' })).not.toThrow();
    expect(() => assertStocktakeCanComplete({ status: 'completed' }))
      .toThrow(expect.objectContaining({ status: 409, code: 'STOCKTAKE_ALREADY_COMPLETED' }));
    expect(() => assertStocktakeCanComplete({ status: 'cancelled' }))
      .toThrow(expect.objectContaining({ status: 409, code: 'STOCKTAKE_NOT_COMPLETABLE' }));
    expect(() => assertStocktakeCanComplete(null))
      .toThrow(expect.objectContaining({ status: 404, code: 'STOCKTAKE_NOT_FOUND' }));
  });

  test('stocktake list filters reject Mongo operators and paginate with a bounded limit', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/inventory/stocktakes.js'), 'utf8');
    const listHandler = route.slice(route.indexOf('router.get(\'/\','), route.indexOf('// POST /api/stocktakes'));
    expect(listHandler).toContain("const allowedQueryKeys = new Set(['warehouseId', 'status', 'page', 'limit'])");
    expect(listHandler).toContain("code: 'INVALID_STOCKTAKE_FILTER'");
    expect(listHandler).toContain("code: 'INVALID_STOCKTAKE_WAREHOUSE_FILTER'");
    expect(listHandler).toContain("code: 'INVALID_STOCKTAKE_STATUS_FILTER'");
    expect(listHandler).toContain("code: 'INVALID_STOCKTAKE_PAGINATION'");
    expect(listHandler).toContain('limit > 100');
    expect(listHandler).toContain('Stocktake.countDocuments(filter)');
  });



  test('resolves warehouse and product references before creating a stocktake draft', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/inventory/stocktakes.js'), 'utf8');
    const createHandler = route.slice(route.indexOf("router.post('/',"), route.indexOf('// PATCH /api/stocktakes'));
    expect(createHandler).toContain('const [warehouse, products] = await Promise.all([');
    expect(createHandler).toContain('Warehouse.findById(normalized.warehouseId)');
    expect(createHandler).toContain('Product.find({ _id: { $in: productIds } })');
    expect(createHandler).toContain("code: 'STOCKTAKE_WAREHOUSE_NOT_FOUND'");
    expect(createHandler).toContain("code: 'STOCKTAKE_PRODUCT_NOT_FOUND'");
    expect(createHandler).toContain('normalized.warehouseName = warehouse.name');
    expect(createHandler).toContain('productName: productNames.get(item.productId.toLowerCase())');
    expect(createHandler.indexOf('Warehouse.findById(normalized.warehouseId)'))
      .toBeLessThan(createHandler.indexOf('Stocktake.create('));
    expect(createHandler.indexOf('Warehouse.findById(normalized.warehouseId)'))
      .toBeLessThan(createHandler.indexOf('Product.find({ _id: { $in: productIds } })') + 1);
    expect(createHandler.indexOf('Product.find({ _id: { $in: productIds } })'))
      .toBeLessThan(createHandler.indexOf('Stocktake.create('));
  });

  test('batches stocktake completion reads before applying transactional writes', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/inventory/stocktakes.js'), 'utf8');
    const completionHandler = route.slice(route.indexOf("router.patch('/:id/complete'"));
    expect(completionHandler).toContain('const changedItems = (stocktake.items || []).filter');
    expect(completionHandler).toContain('InventoryEntry.find({ $or: slotFilters }).session(session)');
    expect(completionHandler).toContain('Product.find({ _id: { $in: changedProductIds } }).session(session)');
    expect(completionHandler).toContain('const matches = inventoryEntries.filter(candidate =>');
    expect(completionHandler).toContain('const product = productsById.get(String(item.productId))');
    expect(completionHandler).not.toContain('await InventoryEntry.find(entryQuery)');
    expect(completionHandler).not.toContain('await Product.findById(item.productId)');
    expect(completionHandler).toContain('await entry.save({ session })');
    expect(completionHandler).toContain('await product.save({ session })');
    expect(completionHandler).toContain('StockLedger.create([{');
  });
});

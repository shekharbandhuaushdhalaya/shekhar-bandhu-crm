const { loadProductionPlanReadData } = require('../services/productionPlanReadService');

function queryResult(value, sortSpy) {
  const query = {
    lean: jest.fn().mockResolvedValue(value)
  };
  if (sortSpy) query.sort = jest.fn().mockReturnValue(query);
  return query;
}

describe('production plan bulk read service', () => {
  test('loads recipes, products, materials and eligible stock in bounded queries', async () => {
    const productId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
    const materialId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
    const preferredBom = {
      _id: 'bom-preferred', productId, isDefault: true, updatedAt: new Date('2026-12-02'),
      ingredients: [{ rawMaterialId: materialId }]
    };
    const fallbackBom = {
      _id: 'bom-fallback', productId, isDefault: false, updatedAt: new Date('2026-12-03'),
      ingredients: [{ rawMaterialId: materialId }]
    };
    const bomQuery = queryResult([preferredBom, fallbackBom], true);
    const BillOfMaterials = { find: jest.fn().mockReturnValue(bomQuery) };
    const Product = { find: jest.fn().mockReturnValue(queryResult([{ _id: productId, name: 'Product' }])) };
    const RawMaterial = { find: jest.fn().mockReturnValue(queryResult([{ _id: materialId, name: 'Herb' }])) };
    const RawMaterialEntry = { find: jest.fn().mockReturnValue(queryResult([
      { rawMaterialId: materialId, qty: 10, reservedQty: 2 },
      { rawMaterialId: materialId, qty: 5, reservedQty: 1 }
    ])) };

    const result = await loadProductionPlanReadData({
      productIds: [productId, productId.toUpperCase()],
      warehouseId: 'warehouse-1',
      now: new Date('2026-12-11'),
      models: { BillOfMaterials, Product, RawMaterial, RawMaterialEntry }
    });

    expect(BillOfMaterials.find).toHaveBeenCalledTimes(1);
    expect(BillOfMaterials.find.mock.calls[0][0]).toEqual({ productId: { $in: [productId] }, isActive: true });
    expect(bomQuery.sort).toHaveBeenCalledWith({ isDefault: -1, updatedAt: -1 });
    expect(Product.find).toHaveBeenCalledTimes(1);
    expect(RawMaterial.find).toHaveBeenCalledTimes(1);
    expect(RawMaterialEntry.find).toHaveBeenCalledTimes(1);
    expect(RawMaterialEntry.find.mock.calls[0][0]).toEqual({
      warehouseId: 'warehouse-1',
      rawMaterialId: { $in: [materialId] },
      qcStatus: 'approved',
      expiryDate: { $gt: new Date('2026-12-11') }
    });
    expect(result.bomByProductId.get(productId)._id).toBe('bom-preferred');
    expect(result.productsById.get(productId).name).toBe('Product');
    expect(result.materialsById.get(materialId).name).toBe('Herb');
    expect(result.availableQtyByMaterialId.get(materialId)).toBe(12);
  });

  test('returns empty maps without issuing reads for an empty product set', async () => {
    const models = Object.fromEntries(['BillOfMaterials', 'Product', 'RawMaterial', 'RawMaterialEntry']
      .map(name => [name, { find: jest.fn() }]));
    const result = await loadProductionPlanReadData({ productIds: [], warehouseId: 'warehouse-1', models });
    expect(result.bomByProductId.size).toBe(0);
    for (const model of Object.values(models)) expect(model.find).not.toHaveBeenCalled();
  });
});

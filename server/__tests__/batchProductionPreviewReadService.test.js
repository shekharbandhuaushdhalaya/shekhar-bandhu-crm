const { loadBatchPreviewReadData } = require('../services/batchProductionPreviewReadService');

function queryResult(value) {
  return { lean: jest.fn().mockResolvedValue(value) };
}

describe('batch production preview bulk reads', () => {
  test('loads material metadata and approved stock in one query per model', async () => {
    const firstId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
    const secondId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
    const RawMaterial = {
      find: jest.fn().mockReturnValue(queryResult([
        { _id: firstId, name: 'Herb', unit: 'Kg' },
        { _id: secondId, name: 'Bottle', materialType: 'packaging' }
      ]))
    };
    const RawMaterialEntry = {
      find: jest.fn().mockReturnValue(queryResult([
        { rawMaterialId: firstId, qty: 10, reservedQty: 2 },
        { rawMaterialId: firstId, qty: 4, reservedQty: 1 },
        { rawMaterialId: secondId, qty: 20, reservedQty: 5 }
      ]))
    };
    const resolveWarehouse = jest.fn().mockResolvedValue({ _id: 'warehouse-1' });
    const now = new Date('2026-12-11');

    const result = await loadBatchPreviewReadData({
      ingredients: [
        { rawMaterialId: firstId },
        { rawMaterialId: firstId.toUpperCase() },
        { rawMaterialId: secondId }
      ],
      manufacturingUnitId: 'unit-1',
      models: { RawMaterial, RawMaterialEntry },
      resolveManufacturingWarehouse: resolveWarehouse,
      now
    });

    expect(resolveWarehouse).toHaveBeenCalledTimes(1);
    expect(resolveWarehouse).toHaveBeenCalledWith('unit-1');
    expect(RawMaterial.find).toHaveBeenCalledTimes(1);
    expect(RawMaterial.find).toHaveBeenCalledWith({ _id: { $in: [firstId, secondId] } });
    expect(RawMaterialEntry.find).toHaveBeenCalledTimes(1);
    expect(RawMaterialEntry.find).toHaveBeenCalledWith({
      rawMaterialId: { $in: [firstId, secondId] },
      qcStatus: 'approved',
      expiryDate: { $gt: now },
      warehouseId: 'warehouse-1'
    });
    expect(result.materialsById.get(firstId).name).toBe('Herb');
    expect(result.availableQtyByMaterialId.get(firstId)).toBe(11);
    expect(result.availableQtyByMaterialId.get(secondId)).toBe(15);
    expect(result.manufacturingWarehouse._id).toBe('warehouse-1');
  });

  test('keeps the all-warehouse preview filter when no manufacturing unit is selected', async () => {
    const RawMaterial = { find: jest.fn().mockReturnValue(queryResult([{ _id: 'material-1' }])) };
    const RawMaterialEntry = { find: jest.fn().mockReturnValue(queryResult([
      { rawMaterialId: 'material-1', qty: 7, reservedQty: 2 }
    ])) };
    const resolveWarehouse = jest.fn();
    const now = new Date('2026-12-11');

    const result = await loadBatchPreviewReadData({
      ingredients: [{ rawMaterialId: 'material-1' }],
      models: { RawMaterial, RawMaterialEntry },
      resolveManufacturingWarehouse: resolveWarehouse,
      now
    });

    expect(resolveWarehouse).not.toHaveBeenCalled();
    expect(RawMaterialEntry.find).toHaveBeenCalledWith({
      rawMaterialId: { $in: ['material-1'] },
      qcStatus: 'approved',
      expiryDate: { $gt: now }
    });
    expect(result.availableQtyByMaterialId.get('material-1')).toBe(5);
  });

  test('does not query or resolve a warehouse for an empty ingredient list', async () => {
    const RawMaterial = { find: jest.fn() };
    const RawMaterialEntry = { find: jest.fn() };
    const resolveWarehouse = jest.fn();

    const result = await loadBatchPreviewReadData({
      ingredients: [],
      manufacturingUnitId: 'unit-1',
      models: { RawMaterial, RawMaterialEntry },
      resolveManufacturingWarehouse: resolveWarehouse
    });

    expect(RawMaterial.find).not.toHaveBeenCalled();
    expect(RawMaterialEntry.find).not.toHaveBeenCalled();
    expect(resolveWarehouse).not.toHaveBeenCalled();
    expect(result.materialsById.size).toBe(0);
    expect(result.availableQtyByMaterialId.size).toBe(0);
  });
  test('does not resolve a warehouse or query stock when every referenced material is missing', async () => {
    const RawMaterial = { find: jest.fn().mockReturnValue(queryResult([])) };
    const RawMaterialEntry = { find: jest.fn() };
    const resolveWarehouse = jest.fn();

    const result = await loadBatchPreviewReadData({
      ingredients: [{ rawMaterialId: 'missing-material' }],
      manufacturingUnitId: 'unit-1',
      models: { RawMaterial, RawMaterialEntry },
      resolveManufacturingWarehouse: resolveWarehouse
    });

    expect(RawMaterial.find).toHaveBeenCalledTimes(1);
    expect(RawMaterialEntry.find).not.toHaveBeenCalled();
    expect(resolveWarehouse).not.toHaveBeenCalled();
    expect(result.materialsById.size).toBe(0);
  });

});

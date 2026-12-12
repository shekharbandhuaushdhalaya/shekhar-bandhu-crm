'use strict';

const { loadBatchTraceReadData } = require('../services/batchTraceReadService');

function queryResult(value) {
  return { lean: jest.fn().mockResolvedValue(value) };
}

describe('batch trace read service', () => {
  test('batch-loads explicit lot entries, legacy lot candidates and raw materials once', async () => {
    const entryOne = { _id: 'entry-1', rawMaterialId: 'material-1', batchNo: 'LOT-1', vendorName: 'Supplier A' };
    const entryTwo = { _id: 'entry-2', rawMaterialId: 'material-1', batchNo: 'LEGACY-LOT', vendorName: 'Supplier B' };
    const entryThree = { _id: 'entry-3', rawMaterialId: 'material-1', batchNo: 'LEGACY-LOT', vendorName: 'Supplier C' };
    const RawMaterialEntry = { find: jest.fn().mockReturnValue(queryResult([entryOne, entryTwo, entryThree])) };
    const RawMaterial = { find: jest.fn().mockReturnValue(queryResult([{ _id: 'material-1', name: 'Herb', unit: 'kg' }])) };

    const result = await loadBatchTraceReadData({
      ingredients: [
        { rawMaterialId: 'material-1', rawMaterialEntryId: 'entry-1', batchNo: 'LOT-1' },
        { rawMaterialId: 'material-1', batchNo: 'LEGACY-LOT' },
        { rawMaterialId: 'material-1', batchNo: 'LEGACY-LOT' }
      ],
      models: { RawMaterial, RawMaterialEntry }
    });

    expect(RawMaterialEntry.find).toHaveBeenCalledTimes(1);
    expect(RawMaterialEntry.find).toHaveBeenCalledWith({
      $or: [
        { _id: { $in: ['entry-1'] } },
        { batchNo: 'LEGACY-LOT', rawMaterialId: 'material-1' }
      ]
    });
    expect(RawMaterial.find).toHaveBeenCalledTimes(1);
    expect(RawMaterial.find).toHaveBeenCalledWith({ _id: { $in: ['material-1'] } });
    expect(result.entriesById.get('entry-1')).toBe(entryOne);
    expect(result.legacyCandidatesByKey.get(JSON.stringify(['material-1', 'LEGACY-LOT']))).toEqual([entryTwo, entryThree]);
    expect(result.materialsById.get('material-1').name).toBe('Herb');
  });

  test('does not issue database reads when genealogy has no material or lot references', async () => {
    const RawMaterialEntry = { find: jest.fn() };
    const RawMaterial = { find: jest.fn() };
    const result = await loadBatchTraceReadData({
      ingredients: [{ qtyConsumed: 2 }],
      models: { RawMaterial, RawMaterialEntry }
    });
    expect(RawMaterialEntry.find).not.toHaveBeenCalled();
    expect(RawMaterial.find).not.toHaveBeenCalled();
    expect(result.entriesById.size).toBe(0);
    expect(result.materialsById.size).toBe(0);
  });

  test('keeps legacy lot matching broad only when no material identity was recorded', async () => {
    const entry = { _id: 'entry-2', rawMaterialId: 'material-2', batchNo: 'LOT-X' };
    const RawMaterialEntry = { find: jest.fn().mockReturnValue(queryResult([entry])) };
    const RawMaterial = { find: jest.fn() };
    const result = await loadBatchTraceReadData({
      ingredients: [{ batchNo: 'LOT-X' }],
      models: { RawMaterial, RawMaterialEntry }
    });
    expect(RawMaterialEntry.find).toHaveBeenCalledWith({
      $or: [{ batchNo: 'LOT-X' }]
    });
    expect(result.legacyCandidatesByKey.get(JSON.stringify(['', 'LOT-X']))).toEqual([entry]);
  });
});

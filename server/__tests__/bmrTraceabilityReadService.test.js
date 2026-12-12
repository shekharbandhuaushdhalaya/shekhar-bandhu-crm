jest.mock('../services/bmrPharmacopoeiaReadService', () => ({
  loadBmrPharmacopoeiaReadData: jest.fn()
}));

const { loadBmrPharmacopoeiaReadData } = require('../services/bmrPharmacopoeiaReadService');
const {
  loadRawMaterialEntriesById,
  loadBmrTraceabilityReadData
} = require('../services/bmrTraceabilityReadService');

function queryResult(value) {
  return { select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(value) }) };
}

describe('BMR traceability read batching', () => {
  beforeEach(() => jest.clearAllMocks());

  test('loads unique lot records once with only the fields used by BMR and genealogy', async () => {
    const RawMaterialEntry = { find: jest.fn().mockReturnValue(queryResult([
      { _id: 'lot-1', batchNo: 'RM-001', purchaseRate: 12, vendorName: 'Vendor', qty: 80, expiryDate: new Date('2027-01-01') }
    ])) };
    const result = await loadRawMaterialEntriesById([
      { rawMaterialEntryId: 'lot-1' },
      { rawMaterialEntryId: 'lot-1' },
      { rawMaterialEntryId: 'lot-2' },
      { rawMaterialEntryId: null }
    ], RawMaterialEntry);

    expect(RawMaterialEntry.find).toHaveBeenCalledWith({ _id: { $in: ['lot-1', 'lot-2'] } });
    expect(result.get('lot-1')).toMatchObject({ batchNo: 'RM-001', purchaseRate: 12 });
    expect(result.has('lot-2')).toBe(false);
  });

  test('skips the lot query for an empty ingredient list', async () => {
    const RawMaterialEntry = { find: jest.fn() };
    expect(await loadRawMaterialEntriesById([], RawMaterialEntry)).toEqual(new Map());
    expect(RawMaterialEntry.find).not.toHaveBeenCalled();
  });

  test('loads lot and pharmacopoeia evidence concurrently for unique raw materials', async () => {
    const lotRows = [{ _id: 'lot-1', batchNo: 'RM-001' }];
    const RawMaterialEntry = { find: jest.fn().mockReturnValue(queryResult(lotRows)) };
    const material = { _id: 'rm-1', name: 'Ashwagandha', botanicalName: 'Withania somnifera' };
    loadBmrPharmacopoeiaReadData.mockResolvedValue(new Map([['rm-1', { verified: true }]]));

    const result = await loadBmrTraceabilityReadData({
      ingredients: [
        { rawMaterialId: material, rawMaterialEntryId: 'lot-1' },
        { rawMaterialId: material, rawMaterialEntryId: 'lot-1' }
      ],
      RawMaterialEntry,
      PharmacopoeiaEntry: { find: jest.fn() }
    });

    expect(RawMaterialEntry.find).toHaveBeenCalledTimes(1);
    expect(loadBmrPharmacopoeiaReadData).toHaveBeenCalledWith({
      rawMaterials: [material],
      PharmacopoeiaEntry: expect.any(Object)
    });
    expect(result.entriesById.get('lot-1')).toEqual(lotRows[0]);
    expect(result.pharmacopoeiaByMaterialId.get('rm-1')).toEqual({ verified: true });
  });
});

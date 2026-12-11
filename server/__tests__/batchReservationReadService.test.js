const { loadBatchReservationReadData } = require('../services/batchReservationReadService');

function query(value) {
  return { session: jest.fn().mockResolvedValue(value) };
}

describe('batch reservation read batching', () => {
  test('loads unique BOM materials and eligible lots in two session-bound queries', async () => {
    const now = new Date('2026-12-11T00:00:00.000Z');
    const materialsQuery = query([
      { _id: 'rm-1', name: 'Ashwagandha' },
      { _id: 'rm-2', name: 'Amla' }
    ]);
    const entriesQuery = query([
      { _id: 'lot-late', rawMaterialId: 'rm-1', expiryDate: new Date('2027-06-01') },
      { _id: 'lot-early', rawMaterialId: 'rm-1', expiryDate: new Date('2027-01-01') },
      { _id: 'lot-other', rawMaterialId: 'rm-2', expiryDate: new Date('2027-03-01') }
    ]);
    const models = {
      RawMaterial: { find: jest.fn().mockReturnValue(materialsQuery) },
      RawMaterialEntry: { find: jest.fn().mockReturnValue(entriesQuery) }
    };
    const session = { id: 'batch-reservation-session' };
    const result = await loadBatchReservationReadData({
      ingredients: [{ rawMaterialId: 'RM-1' }, { rawMaterialId: 'rm-2' }, { rawMaterialId: 'rm-1' }],
      warehouseId: 'warehouse-1',
      models,
      session,
      now
    });

    expect(models.RawMaterial.find).toHaveBeenCalledTimes(1);
    expect(models.RawMaterial.find).toHaveBeenCalledWith({ _id: { $in: ['rm-1', 'rm-2'] } });
    expect(materialsQuery.session).toHaveBeenCalledWith(session);
    expect(models.RawMaterialEntry.find).toHaveBeenCalledTimes(1);
    expect(models.RawMaterialEntry.find).toHaveBeenCalledWith({
      rawMaterialId: { $in: ['rm-1', 'rm-2'] },
      warehouseId: 'warehouse-1',
      qcStatus: 'approved',
      expiryDate: { $gt: now }
    });
    expect(entriesQuery.session).toHaveBeenCalledWith(session);
    expect(result.materialsById.get('rm-1').name).toBe('Ashwagandha');
    expect(result.entriesByMaterialId.get('rm-1').map(item => item._id)).toEqual(['lot-early', 'lot-late']);
    expect(result.entriesByMaterialId.get('rm-2').map(item => item._id)).toEqual(['lot-other']);
  });

  test('skips stock reads when batch creation does not need a new reservation', async () => {
    const materialsQuery = query([{ _id: 'rm-1', name: 'Ashwagandha' }]);
    const models = {
      RawMaterial: { find: jest.fn().mockReturnValue(materialsQuery) },
      RawMaterialEntry: { find: jest.fn() }
    };
    const result = await loadBatchReservationReadData({
      ingredients: [{ rawMaterialId: 'rm-1' }],
      warehouseId: 'warehouse-1', models, session: {}, includeStock: false
    });
    expect(models.RawMaterial.find).toHaveBeenCalledTimes(1);
    expect(models.RawMaterialEntry.find).not.toHaveBeenCalled();
    expect(result.materialsById.get('rm-1').name).toBe('Ashwagandha');
    expect(result.entriesByMaterialId.size).toBe(0);
  });

  test('returns empty maps without database reads for an empty BOM', async () => {
    const models = {
      RawMaterial: { find: jest.fn() },
      RawMaterialEntry: { find: jest.fn() }
    };
    const result = await loadBatchReservationReadData({
      ingredients: [],
      warehouseId: 'warehouse-1',
      models,
      session: {}
    });
    expect(models.RawMaterial.find).not.toHaveBeenCalled();
    expect(models.RawMaterialEntry.find).not.toHaveBeenCalled();
    expect(result.materialsById.size).toBe(0);
    expect(result.entriesByMaterialId.size).toBe(0);
  });
});

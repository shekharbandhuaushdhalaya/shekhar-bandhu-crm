const { loadProductionPlanApprovalReadData } = require('../services/productionPlanApprovalReadService');

function queryResult(value) {
  return {
    select: jest.fn().mockReturnThis(),
    session: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(value)
  };
}

describe('production plan approval read batching', () => {
  test('loads material metadata and eligible lots once, grouped in FEFO order', async () => {
    const now = new Date('2026-12-11T00:00:00.000Z');
    const materialQuery = queryResult([
      { _id: 'rm-1', name: 'Ashwagandha' },
      { _id: 'rm-2', name: 'Amla' }
    ]);
    const entryQuery = queryResult([
      { _id: 'lot-later', rawMaterialId: 'rm-1', expiryDate: new Date('2027-06-01') },
      { _id: 'lot-earlier', rawMaterialId: 'rm-1', expiryDate: new Date('2027-01-01') },
      { _id: 'lot-two', rawMaterialId: 'rm-2', expiryDate: new Date('2027-03-01') }
    ]);
    const models = {
      RawMaterial: { find: jest.fn().mockReturnValue(materialQuery) },
      RawMaterialEntry: { find: jest.fn().mockReturnValue(entryQuery) }
    };
    const session = { id: 'transaction-session' };
    const result = await loadProductionPlanApprovalReadData({
      rawMaterialIds: ['rm-1', 'rm-2', 'rm-1'],
      warehouseId: 'warehouse-1',
      models,
      session,
      now
    });

    expect(models.RawMaterial.find).toHaveBeenCalledTimes(1);
    expect(models.RawMaterial.find).toHaveBeenCalledWith({ _id: { $in: ['rm-1', 'rm-2'] } });
    expect(materialQuery.select).toHaveBeenCalledWith('name');
    expect(materialQuery.session).toHaveBeenCalledWith(session);
    expect(models.RawMaterialEntry.find).toHaveBeenCalledTimes(1);
    expect(models.RawMaterialEntry.find).toHaveBeenCalledWith({
      warehouseId: 'warehouse-1',
      rawMaterialId: { $in: ['rm-1', 'rm-2'] },
      qcStatus: 'approved',
      expiryDate: { $gt: now }
    });
    expect(entryQuery.session).toHaveBeenCalledWith(session);
    expect(result.materialsById.get('rm-1').name).toBe('Ashwagandha');
    expect(result.entriesByMaterialId.get('rm-1').map(item => item._id)).toEqual(['lot-earlier', 'lot-later']);
    expect(result.entriesByMaterialId.get('rm-2').map(item => item._id)).toEqual(['lot-two']);
  });

  test('does not query either model when no material is required', async () => {
    const models = {
      RawMaterial: { find: jest.fn() },
      RawMaterialEntry: { find: jest.fn() }
    };
    const result = await loadProductionPlanApprovalReadData({
      rawMaterialIds: [],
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

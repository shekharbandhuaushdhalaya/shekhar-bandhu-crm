const {
  transferPlanReservations,
  getPlannedBatchIngredientRequirements,
  sortStockLotsFEFO
} = require('../services/productionPlanReservationService');

describe('production plan reservation handoff', () => {
  test('allocates exact reserved lots to a batch without changing the reserved ledger total', () => {
    const plan = { materialReservations: [
      { rawMaterialId: 'rm-1', rawMaterialEntryId: 'lot-a', batchNo: 'A', qty: 4 },
      { rawMaterialId: 'rm-1', rawMaterialEntryId: 'lot-b', batchNo: 'B', qty: 8 },
      { rawMaterialId: 'rm-2', rawMaterialEntryId: 'lot-c', batchNo: 'C', qty: 20 }
    ] };
    const before = plan.materialReservations.reduce((sum, item) => sum + item.qty, 0);
    const moved = transferPlanReservations(plan, [
      { rawMaterialId: 'rm-1', qtyNeeded: 10, stageName: 'Mixing' },
      { rawMaterialId: 'rm-2', qtyNeeded: 5, stageName: 'Packaging' }
    ]);
    expect(moved).toEqual([
      { rawMaterialId: 'rm-1', rawMaterialEntryId: 'lot-a', qtyReserved: 4, batchNo: 'A', stageName: 'Mixing' },
      { rawMaterialId: 'rm-1', rawMaterialEntryId: 'lot-b', qtyReserved: 6, batchNo: 'B', stageName: 'Mixing' },
      { rawMaterialId: 'rm-2', rawMaterialEntryId: 'lot-c', qtyReserved: 5, batchNo: 'C', stageName: 'Packaging' }
    ]);
    const after = plan.materialReservations.reduce((sum, item) => sum + item.qty, 0);
    expect(before).toBeCloseTo(after + moved.reduce((sum, item) => sum + item.qtyReserved, 0));
    expect(plan.materialReservations).toEqual([
      { rawMaterialId: 'rm-1', rawMaterialEntryId: 'lot-b', batchNo: 'B', qty: 2 },
      { rawMaterialId: 'rm-2', rawMaterialEntryId: 'lot-c', batchNo: 'C', qty: 15 }
    ]);
  });

  test('does not mutate the plan when a requirement cannot be fully transferred', () => {
    const plan = { materialReservations: [
      { rawMaterialId: 'rm-1', rawMaterialEntryId: 'lot-a', batchNo: 'A', qty: 2 }
    ] };
    let thrown;
    try {
      transferPlanReservations(plan, [
        { rawMaterialId: 'rm-1', qtyNeeded: 3, stageName: 'Mixing' }
      ]);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeDefined();
    expect(thrown.code).toBe('PLAN_RESERVATION_HANDOFF_INCOMPLETE');
    expect(plan.materialReservations[0].qty).toBe(2);
  });

  test('uses the same packaging and formulation scaling as batch creation', () => {
    const requirements = getPlannedBatchIngredientRequirements({
      plannedQty: 200,
      bomSnapshot: { formulationBasis: 100, formulationOutputQty: 200, formulationOutputUnit: 'ml', ingredients: [
        { rawMaterialId: 'herb', qtyRequired: 10, itemType: 'formulation' },
        { rawMaterialId: 'bottle', qtyRequired: 1, itemType: 'packaging' }
      ] }
    });
    expect(requirements.map(item => item.qtyNeeded)).toEqual([20, 200]);
  });

  test('sorts expiring lots by earliest expiry before non-expiring stock', () => {
    const lots = [
      { _id: 'no-expiry', createdAt: new Date('2026-01-01') },
      { _id: 'later-expiry', expiryDate: new Date('2027-06-01') },
      { _id: 'earlier-expiry', expiryDate: new Date('2027-01-01') }
    ];
    expect(sortStockLotsFEFO(lots).map(item => item._id)).toEqual([
      'earlier-expiry', 'later-expiry', 'no-expiry'
    ]);
  });
});

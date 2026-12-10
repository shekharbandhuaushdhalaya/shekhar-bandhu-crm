const { buildMrSampleStockExceptionReport } = require('../services/mrSampleStockExceptions');
describe('MR sample stock exception report', () => {
  const now = new Date('2026-12-08T00:00:00.000Z');
  const productA = { _id: '64b000000000000000000001', name: 'Product A', sku: 'A' };
  const productB = { _id: '64b000000000000000000002', name: 'Product B', sku: 'B' };
  it('classifies expiry, missing lineage and recall exceptions by product plus batch', () => {
    const report = buildMrSampleStockExceptionReport({
      now,
      bags: [
        { mrId: { _id: '64b000000000000000000010', name: 'MR One' }, productId: productA, batchNo: 'A-RECALL', qty: 4, expiryDate: new Date('2027-06-01'), sourceAllocations: [{ sourceInventoryEntryId: 'entry-a', warehouseId: 'warehouse-a', qty: 4, packing: 1, expiryDate: new Date('2027-06-01') }] },
        { mrId: '64b000000000000000000010', productId: productB, batchNo: 'A-RECALL', qty: 3, expiryDate: new Date('2027-06-01'), sourceAllocations: [{ sourceInventoryEntryId: 'entry-b', warehouseId: 'warehouse-b', qty: 3, packing: 1, expiryDate: new Date('2027-06-01') }] },
        { productId: productA, batchNo: 'A-OLD', qty: 2, expiryDate: new Date('2026-12-01'), sourceAllocations: [{ sourceInventoryEntryId: 'entry-c', warehouseId: 'warehouse-c', qty: 2, packing: 1, expiryDate: new Date('2026-12-01') }] },
        { productId: productA, batchNo: 'A-UNKNOWN', qty: 5, expiryDate: null, sourceAllocations: [{ sourceInventoryEntryId: 'entry-d', warehouseId: 'warehouse-d', qty: 5, packing: 1, expiryDate: null }] },
        { productId: productA, batchNo: '', qty: 6, expiryDate: new Date('2027-06-01') },
        { productId: productA, batchNo: 'A-SOON', qty: 7, expiryDate: new Date('2026-12-20'), sourceAllocations: [{ sourceInventoryEntryId: 'entry-e', warehouseId: 'warehouse-e', qty: 7, packing: 1, expiryDate: new Date('2026-12-20') }] },
        { productId: productA, batchNo: 'A-GOOD', qty: 8, expiryDate: new Date('2027-06-01'), sourceAllocations: [{ sourceInventoryEntryId: 'entry-f', warehouseId: 'warehouse-f', qty: 8, packing: 1, expiryDate: new Date('2027-06-01') }] },
        { productId: productA, batchNo: 'A-UNTRACED', qty: 9, expiryDate: new Date('2027-06-01') }
      ],
      recalls: [{ productId: productA._id, batchNo: 'A-RECALL', status: 'in_progress' }]
    });
    expect(report.items.map(item => item.category)).toEqual(['recalled', 'expired', 'missing_expiry', 'missing_batch_lineage', 'near_expiry', 'missing_source_lot_lineage']);
    expect(report.totals.recalled.quantity).toBe(4);
    expect(report.totals.near_expiry.quantity).toBe(7);
    expect(report.totals.missing_expiry.quantity).toBe(5);
    expect(report.totals.missing_batch_lineage.quantity).toBe(6);
    expect(report.totals.missing_source_lot_lineage.quantity).toBe(9);
  });
  it('reports quarantined returns separately and never counts them as usable bag stock', () => {
    const report = buildMrSampleStockExceptionReport({
      now, bags: [{ productId: productA, batchNo: 'A-GOOD', qty: 8, expiryDate: new Date('2027-06-01'), sourceAllocations: [{ sourceInventoryEntryId: 'entry-good', warehouseId: 'warehouse-good', qty: 8, packing: 1, expiryDate: new Date('2027-06-01') }] }],
      returns: [{ _id: '64b000000000000000000020', returnNo: 'MRR-000020', status: 'quarantined',
        items: [{ productId: productA, batchNo: 'A-GOOD', qty: 2, condition: 'sealed' }] }]
    });
    expect(report.items).toHaveLength(1);
    expect(report.items[0].category).toBe('quarantined_return');
    expect(report.totals.quarantined_return.quantity).toBe(2);
    expect(report.quarantinedReturnsAreNotUsableStock).toBe(true);
  });
  it('rejects an invalid report limit', () => {
    expect(() => buildMrSampleStockExceptionReport({ now, limit: 1001 })).toThrow('Invalid report limit');
  });
});

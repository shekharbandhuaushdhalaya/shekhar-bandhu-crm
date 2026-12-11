'use strict';

const {
  consumedEntryIds,
  loadRawMaterialEntryDocumentsById
} = require('../services/batchCancellationReadService');

describe('batch cancellation material read batching', () => {
  test('loads unique consumed lot documents once inside the transaction', async () => {
    const session = { id: 'cancel-session' };
    const document = { _id: 'lot-1', qty: 10, save: jest.fn() };
    const query = { session: jest.fn().mockResolvedValue([document]) };
    const RawMaterialEntry = { find: jest.fn().mockReturnValue(query) };
    const ingredients = [
      { rawMaterialEntryId: 'lot-1' },
      { rawMaterialEntryId: 'lot-1' },
      { rawMaterialEntryId: 'lot-2' },
      { rawMaterialEntryId: null }
    ];

    const result = await loadRawMaterialEntryDocumentsById(ingredients, RawMaterialEntry, session);

    expect(consumedEntryIds(ingredients)).toEqual(['lot-1', 'lot-2']);
    expect(RawMaterialEntry.find).toHaveBeenCalledWith({ _id: { $in: ['lot-1', 'lot-2'] } });
    expect(query.session).toHaveBeenCalledWith(session);
    expect(result.get('lot-1')).toBe(document);
    expect(result.get('lot-1').save).toBe(document.save);
  });

  test('normalizes populated raw-material entry references', () => {
    expect(consumedEntryIds([{ rawMaterialEntryId: { _id: 'lot-populated' } }])).toEqual(['lot-populated']);
  });

  test('skips the query when the batch has no consumed lot references', async () => {
    const RawMaterialEntry = { find: jest.fn() };
    expect(await loadRawMaterialEntryDocumentsById([], RawMaterialEntry)).toEqual(new Map());
    expect(RawMaterialEntry.find).not.toHaveBeenCalled();
  });
});

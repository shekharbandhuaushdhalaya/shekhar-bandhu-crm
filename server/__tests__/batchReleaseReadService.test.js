'use strict';

const {
  equipmentIdsFromStages,
  loadEquipmentCalibrationById
} = require('../services/batchReleaseReadService');

function equipmentQuery(rows) {
  const query = {
    select: jest.fn(),
    session: jest.fn(),
    lean: jest.fn().mockResolvedValue(rows)
  };
  query.select.mockReturnValue(query);
  query.session.mockReturnValue(query);
  return query;
}

describe('batch release equipment read batching', () => {
  test('deduplicates equipment references and selects only calibration evidence', async () => {
    const rows = [{ _id: 'equipment-1', status: 'active', calibrationLogs: [], calibrationDueDate: null }];
    const query = equipmentQuery(rows);
    const Equipment = { find: jest.fn().mockReturnValue(query) };
    const stages = [
      { equipmentId: 'equipment-1' },
      { equipmentId: 'equipment-1' },
      { equipmentId: 'equipment-2' },
      { equipmentId: null }
    ];

    const result = await loadEquipmentCalibrationById(stages, Equipment);

    expect(equipmentIdsFromStages(stages)).toEqual(['equipment-1', 'equipment-2']);
    expect(Equipment.find).toHaveBeenCalledWith({ _id: { $in: ['equipment-1', 'equipment-2'] } });
    expect(query.select).toHaveBeenCalledWith('_id status calibrationLogs calibrationDueDate');
    expect(query.session).not.toHaveBeenCalled();
    expect(result.get('equipment-1')).toEqual(rows[0]);
    expect(result.has('equipment-2')).toBe(false);
  });

  test('normalizes populated equipment references', () => {
    expect(equipmentIdsFromStages([{ equipmentId: { _id: 'equipment-populated' } }])).toEqual(['equipment-populated']);
  });

  test('binds the bulk evidence read to the release transaction', async () => {
    const session = { id: 'transaction-session' };
    const query = equipmentQuery([]);
    const Equipment = { find: jest.fn().mockReturnValue(query) };

    await loadEquipmentCalibrationById([{ equipmentId: 'equipment-1' }], Equipment, session);

    expect(query.session).toHaveBeenCalledWith(session);
    expect(query.lean).toHaveBeenCalledTimes(1);
  });

  test('skips the query when no stage references equipment', async () => {
    const Equipment = { find: jest.fn() };
    expect(await loadEquipmentCalibrationById([{ equipmentId: null }], Equipment)).toEqual(new Map());
    expect(Equipment.find).not.toHaveBeenCalled();
  });
});

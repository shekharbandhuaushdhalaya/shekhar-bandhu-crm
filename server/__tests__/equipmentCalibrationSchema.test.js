const Equipment = require('../models/Equipment');

describe('Equipment calibration evidence schema', () => {
  const calibrationLog = Equipment.schema.path('calibrationLogs').schema;

  test('persists certificate references, recorder and independent verifier identity', () => {
    for (const field of [
      'calibratedByUser', 'certificateNo', 'certificateRef', 'status',
      'verifiedBy', 'verifiedByName', 'verifiedAt', 'verificationNotes'
    ]) {
      expect(calibrationLog.path(field)).toBeDefined();
    }
  });

  test('constrains calibration evidence to controlled review states', () => {
    expect(calibrationLog.path('status').enumValues).toEqual([
      'pending_verification', 'verified', 'rejected'
    ]);
  });

  test('uses optimistic concurrency for equipment document writes', () => {
    expect(Equipment.schema.options.optimisticConcurrency).toBe(true);
  });
});

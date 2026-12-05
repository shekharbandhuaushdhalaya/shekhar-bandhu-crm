const { hasCurrentVerifiedCalibration } = require('../services/equipmentCalibrationEvidence');

describe('Current equipment calibration evidence', () => {
  const now = new Date('2026-12-05T12:00:00.000Z');
  const validEquipment = (overrides = {}) => ({
    status: 'active',
    calibrationDueDate: new Date('2027-06-01T00:00:00.000Z'),
    calibrationLogs: [{
      calibratedOn: new Date('2026-11-01T00:00:00.000Z'),
      calibratedByUser: 'engineer-1',
      status: 'verified',
      verifiedBy: 'reviewer-2',
      verifiedAt: new Date('2026-11-02T00:00:00.000Z'),
      certificateNo: 'CAL-2026-001',
      certificateRef: 'quality/certificates/CAL-2026-001.pdf',
      nextDue: new Date('2027-05-01T00:00:00.000Z')
    }],
    ...overrides
  });

  test('accepts current independently verified calibration with certificate evidence', () => {
    expect(hasCurrentVerifiedCalibration(validEquipment(), now)).toBe(true);
  });

  test('rejects calibration that expires between stage completion and batch release', () => {
    const equipment = validEquipment();
    equipment.calibrationLogs[0].nextDue = new Date('2026-12-04T00:00:00.000Z');
    equipment.calibrationDueDate = new Date('2026-12-04T00:00:00.000Z');
    expect(hasCurrentVerifiedCalibration(equipment, now)).toBe(false);
  });

  test('rejects missing, unverified, self-verified or incomplete certificate evidence', () => {
    expect(hasCurrentVerifiedCalibration(null, now)).toBe(false);
    expect(hasCurrentVerifiedCalibration(validEquipment({ status: 'calibration_due' }), now)).toBe(false);
    const unverified = validEquipment(); unverified.calibrationLogs[0].status = 'pending_verification';
    expect(hasCurrentVerifiedCalibration(unverified, now)).toBe(false);
    const selfVerified = validEquipment(); selfVerified.calibrationLogs[0].verifiedBy = 'engineer-1';
    expect(hasCurrentVerifiedCalibration(selfVerified, now)).toBe(false);
    const noCertificate = validEquipment(); noCertificate.calibrationLogs[0].certificateRef = '';
    expect(hasCurrentVerifiedCalibration(noCertificate, now)).toBe(false);
  });

  test('uses the latest calibration record, not an older valid certificate', () => {
    const equipment = validEquipment();
    equipment.calibrationLogs.push({
      calibratedOn: new Date('2026-12-01T00:00:00.000Z'), status: 'rejected',
      calibratedByUser: 'engineer-3', verifiedBy: 'reviewer-4',
      verifiedAt: new Date('2026-12-02T00:00:00.000Z'),
      certificateNo: 'CAL-2026-002', certificateRef: 'quality/CAL-2026-002.pdf',
      nextDue: new Date('2027-06-01T00:00:00.000Z')
    });
    expect(hasCurrentVerifiedCalibration(equipment, now)).toBe(false);
  });
});

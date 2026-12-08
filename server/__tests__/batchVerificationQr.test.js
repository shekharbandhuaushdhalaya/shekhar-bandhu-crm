const { deriveBatchVerificationToken, hashBatchVerificationToken, isBatchEligibleForQr } = require('../services/batchVerificationQr');
describe('batch verification QR issuance rules', () => {
  const batch = {
    _id: '65a000000000000000000001', batchNo: 'AY-2026-001', status: 'completed',
    qcStatus: 'approved', qcApprovedByUser: '65a000000000000000000002',
    qcApprovedAt: new Date('2026-12-01T10:00:00Z'), releasedBy: '65a000000000000000000003',
    releasedAt: new Date('2026-12-01T11:00:00Z'), expiryDate: new Date('2027-12-01T00:00:00Z')
  };
  test('requires completed independent QC signoff but not market release to print the BMR label', () => {
    expect(isBatchEligibleForQr(batch, new Date('2026-12-05'))).toBe(true);
    expect(isBatchEligibleForQr({ ...batch, qcStatus: 'pending' }, new Date('2026-12-05'))).toBe(false);
    expect(isBatchEligibleForQr({ ...batch, releasedAt: null, releasedBy: null }, new Date('2026-12-05'))).toBe(true);
    expect(isBatchEligibleForQr({ ...batch, qcApprovedByUser: null }, new Date('2026-12-05'))).toBe(false);
    expect(isBatchEligibleForQr({ ...batch, expiryDate: new Date('2026-12-04') }, new Date('2026-12-05'))).toBe(false);
    expect(isBatchEligibleForQr({ ...batch, batchVerification: { revokedAt: new Date() } }, new Date('2026-12-05'))).toBe(false);
  });
  test('derives a stable opaque token scoped to firm and batch', () => {
    const input = { firmId: 'firm-a', batchId: 'batch-a', secret: 'test-secret-with-enough-entropy' };
    const token = deriveBatchVerificationToken(input);
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(deriveBatchVerificationToken(input)).toBe(token);
    expect(deriveBatchVerificationToken({ ...input, firmId: 'firm-b' })).not.toBe(token);
    expect(deriveBatchVerificationToken({ ...input, batchId: 'batch-b' })).not.toBe(token);
    expect(hashBatchVerificationToken(token)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashBatchVerificationToken(token)).not.toBe(token);
  });
});

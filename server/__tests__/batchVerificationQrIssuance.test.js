jest.mock('../src/config', () => ({
  jwtSecret: 'test-jwt-secret-with-at-least-32-characters',
  publicAppUrl: 'https://crm.example.test'
}));
jest.mock('../models/BatchProduction', () => ({
  findById: jest.fn(),
  updateOne: jest.fn()
}));
jest.mock('../utils/tenantContext', () => ({ getFirmId: jest.fn() }));
jest.mock('qrcode', () => ({ toDataURL: jest.fn() }));

const BatchProduction = require('../models/BatchProduction');
const QRCode = require('qrcode');
const { getFirmId } = require('../utils/tenantContext');
const {
  deriveBatchVerificationToken,
  hashBatchVerificationToken,
  createBatchVerificationQr
} = require('../services/batchVerificationQr');

const batch = {
  _id: '65a000000000000000000001',
  batchNo: 'AY-2026-001',
  status: 'completed',
  qcStatus: 'approved',
  qcApprovedByUser: '65a000000000000000000002',
  qcApprovedAt: new Date('2026-12-01T10:00:00Z'),
  expiryDate: new Date('2027-12-01T00:00:00Z')
};

function leanResult(value) {
  return { select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(value) }) };
}

describe('batch verification QR issuance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getFirmId.mockReturnValue('65a000000000000000000010');
    QRCode.toDataURL.mockResolvedValue('data:image/png;base64,QRIMAGE');
  });

  test('persists only the token hash and returns a printable BMR QR label after QC signoff, before market release', async () => {
    const token = deriveBatchVerificationToken({
      firmId: '65a000000000000000000010',
      batchId: batch._id,
      secret: 'test-jwt-secret-with-at-least-32-characters'
    });
    const tokenHash = hashBatchVerificationToken(token);
    const issuedAt = new Date('2026-12-07T10:00:00Z');
    BatchProduction.findById
      .mockReturnValueOnce(leanResult({ batchVerification: null }))
      .mockReturnValueOnce(leanResult({ batchVerification: { tokenHash, issuedAt, scanCount: 2 } }));
    BatchProduction.updateOne.mockResolvedValue({ modifiedCount: 1 });

    const result = await createBatchVerificationQr(batch);

    expect(result).toMatchObject({
      status: 'PENDING_RELEASE',
      batchNo: 'AY-2026-001',
      verifyUrl: `https://crm.example.test/verify/batch/${token}`,
      qrImageDataUrl: 'data:image/png;base64,QRIMAGE',
      issuedAt,
      scanCount: 2
    });
    expect(BatchProduction.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: batch._id,
        $or: expect.any(Array)
      }),
      { $set: { 'batchVerification.tokenHash': tokenHash, 'batchVerification.issuedAt': expect.any(Date) } },
      { timestamps: false }
    );
    expect(QRCode.toDataURL).toHaveBeenCalledWith(result.verifyUrl, expect.objectContaining({
      errorCorrectionLevel: 'M',
      width: 320
    }));
  });

  test('marks the existing QR active only after independent market release', async () => {
    const releasedBatch = {
      ...batch,
      releasedBy: '65a000000000000000000003',
      releasedAt: new Date('2026-12-01T11:00:00Z')
    };
    const token = deriveBatchVerificationToken({
      firmId: '65a000000000000000000010',
      batchId: batch._id,
      secret: 'test-jwt-secret-with-at-least-32-characters'
    });
    const tokenHash = hashBatchVerificationToken(token);
    BatchProduction.findById
      .mockReturnValueOnce(leanResult({ batchVerification: { tokenHash, issuedAt: new Date() } }))
      .mockReturnValueOnce(leanResult({ batchVerification: { tokenHash, issuedAt: new Date(), scanCount: 0 } }));
    const result = await createBatchVerificationQr(releasedBatch);
    expect(result.status).toBe('ACTIVE');
  });

  test('does not issue a BMR QR before completed independent QC signoff', async () => {
    const result = await createBatchVerificationQr({ ...batch, qcApprovedAt: null, qcApprovedByUser: null });
    expect(result).toBeNull();
    expect(BatchProduction.findById).not.toHaveBeenCalled();
    expect(QRCode.toDataURL).not.toHaveBeenCalled();
  });

  test('does not regenerate or expose a QR when the stored token hash differs', async () => {
    BatchProduction.findById.mockReturnValueOnce(leanResult({
      batchVerification: { tokenHash: 'f'.repeat(64) }
    }));
    const result = await createBatchVerificationQr(batch);
    expect(result).toBeNull();
    expect(BatchProduction.updateOne).not.toHaveBeenCalled();
    expect(QRCode.toDataURL).not.toHaveBeenCalled();
  });

  test('does not issue a QR for a firmless request or a revoked record', async () => {
    getFirmId.mockReturnValue(null);
    expect(await createBatchVerificationQr(batch)).toBeNull();
    expect(BatchProduction.findById).not.toHaveBeenCalled();

    getFirmId.mockReturnValue('65a000000000000000000010');
    BatchProduction.findById.mockReturnValueOnce(leanResult({
      batchVerification: { tokenHash: null, revokedAt: new Date() }
    }));
    expect(await createBatchVerificationQr(batch)).toBeNull();
    expect(QRCode.toDataURL).not.toHaveBeenCalled();
  });

  test('never issues a label for a batch that is on recall hold', async () => {
    expect(await createBatchVerificationQr({ ...batch, recallHold: { active: true } })).toBeNull();
    expect(BatchProduction.updateOne).not.toHaveBeenCalled();
    expect(QRCode.toDataURL).not.toHaveBeenCalled();
  });
});

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-pack-serialisation';
jest.mock('../models/BatchProduction');
jest.mock('../models/InventoryEntry');
jest.mock('../models/SerializedPack');
jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/requiredIdempotency', () => () => (req, res, next) => next());
const BatchProduction = require('../models/BatchProduction');
const InventoryEntry = require('../models/InventoryEntry');
const SerializedPack = require('../models/SerializedPack');
const { runWithTenant } = require('../utils/tenantContext');
const express = require('express');
const request = require('supertest');
const router = require('../routes/manufacturing/packSerialisation');
const { derivePackVerificationToken, hashPackVerificationToken } = require('../services/packSerialisation');

describe('retail pack serialisation gates', () => {
  let app;
  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { id: '65a000000000000000000003', name: 'QA Releaser', role: 'admin', firmRole: 'admin', firmId: '65a000000000000000000099' };
      runWithTenant({ firmId: '65a000000000000000000099' }, next);
    });
    app.use('/api/batch-productions', router);
  });
  beforeEach(() => jest.clearAllMocks());
  test('derives stable opaque pack tokens scoped to tenant, batch and pack', () => {
    const input = { firmId: 'firm-a', batchId: 'batch-a', packId: 'pack-a', secret: 'test-secret' };
    const token = derivePackVerificationToken(input);
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(derivePackVerificationToken(input)).toBe(token);
    expect(derivePackVerificationToken({ ...input, packId: 'pack-b' })).not.toBe(token);
    expect(derivePackVerificationToken({ ...input, firmId: 'firm-b' })).not.toBe(token);
    expect(hashPackVerificationToken(token)).not.toBe(token);
  });
  test('blocks serialisation before independent QC approval and market release', async () => {
    BatchProduction.findById.mockReturnValue({ select: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue({
      _id: '65a000000000000000000001', batchNo: 'AY-2026-001', status: 'completed', qcStatus: 'pending_qa_review'
    }) });
    const response = await request(app).post('/api/batch-productions/65a000000000000000000001/pack-serialisation/generate').set('Idempotency-Key', 'pack-gate-test');
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PACK_SERIALISATION_RELEASE_REQUIRED');
    expect(InventoryEntry.find).not.toHaveBeenCalled();
  });
  test('rejects fractional stock counts before creating serial records', async () => {
    BatchProduction.findById.mockReturnValue({ select: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue({
      _id: '65a000000000000000000001', batchNo: 'AY-2026-001', productId: '65a000000000000000000010',
      status: 'completed', qcStatus: 'approved', qcApprovedByUser: 'qa', qcApprovedAt: new Date(),
      releasedBy: 'release', releasedAt: new Date(), plannedYields: [], yields: []
    }) });
    InventoryEntry.find.mockReturnValue({ select: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue([
      { _id: '65a000000000000000000020', productId: '65a000000000000000000010', qtyBoxes: 1.5, packing: 10 }
    ]) });
    const response = await request(app).post('/api/batch-productions/65a000000000000000000001/pack-serialisation/generate').set('Idempotency-Key', 'pack-quantity-test');
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('INVALID_PACK_QUANTITY');
    expect(SerializedPack.bulkWrite).not.toHaveBeenCalled();
  });
});

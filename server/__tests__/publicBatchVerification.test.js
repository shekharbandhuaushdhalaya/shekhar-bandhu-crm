const express = require('express');
const request = require('supertest');
const { runWithTenant } = require('../utils/tenantContext');
jest.mock('../models/BatchProduction');
jest.mock('../models/Product');
jest.mock('../models/SystemSettings');
jest.mock('../models/Recall');
const BatchProduction = require('../models/BatchProduction');
const Product = require('../models/Product');
const SystemSettings = require('../models/SystemSettings');
const Recall = require('../models/Recall');
const routes = require('../routes/public/batchVerification');

describe('public batch verification privacy and status', () => {
  let app;
  beforeAll(() => {
    app = express();
    app.use((req, res, next) => runWithTenant({ firmId: '65a000000000000000000099', public: true }, next));
    app.use('/api/public/batch-verification', routes);
  });
  beforeEach(() => jest.clearAllMocks());
  test('returns only consumer medicine, batch and manufacturer allowlist', async () => {
    BatchProduction.findOne.mockReturnValue({ select: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue({
      _id: '65a000000000000000000002', batchNo: 'AY-2026-001', productId: '65a000000000000000000001', status: 'completed',
      qcStatus: 'approved', qcApprovedByUser: 'qa', qcApprovedAt: new Date('2026-12-01T10:00:00Z'),
      releasedBy: 'release', releasedAt: new Date('2026-12-01T11:00:00Z'),
      mfgDate: new Date('2026-12-01'), expiryDate: new Date('2027-12-01'),
      batchVerification: { revokedAt: null }, bomSnapshot: { ingredients: [{ rawMaterialId: 'private-material' }] }, rawMaterialCost: 5000
    }) });
    Product.findById.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({
      name: 'Test Ayurvedic Medicine', sku: 'AY-001', category: 'Ayurvedic',
      description: 'Test product description', ingredients: 'Approved public ingredients',
      size: '60 tablets', mrp: 120, vendorName: 'Private Supplier'
    }) }) });
    SystemSettings.findOne.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({
      firmName: 'Shekhar Bandhu', firmAddress: 'Varanasi', manufacturingLicenseNo: 'AY-123'
    }) }) });
    Recall.findOne.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }) });
    BatchProduction.updateOne.mockResolvedValue({ modifiedCount: 1 });
    const res = await request(app).get('/api/public/batch-verification/' + 'a'.repeat(64));
    expect(res.status).toBe(200);
    expect(res.body.verificationStatus).toBe('VERIFIED');
    expect(res.body.medicine.name).toBe('Test Ayurvedic Medicine');
    expect(res.body.batch.batchNo).toBe('AY-2026-001');
    expect(res.body.manufacturer.manufacturingLicenseNo).toBe('AY-123');
    expect(BatchProduction.updateOne).toHaveBeenCalledWith(expect.objectContaining({ _id: expect.anything() }), expect.objectContaining({ $inc: { 'batchVerification.scanCount': 1 } }), { timestamps: false });
    expect(JSON.stringify(res.body)).not.toContain('private-material');
    expect(JSON.stringify(res.body)).not.toContain('5000');
    expect(JSON.stringify(res.body)).not.toContain('Private Supplier');
  });
  test('keeps a QC-approved but not-yet-released batch in NOT_RELEASED state', async () => {
    BatchProduction.findOne.mockReturnValue({ select: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue({
      _id: '65a000000000000000000004', batchNo: 'AY-2026-002', productId: '65a000000000000000000001',
      status: 'completed', qcStatus: 'approved', qcApprovedByUser: 'qa',
      qcApprovedAt: new Date('2026-12-01T10:00:00Z'), releasedBy: null, releasedAt: null,
      batchVerification: { revokedAt: null }, expiryDate: new Date('2027-12-01')
    }) });
    Product.findById.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ name: 'Medicine' }) }) });
    SystemSettings.findOne.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({}) }) });
    Recall.findOne.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }) });
    BatchProduction.updateOne.mockResolvedValue({ modifiedCount: 1 });
    const res = await request(app).get('/api/public/batch-verification/' + 'c'.repeat(64));
    expect(res.status).toBe(200);
    expect(res.body.verificationStatus).toBe('NOT_RELEASED');
    expect(res.body.verified).toBe(false);
  });

  test('fails closed when a released batch has no valid expiry date', async () => {
    BatchProduction.findOne.mockReturnValue({ select: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue({
      _id: '65a000000000000000000005', batchNo: 'AY-2026-003', productId: '65a000000000000000000001',
      status: 'completed', qcStatus: 'approved', qcApprovedByUser: 'qa', qcApprovedAt: new Date(),
      releasedBy: 'release', releasedAt: new Date(), batchVerification: { revokedAt: null },
      expiryDate: null
    }) });
    Product.findById.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ name: 'Medicine' }) }) });
    SystemSettings.findOne.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({}) }) });
    Recall.findOne.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }) });
    BatchProduction.updateOne.mockResolvedValue({ modifiedCount: 1 });
    const res = await request(app).get('/api/public/batch-verification/' + 'd'.repeat(64));
    expect(res.status).toBe(200);
    expect(res.body.verificationStatus).toBe('EXPIRY_UNKNOWN');
    expect(res.body.verified).toBe(false);
    expect(res.body.batch.expiryDate).toBeNull();
  });

  test('marks recalled batches as not verified', async () => {
    BatchProduction.findOne.mockReturnValue({ select: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue({
      _id: '65a000000000000000000003', batchNo: 'AY-2026-001', productId: '65a000000000000000000001',
      status: 'completed', qcStatus: 'approved', qcApprovedByUser: 'qa', qcApprovedAt: new Date(),
      releasedBy: 'release', releasedAt: new Date(), batchVerification: { revokedAt: null },
      expiryDate: new Date('2027-01-01')
    }) });
    Product.findById.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ name: 'Medicine' }) }) });
    SystemSettings.findOne.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({}) }) });
    Recall.findOne.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ recallNo: 'RCL-1' }) }) });
    BatchProduction.updateOne.mockResolvedValue({ modifiedCount: 1 });
    const res = await request(app).get('/api/public/batch-verification/' + 'b'.repeat(64));
    expect(res.status).toBe(200);
    expect(res.body.verificationStatus).toBe('RECALLED');
    expect(res.body.verified).toBe(false);
  });
  test('rejects malformed tokens before database lookup', async () => {
    const res = await request(app).get('/api/public/batch-verification/not-a-token');
    expect(res.status).toBe(404);
    expect(BatchProduction.findOne).not.toHaveBeenCalled();
  });
  const mockBatch = (overrides = {}) => {
    BatchProduction.findOne.mockReturnValue({ select: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue({
      _id: '65a000000000000000000010', batchNo: 'AY-2026-010', productId: '65a000000000000000000001', status: 'completed',
      qcStatus: 'approved', qcApprovedByUser: 'qa', qcApprovedAt: new Date('2026-01-01T10:00:00Z'),
      releasedBy: 'release', releasedAt: new Date('2026-01-01T11:00:00Z'),
      mfgDate: new Date('2026-01-01'), expiryDate: new Date('2099-01-01'), batchVerification: { revokedAt: null }, ...overrides
    }) });
    Product.findById.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ name: 'Medicine' }) }) });
    SystemSettings.findOne.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({}) }) });
    Recall.findOne.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }) });
    BatchProduction.updateOne.mockResolvedValue({ modifiedCount: 1 });
  };
  const scan = () => request(app).get('/api/public/batch-verification/' + 'b'.repeat(64));

  test('an expired released batch is EXPIRED and never verified', async () => {
    mockBatch({ expiryDate: new Date('2020-01-01') });
    const res = await scan();
    expect(res.body).toMatchObject({ verificationStatus: 'EXPIRED', verified: false });
  });

  test('a revoked QR is REVOKED even when the batch is otherwise released', async () => {
    mockBatch({ batchVerification: { revokedAt: new Date('2026-06-01') } });
    const res = await scan();
    expect(res.body).toMatchObject({ verificationStatus: 'REVOKED', verified: false });
  });

  test('a recall hold without a Recall document reports HELD, not RECALLED', async () => {
    mockBatch({ recallHold: { active: true } });
    const res = await scan();
    expect(res.body).toMatchObject({ verificationStatus: 'HELD', verified: false });
  });

  test('revocation takes precedence over recall and expiry takes precedence over release', async () => {
    mockBatch({ batchVerification: { revokedAt: new Date() }, recallHold: { active: true }, expiryDate: new Date('2020-01-01') });
    expect((await scan()).body.verificationStatus).toBe('REVOKED');
  });

  test('looks the batch up by token hash only, so the raw token is never queried or stored', async () => {
    mockBatch();
    const token = 'b'.repeat(64);
    await scan();
    const filter = BatchProduction.findOne.mock.calls[0][0];
    const queried = JSON.stringify(filter);
    expect(filter).toHaveProperty(['batchVerification.tokenHash']);
    expect(filter['batchVerification.tokenHash']).toMatch(/^[a-f0-9]{64}$/);
    expect(queried).not.toContain(token);
    expect(BatchProduction.updateOne.mock.calls[0][0]['batchVerification.tokenHash']).toBe(filter['batchVerification.tokenHash']);
  });

  test('every database lookup runs inside the public firm context, so another firm token is simply not found', async () => {
    const seenFirms = [];
    BatchProduction.findOne.mockImplementation(() => {
      seenFirms.push(require('../utils/tenantContext').getFirmId());
      return { select: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(null) };
    });
    const res = await scan();
    expect(res.status).toBe(404);
    expect(seenFirms).toEqual(['65a000000000000000000099']);
    expect(Product.findById).not.toHaveBeenCalled();
  });

  test('non-hex tokens are rejected before any database access', async () => {
    const res = await request(app).get('/api/public/batch-verification/' + 'z'.repeat(64));
    expect(res.status).toBe(404);
    expect(BatchProduction.findOne).not.toHaveBeenCalled();
  });

  test('a held batch reports HELD without leaking the internal hold reason', async () => {
    BatchProduction.findOne.mockReturnValue({ select: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue({
      _id: '65a000000000000000000006', batchNo: 'AY-2026-004', productId: '65a000000000000000000001',
      status: 'completed', qcStatus: 'approved', qcApprovedByUser: 'qa',
      qcApprovedAt: new Date('2026-12-01T10:00:00Z'), releasedBy: 'release',
      releasedAt: new Date('2026-12-01T11:00:00Z'), expiryDate: new Date('2027-12-01'),
      recallHold: { active: true, reason: 'internal stability failure' },
      batchVerification: { revokedAt: null }
    }) });
    Product.findById.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ name: 'Medicine' }) }) });
    SystemSettings.findOne.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({}) }) });
    Recall.findOne.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }) });
    BatchProduction.updateOne.mockResolvedValue({ modifiedCount: 1 });

    const res = await request(app).get('/api/public/batch-verification/' + 'd'.repeat(64));
    expect(res.status).toBe(200);
    expect(res.body.verificationStatus).toBe('HELD');
    expect(res.body.verified).toBe(false);
    expect(JSON.stringify(res.body)).not.toContain('internal stability failure');
  });

  test('a QC-rejected batch reports REJECTED', async () => {
    BatchProduction.findOne.mockReturnValue({ select: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue({
      _id: '65a000000000000000000007', batchNo: 'AY-2026-005', productId: '65a000000000000000000001',
      status: 'completed', qcStatus: 'rejected', qcApprovedByUser: null,
      qcApprovedAt: null, releasedBy: null, releasedAt: null, expiryDate: new Date('2027-12-01'),
      batchVerification: { revokedAt: null }
    }) });
    Product.findById.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ name: 'Medicine' }) }) });
    SystemSettings.findOne.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({}) }) });
    Recall.findOne.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }) });
    BatchProduction.updateOne.mockResolvedValue({ modifiedCount: 1 });

    const res = await request(app).get('/api/public/batch-verification/' + 'e'.repeat(64));
    expect(res.status).toBe(200);
    expect(res.body.verificationStatus).toBe('REJECTED');
    expect(res.body.verified).toBe(false);
  });
});

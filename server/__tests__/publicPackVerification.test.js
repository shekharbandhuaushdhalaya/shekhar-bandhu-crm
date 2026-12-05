jest.mock('../models/SerializedPack');
jest.mock('../models/BatchProduction');
jest.mock('../models/Product');
jest.mock('../models/SystemSettings');
jest.mock('../models/Recall');
const SerializedPack = require('../models/SerializedPack');
const BatchProduction = require('../models/BatchProduction');
const Product = require('../models/Product');
const SystemSettings = require('../models/SystemSettings');
const Recall = require('../models/Recall');
const { runWithTenant } = require('../utils/tenantContext');
const express = require('express');
const request = require('supertest');
const router = require('../routes/public/packVerification');

describe('public pack verification', () => {
  let app;
  beforeAll(() => {
    app = express();
    app.use((req, res, next) => runWithTenant({ firmId: '65a000000000000000000099', public: true }, next));
    app.use('/api/public/pack-verification', router);
  });
  beforeEach(() => jest.clearAllMocks());
  test('returns public allowlist and increments aggregate scan telemetry without timestamps', async () => {
    SerializedPack.findOne.mockReturnValue({ select: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue({
      _id: '65a000000000000000000030', serial: 'PK-000000000030', batchNo: 'AY-2026-001',
      batchId: '65a000000000000000000001', productId: '65a000000000000000000010', status: 'active', scanCount: 2
    }) });
    BatchProduction.findById.mockReturnValue({ select: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue({
      batchNo: 'AY-2026-001', status: 'completed', qcStatus: 'approved', qcApprovedByUser: 'qa', qcApprovedAt: new Date(),
      releasedBy: 'release', releasedAt: new Date(), mfgDate: new Date('2026-12-01'), expiryDate: new Date('2027-12-01'),
      batchVerification: { revokedAt: null }, bomSnapshot: { ingredients: [{ rawMaterialId: 'private' }] }, rawMaterialCost: 5000
    }) });
    Product.findById.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({
      name: 'Medicine', sku: 'AY-001', ingredients: 'Public ingredients', size: '60 tablets', mrp: 120, vendorName: 'Private supplier'
    }) }) });
    SystemSettings.findOne.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({
      firmName: 'Manufacturer', firmAddress: 'Varanasi', manufacturingLicenseNo: 'AY-123'
    }) }) });
    Recall.findOne.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }) });
    SerializedPack.updateOne.mockResolvedValue({ modifiedCount: 1 });
    const response = await request(app).get('/api/public/pack-verification/' + 'a'.repeat(64));
    expect(response.status).toBe(200);
    expect(response.body.verificationStatus).toBe('VERIFIED');
    expect(response.body.pack.scanCount).toBe(3);
    expect(SerializedPack.updateOne).toHaveBeenCalledWith(
      { _id: '65a000000000000000000030', tokenHash: expect.any(String) },
      { $inc: { scanCount: 1 }, $set: { lastScannedAt: expect.any(Date) } },
      { timestamps: false }
    );
    expect(JSON.stringify(response.body)).not.toContain('private');
    expect(JSON.stringify(response.body)).not.toContain('5000');
    expect(JSON.stringify(response.body)).not.toContain('Private supplier');
  });
  test('rejects malformed token before database access', async () => {
    const response = await request(app).get('/api/public/pack-verification/not-a-token');
    expect(response.status).toBe(404);
    expect(SerializedPack.findOne).not.toHaveBeenCalled();
  });
});

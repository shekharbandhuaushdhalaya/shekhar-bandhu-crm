const express = require('express');
const request = require('supertest');

jest.mock('../models/VendorQualification');
jest.mock('../models/Vendor');
jest.mock('../models/RawMaterial');
jest.mock('../models/RolePermission');

const RolePermission = require('../models/RolePermission');

const VendorQualification = require('../models/VendorQualification');
const Vendor = require('../models/Vendor');
const RawMaterial = require('../models/RawMaterial');
const router = require('../routes/manufacturing/vendorQualifications');

describe('Independent supplier qualification verification', () => {
  let app;
  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { id: req.headers['x-user-id'] || 'auditor-1', name: req.headers['x-user-name'] || 'Supplier Auditor', role: 'admin' };
      next();
    });
    app.use('/api/vendor-qualifications', router);
  });
  beforeEach(() => { jest.clearAllMocks(); RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] }); });

  test('records an audit as pending verification even when auditor proposes approval', async () => {
    Vendor.findById.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ company: 'Herbal Supplier' }) }) });
    RawMaterial.find.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([{ _id: '507f191e810c19729de860ea' }] ) }) });
    VendorQualification.create.mockImplementation(async value => value);
    const response = await request(app).post('/api/vendor-qualifications').send({
      vendorId: '507f1f77bcf86cd799439011',
      qualificationStatus: 'approved',
      nextAuditDue: new Date(Date.now() + 86400000).toISOString(),
      rawMaterialIds: ['507f191e810c19729de860ea'],
      documents: [{ name: 'GMP certificate', url: 'evidence://supplier/gmp-certificate' }]
    });
    expect(response.status).toBe(201);
    expect(VendorQualification.create).toHaveBeenCalledWith(expect.objectContaining({
      qualificationStatus: 'pending_verification',
      proposedQualificationStatus: 'approved',
      auditedByUserId: 'auditor-1'
    }));
  });

  test('requires named supporting evidence before creating an audit', async () => {
    Vendor.findById.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ company: 'Herbal Supplier' }) }) });
    RawMaterial.find.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([{ _id: '507f191e810c19729de860ea' }]) }) });
    const response = await request(app).post('/api/vendor-qualifications').send({ vendorId: '507f1f77bcf86cd799439011', nextAuditDue: new Date(Date.now() + 86400000).toISOString(), rawMaterialIds: ['507f191e810c19729de860ea'] });
    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/evidence reference/i);
    expect(VendorQualification.create).not.toHaveBeenCalled();
  });

  test('rejects duplicate or excessive raw-material references before lookups', async () => {
    const duplicate = await request(app).post('/api/vendor-qualifications').send({
      vendorId: '507f1f77bcf86cd799439011',
      nextAuditDue: new Date(Date.now() + 86400000).toISOString(),
      rawMaterialIds: ['507f191e810c19729de860ea', '507f191e810c19729de860ea'],
      documents: [{ name: 'GMP certificate', url: 'evidence://supplier/gmp' }]
    });
    const excessive = await request(app).post('/api/vendor-qualifications').send({
      vendorId: '507f1f77bcf86cd799439011',
      nextAuditDue: new Date(Date.now() + 86400000).toISOString(),
      rawMaterialIds: Array.from({ length: 101 }, (_, i) => (i + 1).toString(16).padStart(24, '0')),
      documents: [{ name: 'GMP certificate', url: 'evidence://supplier/gmp' }]
    });
    expect(duplicate.status).toBe(400);
    expect(excessive.status).toBe(400);
    expect(Vendor.findById).not.toHaveBeenCalled();
    expect(RawMaterial.find).not.toHaveBeenCalled();
  });

  test('rejects oversized evidence and findings instead of silently truncating', async () => {
    const response = await request(app).post('/api/vendor-qualifications').send({
      vendorId: '507f1f77bcf86cd799439011',
      nextAuditDue: new Date(Date.now() + 86400000).toISOString(),
      rawMaterialIds: ['507f191e810c19729de860ea'],
      documents: [{ name: 'G'.repeat(201), url: 'evidence://supplier/gmp' }]
    });
    expect(response.status).toBe(400);
    expect(Vendor.findById).not.toHaveBeenCalled();
    const tooManyDocuments = await request(app).post('/api/vendor-qualifications').send({
      vendorId: '507f1f77bcf86cd799439011',
      nextAuditDue: new Date(Date.now() + 86400000).toISOString(),
      rawMaterialIds: ['507f191e810c19729de860ea'],
      documents: Array.from({ length: 21 }, (_, i) => ({ name: `Evidence ${i}`, url: 'evidence://supplier/gmp' }))
    });
    expect(tooManyDocuments.status).toBe(400);
    expect(Vendor.findById).not.toHaveBeenCalled();
  });

  test('rejects malformed qualification IDs before database lookup', async () => {
    const response = await request(app).patch('/api/vendor-qualifications/not-an-id/verify').send({ verificationNotes: 'Reviewed' });
    expect(response.status).toBe(400);
    expect(VendorQualification.findById).not.toHaveBeenCalled();
  });

  test('rejects future audit dates before reference lookups', async () => {
    const response = await request(app).post('/api/vendor-qualifications').send({
      vendorId: '507f1f77bcf86cd799439011',
      auditDate: new Date(Date.now() + 86400000).toISOString(),
      nextAuditDue: new Date(Date.now() + 172800000).toISOString(),
      rawMaterialIds: ['507f191e810c19729de860ea'],
      documents: [{ name: 'GMP certificate', url: 'evidence://supplier/gmp' }]
    });
    expect(response.status).toBe(400);
    expect(Vendor.findById).not.toHaveBeenCalled();
    expect(RawMaterial.find).not.toHaveBeenCalled();
  });

  test('bounds independent verification notes', async () => {
    VendorQualification.findById.mockResolvedValue({
      _id: '507f1f77bcf86cd799439014', qualificationStatus: 'pending_verification',
      proposedQualificationStatus: 'approved', auditedByUserId: 'auditor-1',
      documents: [{ name: 'GMP certificate', url: 'evidence://supplier/gmp' }],
      nextAuditDue: new Date(Date.now() + 86400000)
    });
    const response = await request(app).patch('/api/vendor-qualifications/507f1f77bcf86cd799439014/verify')
      .set('x-user-id', 'reviewer-2').send({ verificationNotes: 'N'.repeat(2001) });
    expect(response.status).toBe(400);
    expect(VendorQualification.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('prevents the auditor from verifying their own qualification', async () => {
    VendorQualification.findById.mockResolvedValue({
      _id: '507f1f77bcf86cd799439014', qualificationStatus: 'pending_verification',
      proposedQualificationStatus: 'approved', auditedByUserId: 'auditor-1',
      documents: [{ name: 'GMP certificate', url: 'evidence://supplier/gmp' }], save: jest.fn()
    });
    const response = await request(app).patch('/api/vendor-qualifications/507f1f77bcf86cd799439014/verify').send({});
    expect(response.status).toBe(403);
    expect(response.body.code).toBe('SUPPLIER_QUALIFICATION_MAKER_CHECKER_REQUIRED');
  });

  test('does not approve an audit without supporting evidence references', async () => {
    const record = { _id: '507f1f77bcf86cd799439014', qualificationStatus: 'pending_verification', proposedQualificationStatus: 'approved', auditedByUserId: 'auditor-1', documents: [], save: jest.fn() };
    VendorQualification.findById.mockResolvedValue(record);
    const response = await request(app).patch('/api/vendor-qualifications/507f1f77bcf86cd799439014/verify').set('x-user-id', 'reviewer-2').send({ verificationNotes: 'Reviewed' });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('SUPPLIER_QUALIFICATION_EVIDENCE_REQUIRED');
    expect(record.save).not.toHaveBeenCalled();
  });

  test('allows a different reviewer through one atomic pending-state transition', async () => {
    VendorQualification.findById.mockResolvedValue({
      _id: '507f1f77bcf86cd799439014', qualificationStatus: 'pending_verification',
      proposedQualificationStatus: 'approved', auditedByUserId: 'auditor-1',
      documents: [{ name: 'GMP certificate', url: 'evidence://supplier/gmp' }],
      nextAuditDue: new Date(Date.now() + 86400000)
    });
    VendorQualification.findOneAndUpdate.mockResolvedValue({
      _id: '507f1f77bcf86cd799439014', qualificationStatus: 'approved',
      verifiedByUserId: 'reviewer-2', verifiedAt: new Date()
    });
    const response = await request(app).patch('/api/vendor-qualifications/507f1f77bcf86cd799439014/verify').set('x-user-id', 'reviewer-2').set('x-user-name', 'Independent Reviewer').send({ verificationNotes: 'Documents checked' });
    expect(response.status).toBe(200);
    expect(response.body.qualificationStatus).toBe('approved');
    expect(response.body.verifiedByUserId).toBe('reviewer-2');
    expect(VendorQualification.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ _id: '507f1f77bcf86cd799439014', qualificationStatus: 'pending_verification' }),
      expect.objectContaining({ $set: expect.objectContaining({ verifiedByUserId: 'reviewer-2' }) }),
      { returnDocument: 'after', runValidators: true }
    );
  });

  test('returns conflict when another reviewer wins the concurrent verification race', async () => {
    VendorQualification.findById.mockResolvedValue({
      _id: '507f1f77bcf86cd799439014', qualificationStatus: 'pending_verification',
      proposedQualificationStatus: 'approved', auditedByUserId: 'auditor-1',
      documents: [{ name: 'GMP certificate', url: 'evidence://supplier/gmp' }],
      nextAuditDue: new Date(Date.now() + 86400000)
    });
    VendorQualification.findOneAndUpdate.mockResolvedValue(null);
    const response = await request(app).patch('/api/vendor-qualifications/507f1f77bcf86cd799439014/verify').set('x-user-id', 'reviewer-2').send({ verificationNotes: 'Documents checked' });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('SUPPLIER_QUALIFICATION_CONCURRENT_REVIEW');
  });
  test('rejects unsupported and operator-style supplier qualification filters before querying', async () => {
    const response = await request(app).get('/api/vendor-qualifications').query({ status: { $ne: 'disqualified' } });
    expect(response.status).toBe(400);
    expect(VendorQualification.find).not.toHaveBeenCalled();
  });

  test('validates supplier qualification identifiers and status filters', async () => {
    const invalidId = await request(app).get('/api/vendor-qualifications?vendorId=not-an-id');
    const invalidStatus = await request(app).get('/api/vendor-qualifications?status=unknown');
    expect(invalidId.status).toBe(400);
    expect(invalidStatus.status).toBe(400);
    expect(VendorQualification.find).not.toHaveBeenCalled();
  });

  test('keeps the legacy array response while bounding qualification history to 100 records', async () => {
    const records = [{ _id: '507f1f77bcf86cd799439014' }];
    const lean = jest.fn().mockResolvedValue(records);
    const limit = jest.fn().mockReturnValue({ lean });
    const skip = jest.fn().mockReturnValue({ limit });
    const sort = jest.fn().mockReturnValue({ skip });
    VendorQualification.find.mockReturnValue({ sort });
    VendorQualification.countDocuments.mockResolvedValue(records.length);
    const response = await request(app).get('/api/vendor-qualifications?vendorId=507f1f77bcf86cd799439011&status=approved');
    expect(response.status).toBe(200);
    expect(response.body).toEqual(records);
    expect(VendorQualification.find).toHaveBeenCalledWith({ vendorId: expect.any(require('mongoose').Types.ObjectId), qualificationStatus: 'approved' });
    expect(sort).toHaveBeenCalledWith({ auditDate: -1, _id: -1 });
    expect(limit).toHaveBeenCalledWith(100);
  });

  test('pages the qualification register and reports its total', async () => {
    const records = [{ _id: '507f1f77bcf86cd799439014' }];
    const lean = jest.fn().mockResolvedValue(records);
    const limit = jest.fn().mockReturnValue({ lean });
    const skip = jest.fn().mockReturnValue({ limit });
    const sort = jest.fn().mockReturnValue({ skip });
    VendorQualification.find.mockReturnValue({ sort });
    VendorQualification.countDocuments.mockResolvedValue(230);

    const response = await request(app).get('/api/vendor-qualifications?page=2&limit=50');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ items: records, total: 230, page: 2, limit: 50, totalPages: 5 });
    expect(skip).toHaveBeenCalledWith(50);
    expect(response.headers['x-total-count']).toBe('230');
  });

});

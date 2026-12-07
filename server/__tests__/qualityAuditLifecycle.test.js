const express = require('express');
const request = require('supertest');

jest.mock('../models/InternalAudit');
jest.mock('../models/TrainingRecord');
jest.mock('../models/User');
jest.mock('../models/UserFirm');
jest.mock('../models/Warehouse');
jest.mock('../models/RolePermission');

const InternalAudit = require('../models/InternalAudit');
const TrainingRecord = require('../models/TrainingRecord');
const User = require('../models/User');
const UserFirm = require('../models/UserFirm');
const Warehouse = require('../models/Warehouse');
const RolePermission = require('../models/RolePermission');
const router = require('../routes/manufacturing/qualityAudits');

describe('Manufacturing quality audit lifecycle validation', () => {
  let app;
  const userId = '507f1f77bcf86cd799439011';
  const auditId = '507f1f77bcf86cd799439022';
  let audit;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { id: userId, name: 'QA Auditor', role: 'admin', firmId: '507f1f77bcf86cd799439099' };
      next();
    });
    app.use('/api/manufacturing/quality-audits', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });
    Warehouse.exists = jest.fn().mockResolvedValue({ _id: userId });
    UserFirm.exists = jest.fn().mockResolvedValue({ _id: userId });
    audit = {
      _id: auditId, status: 'scheduled', scheduledDate: new Date(Date.now() - 86400000),
      findings: [], save: jest.fn().mockResolvedValue(true)
    };
  });

  test('rejects operator-style filters and malformed manufacturing unit IDs', async () => {
    const injected = await request(app).get('/api/manufacturing/quality-audits/internal-audits?status[$ne]=completed');
    expect(injected.status).toBe(400);
    const malformed = await request(app).get('/api/manufacturing/quality-audits/internal-audits?manufacturingUnitId=bad-id');
    expect(malformed.status).toBe(400);
    expect(InternalAudit.find).not.toHaveBeenCalled();
  });

  test('rejects malformed auditor lists and oversized findings before creating an audit', async () => {
    const malformed = await request(app).post('/api/manufacturing/quality-audits/internal-audits').send({
      manufacturingUnitId: userId, scheduledDate: new Date(), auditors: ['not-an-id']
    });
    expect(malformed.status).toBe(400);
    const oversized = await request(app).post('/api/manufacturing/quality-audits/internal-audits').send({
      manufacturingUnitId: userId, scheduledDate: new Date(),
      findings: Array.from({ length: 101 }, () => ({ area: 'Line', observation: 'Observation' }))
    });
    expect(oversized.status).toBe(400);
    expect(InternalAudit.create).not.toHaveBeenCalled();
  });

  test('requires a valid completion date and prevents reopening completed audits', async () => {
    InternalAudit.findById.mockResolvedValue(audit);
    const missingDate = await request(app).patch(`/api/manufacturing/quality-audits/internal-audits/${auditId}`).send({ status: 'completed' });
    expect(missingDate.status).toBe(400);
    expect(audit.save).not.toHaveBeenCalled();

    audit.status = 'completed';
    const reopen = await request(app).patch(`/api/manufacturing/quality-audits/internal-audits/${auditId}`).send({ status: 'in_progress' });
    expect(reopen.status).toBe(409);
    expect(audit.save).not.toHaveBeenCalled();
  });

  test('legacy training endpoint enforces the same identity and evidence fields as canonical intake', async () => {
    const missingEvidence = await request(app).post('/api/manufacturing/quality-audits/training-records').send({
      userId, topic: 'GMP', trainedOn: new Date(Date.now() - 1000)
    });
    expect(missingEvidence.status).toBe(400);
    expect(User.findById).not.toHaveBeenCalled();

    User.findById.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ name: 'Operator One' }) }) });
    TrainingRecord.create.mockResolvedValue({ status: 'pending_verification' });
    const valid = await request(app).post('/api/manufacturing/quality-audits/training-records').send({
      userId, topic: 'GMP', trainedOn: new Date(Date.now() - 1000),
      validUntil: new Date(Date.now() + 86400000), certificateRef: 'evidence/GMP.pdf'
    });
    expect(valid.status).toBe(201);
    expect(TrainingRecord.create).toHaveBeenCalledWith(expect.objectContaining({
      trainedByUser: userId, status: 'pending_verification', certificateRef: 'evidence/GMP.pdf'
    }));
  });
});

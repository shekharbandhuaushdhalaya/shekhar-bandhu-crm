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

const FIRM_ID = '507f1f77bcf86cd799439099';
const OPERATOR_ID = '507f1f77bcf86cd799439011';
const AUDIT_ID = '507f1f77bcf86cd799439022';

// The authorize middleware caches permissions per firm and role, so each scenario uses its own
// role rather than re-mocking the same key and reading a stale grant.
function appFor({ role = 'auditor', firmId = FIRM_ID } = {}) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = { id: OPERATOR_ID, name: 'QA Auditor', role, firmId };
    next();
  });
  app.use('/api/manufacturing/quality-audits', router);
  return app;
}

const grant = (permissions) => {
  RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions, mfaPermissions: [] });
};

describe('Quality audit operator directory and register payloads', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Warehouse.exists = jest.fn().mockResolvedValue({ _id: OPERATOR_ID });
    UserFirm.exists = jest.fn().mockResolvedValue({ _id: OPERATOR_ID });
  });

  test('lists only the active members of the caller firm', async () => {
    grant(['manufacturing:audit']);
    UserFirm.find.mockReturnValue({
      select: () => ({
        limit: () => ({
          lean: async () => [{ userId: 'a1' }, { userId: 'a2' }],
        }),
      }),
    });
    User.find.mockReturnValue({
      limit: () => ({
        select: () => ({
          sort: () => ({
            lean: async () => [{ _id: 'a1', name: 'Asha', role: 'operator' }, { _id: 'a2', name: 'Bilal', role: 'qa' }],
          }),
        }),
      }),
    });

    const res = await request(appFor({ role: 'audit-lead' })).get('/api/manufacturing/quality-audits/operators');

    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ _id: 'a1', name: 'Asha', role: 'operator' }, { _id: 'a2', name: 'Bilal', role: 'qa' }]);
    expect(UserFirm.find).toHaveBeenCalledWith({ firmId: FIRM_ID, active: true });
    expect(User.find).toHaveBeenCalledWith({ _id: { $in: ['a1', 'a2'] } });
  });

  test('refuses the operator directory without the audit permission', async () => {
    grant(['manufacturing:view']);
    const res = await request(appFor({ role: 'read-only-viewer' })).get('/api/manufacturing/quality-audits/operators');
    expect(res.status).toBe(403);
    expect(User.find).not.toHaveBeenCalled();
  });

  test('refuses the operator directory without a firm context', async () => {
    grant(['manufacturing:audit']);
    const res = await request(appFor({ role: 'auditor-without-firm', firmId: null }))
      .get('/api/manufacturing/quality-audits/operators');
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/firm context/i);
    expect(User.find).not.toHaveBeenCalled();
  });

  test('accepts the audit payload the compliance screen sends', async () => {
    grant(['manufacturing:audit']);
    InternalAudit.create.mockResolvedValue({ _id: AUDIT_ID, status: 'scheduled' });

    const res = await request(appFor()).post('/api/manufacturing/quality-audits/internal-audits').send({
      manufacturingUnitId: OPERATOR_ID,
      scheduledDate: '2026-05-04',
      scope: '  Dispensing and granulation  ',
    });

    expect(res.status).toBe(201);
    expect(InternalAudit.create).toHaveBeenCalledWith(expect.objectContaining({
      scope: 'Dispensing and granulation',
      status: 'scheduled',
    }));
  });

  test('accepts the completion payload the screen sends, findings included', async () => {
    grant(['manufacturing:audit']);
    const audit = {
      _id: AUDIT_ID,
      status: 'in_progress',
      scheduledDate: new Date('2026-05-04T00:00:00.000Z'),
      findings: [],
      save: jest.fn().mockResolvedValue(true),
    };
    InternalAudit.findById.mockResolvedValue(audit);

    const res = await request(appFor()).patch(`/api/manufacturing/quality-audits/internal-audits/${AUDIT_ID}`).send({
      status: 'completed',
      completedDate: new Date().toISOString().slice(0, 10),
      findings: [{ area: 'Dispensing balance log', observation: 'One entry unsigned', severity: 'major' }],
    });

    expect(res.status).toBe(200);
    expect(audit.status).toBe('completed');
    expect(audit.findings).toEqual([
      { area: 'Dispensing balance log', observation: 'One entry unsigned', severity: 'major' },
    ]);
    expect(audit.save).toHaveBeenCalled();
  });

  test('accepts the training payload the screen sends', async () => {
    grant(['manufacturing:audit']);
    User.findById = jest.fn().mockReturnValue({
      select: () => ({ lean: async () => ({ _id: OPERATOR_ID, name: 'Asha' }) }),
    });
    TrainingRecord.create.mockResolvedValue({ _id: 'trn-1', status: 'pending_verification' });

    const res = await request(appFor()).post('/api/manufacturing/quality-audits/training-records').send({
      userId: OPERATOR_ID,
      topic: 'GMP gowning and hygiene',
      trainedOn: new Date(Date.now() - 86400000).toISOString().slice(0, 10),
      validUntil: new Date(Date.now() + 200 * 86400000).toISOString().slice(0, 10),
      certificateRef: 'TRN-2026-014',
    });

    expect(res.status).toBe(201);
    expect(TrainingRecord.create).toHaveBeenCalledWith(expect.objectContaining({
      topic: 'GMP gowning and hygiene',
      certificateRef: 'TRN-2026-014',
      trainedBy: 'QA Auditor',
      status: 'pending_verification',
    }));
  });
});

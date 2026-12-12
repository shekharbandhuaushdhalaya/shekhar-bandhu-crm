const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => {
  // Suites stub only the pieces they need; alias the OR-helper so the
  // batch stage route registers without a dedicated stub.
  const mod = ({
  authorize: jest.fn(() => (req, _res, next) => next()),
  getRolePermissions: jest.fn()
});
  mod.authorizeAny = mod.authorize;
  return mod;
});
jest.mock('../middleware/idempotency', () => (_req, _res, next) => next());
jest.mock('../middleware/requiredIdempotency', () => (_req, _res, next) => next());
jest.mock('../models/BatchProduction');
jest.mock('../models/AuditLog');

const { getRolePermissions } = require('../middleware/authorize');
const BatchProduction = require('../models/BatchProduction');
const AuditLog = require('../models/AuditLog');
const router = require('../routes/manufacturing/batchProductions');

const BATCH_ID = '507f1f77bcf86cd799439011';
const USER_ID = '507f1f77bcf86cd799439099';
const baseBatch = (extra = {}) => ({
  _id: BATCH_ID, batchNo: 'BN-1', status: 'in_progress', releasedBy: null, updatedAt: new Date('2026-12-10T00:00:00Z'),
  stages: [{ name: 'Granulation', chemistSignature: null, qaSignature: null }], ...extra
});

describe('BMR e-signature and controlled correction audit trail', () => {
  let app;
  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.user = { id: USER_ID, name: 'Asha QA', email: 'qa@example.com', role: 'user', firmRole: 'qa', firmId: 'firm-1' }; next(); });
    app.use('/api/batch-productions', router);
  });
  beforeEach(() => {
    jest.clearAllMocks();
    getRolePermissions.mockResolvedValue(['manufacturing:edit']);
    AuditLog.create.mockResolvedValue({});
  });

  describe('dual e-signature', () => {
    const sign = body => request(app).post(`/api/batch-productions/${BATCH_ID}/stages/0/dual-esign`).send(body);

    test('a chemist signature writes a valid audit record with the signature hash', async () => {
      BatchProduction.findById.mockResolvedValue(baseBatch());
      BatchProduction.findOneAndUpdate.mockResolvedValue(baseBatch({ stages: [{ name: 'Granulation', chemistSignature: { userId: USER_ID } }] }));
      const res = await sign({ role: 'chemist' });
      expect(res.status).toBe(200);
      expect(res.body.auditRecorded).toBe(true);
      const record = AuditLog.create.mock.calls[0][0];
      expect(record).toMatchObject({ action: 'BMR_STAGE_CHEMIST_ESIGN', resource: 'BatchProduction', resourceId: BATCH_ID, userId: USER_ID });
      expect(record.description).toMatch(/BN-1.*Granulation/);
      expect(record.details.signatureHash).toMatch(/^[a-f0-9]{64}$/);
      expect(record).not.toHaveProperty('module');
      expect(record).not.toHaveProperty('user');
    });

    test('a failed audit write is reported to the caller instead of being silently dropped', async () => {
      BatchProduction.findById.mockResolvedValue(baseBatch());
      BatchProduction.findOneAndUpdate.mockResolvedValue(baseBatch());
      AuditLog.create.mockRejectedValue(new Error('audit store down'));
      const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const res = await sign({ role: 'chemist' });
      spy.mockRestore();
      expect(res.status).toBe(200);
      expect(res.body.auditRecorded).toBe(false);
    });

    test('a QA signature requires the verification permission, whatever role the body claims', async () => {
      BatchProduction.findById.mockResolvedValue(baseBatch({ stages: [{ name: 'Granulation', chemistSignature: { userId: 'other' }, qaSignature: null }] }));
      const denied = await sign({ role: 'qa' });
      expect(denied.status).toBe(403);
      expect(denied.body.code).toBe('BMR_QA_SIGNATURE_FORBIDDEN');
      expect(BatchProduction.findOneAndUpdate).not.toHaveBeenCalled();

      getRolePermissions.mockResolvedValue(['manufacturing:edit', 'manufacturing:verify']);
      BatchProduction.findOneAndUpdate.mockResolvedValue(baseBatch());
      expect((await sign({ role: 'qa' })).status).toBe(200);
    });

    test('cancelled, rejected and released batches cannot be signed', async () => {
      for (const extra of [{ status: 'cancelled' }, { status: 'rejected' }, { releasedBy: USER_ID }]) {
        BatchProduction.findById.mockResolvedValue(baseBatch(extra));
        const res = await sign({ role: 'chemist' });
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('BMR_BATCH_NOT_SIGNABLE');
      }
      expect(BatchProduction.findOneAndUpdate).not.toHaveBeenCalled();
    });
  });

  describe('controlled correction of a released batch', () => {
    const correct = body => request(app).patch(`/api/batch-productions/${BATCH_ID}/correct`).send(body);

    test('writes a valid audit record before applying the correction', async () => {
      const save = jest.fn().mockResolvedValue();
      BatchProduction.findById.mockResolvedValue({ ...baseBatch({ qcNotes: 'old', notes: 'old' }), save });
      const res = await correct({ reason: 'Typographical error in notes', updates: { notes: 'new' } });
      expect(res.status).toBe(200);
      const record = AuditLog.create.mock.calls[0][0];
      expect(record).toMatchObject({ action: 'CORRECT_RELEASED_BATCH', resource: 'BatchProduction', resourceId: BATCH_ID, userId: USER_ID, reason: 'Typographical error in notes' });
      expect(record.description).toMatch(/BN-1.*Typographical/);
      expect(record.details.previousState).toEqual({ qcNotes: 'old', notes: 'old' });
      expect(AuditLog.create.mock.invocationCallOrder[0]).toBeLessThan(save.mock.invocationCallOrder[0]);
    });

    test('does not apply the correction when its audit record cannot be written', async () => {
      const save = jest.fn();
      BatchProduction.findById.mockResolvedValue({ ...baseBatch(), save });
      AuditLog.create.mockRejectedValue(new Error('audit store down'));
      const res = await correct({ reason: 'Typographical error in notes', updates: { notes: 'new' } });
      expect(res.status).toBe(500);
      expect(save).not.toHaveBeenCalled();
    });
  });
});

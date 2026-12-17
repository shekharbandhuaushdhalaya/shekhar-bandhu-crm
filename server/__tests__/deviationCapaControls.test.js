const express = require('express');
const request = require('supertest');

jest.mock('../models/DeviationCapa');
jest.mock('../models/BatchProduction');
jest.mock('../models/RolePermission');
jest.mock('../utils/documentCounter', () => ({ generateAtomicDocumentNumber: jest.fn().mockResolvedValue('DEV-00001') }));

const DeviationCapa = require('../models/DeviationCapa');
const RolePermission = require('../models/RolePermission');
const router = require('../routes/manufacturing/deviations');

describe('Deviation CAPA independent resolution and closure controls', () => {
  let app;
  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = {
        id: req.headers['x-test-user'] || 'reporter-1',
        name: req.headers['x-test-user-name'] || 'Deviation Reporter',
        role: 'admin'
      };
      next();
    });
    app.use('/api/manufacturing/deviations', router);
  });
  beforeEach(() => {
    jest.clearAllMocks();
    RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });
  });
  const makeDeviation = (overrides = {}) => ({
    _id: 'deviation-1', batchId: 'batch-1', batchNo: 'BATCH-001',
    status: 'open', reportedBy: 'Deviation Reporter', reportedByUser: 'reporter-1',
    rootCause: '', correctiveAction: '', preventiveAction: '',
    signedOffBy: null, signedOffAt: null, updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides
  });

  test('prevents reporter from signing off their own deviation as resolved', async () => {
    const dev = makeDeviation();
    DeviationCapa.findById.mockResolvedValue(dev);
    const res = await request(app).put('/api/manufacturing/deviations/deviation-1/signoff')
      .set('x-test-user', 'reporter-1').send({
        status: 'resolved', rootCause: 'Root cause', correctiveAction: 'Correction', preventiveAction: 'Prevention'
      });
    expect(res.status).toBe(409);
    expect(DeviationCapa.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('requires documented root cause and both CAPA actions before resolution', async () => {
    const dev = makeDeviation({ status: 'under_investigation' });
    DeviationCapa.findById.mockResolvedValue(dev);
    const res = await request(app).put('/api/manufacturing/deviations/deviation-1/signoff')
      .set('x-test-user', 'investigator-1').send({ status: 'resolved', rootCause: 'Root cause' });
    expect(res.status).toBe(400);
    expect(DeviationCapa.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('allows a different investigator to resolve a complete CAPA', async () => {
    const dev = makeDeviation({ status: 'under_investigation' });
    DeviationCapa.findById.mockResolvedValue(dev);
    DeviationCapa.findOneAndUpdate.mockImplementation(async (_filter, update) => ({ ...dev, ...update.$set }));
    const res = await request(app).put('/api/manufacturing/deviations/deviation-1/signoff')
      .set('x-test-user', 'investigator-1').set('x-test-user-name', 'CAPA Investigator')
      .send({ status: 'resolved', rootCause: 'Contaminated transfer hose', correctiveAction: 'Replace hose', preventiveAction: 'Add pre-use inspection' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('resolved');
    expect(res.body.signedOffBy).toBe('investigator-1');
    expect(res.body.signedOffByName).toBe('CAPA Investigator');
    expect(res.body.signedOffAt).toBeTruthy();
    expect(DeviationCapa.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ _id: dev._id, status: 'under_investigation', updatedAt: dev.updatedAt }),
      expect.objectContaining({ $set: expect.objectContaining({ status: 'resolved', signedOffBy: 'investigator-1' }) }),
      expect.objectContaining({ returnDocument: 'after', runValidators: true })
    );
  });

  test('blocks direct closure without an independent effectiveness check', async () => {
    const dev = makeDeviation({ status: 'resolved', signedOffBy: 'investigator-1', signedOffAt: new Date() });
    DeviationCapa.findById.mockResolvedValue(dev);
    const res = await request(app).put('/api/manufacturing/deviations/deviation-1/signoff')
      .set('x-test-user', 'qa-reviewer').send({ status: 'closed' });
    expect(res.status).toBe(409);
    expect(DeviationCapa.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('requires independent verifier and evidence reference before closure', async () => {
    const dev = makeDeviation({ status: 'resolved', signedOffBy: 'investigator-1', signedOffAt: new Date() });
    DeviationCapa.findById.mockResolvedValue(dev);
    const res = await request(app).patch('/api/manufacturing/deviations/deviation-1/verify-closure')
      .set('x-test-user', 'investigator-1').send({ effectivenessCheck: 'Effective', effectivenessEvidenceRef: 'CAPA/EVIDENCE/001' });
    expect(res.status).toBe(409);
    expect(DeviationCapa.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('returns conflict when a concurrent CAPA signoff wins the compare-and-set', async () => {
    const dev = makeDeviation({ status: 'under_investigation' });
    DeviationCapa.findById.mockResolvedValue(dev);
    DeviationCapa.findOneAndUpdate.mockResolvedValue(null);
    const res = await request(app).put('/api/manufacturing/deviations/deviation-1/signoff')
      .set('x-test-user', 'investigator-1')
      .send({ status: 'resolved', rootCause: 'Root cause', correctiveAction: 'Correction', preventiveAction: 'Prevention' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CAPA_CONCURRENT_UPDATE');
  });

  test('returns conflict when a concurrent verifier closes the CAPA first', async () => {
    const dev = makeDeviation({ status: 'resolved', signedOffBy: 'investigator-1', signedOffAt: new Date() });
    DeviationCapa.findById.mockResolvedValue(dev);
    DeviationCapa.findOneAndUpdate.mockResolvedValue(null);
    const res = await request(app).patch('/api/manufacturing/deviations/deviation-1/verify-closure')
      .set('x-test-user', 'qa-reviewer')
      .send({ effectivenessCheck: 'Effective', effectivenessEvidenceRef: 'CAPA/EVIDENCE/001' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CAPA_CONCURRENT_CLOSURE');
  });

  test('closes only after independent effectiveness verification with evidence', async () => {
    const dev = makeDeviation({ status: 'resolved', signedOffBy: 'investigator-1', signedOffAt: new Date() });
    DeviationCapa.findById.mockResolvedValue(dev);
    DeviationCapa.findOneAndUpdate.mockImplementation(async (_filter, update) => ({ ...dev, ...update.$set }));
    const res = await request(app).patch('/api/manufacturing/deviations/deviation-1/verify-closure')
      .set('x-test-user', 'qa-reviewer').set('x-test-user-name', 'QA Verifier')
      .send({ effectivenessCheck: 'No recurrence observed during the approved observation period', effectivenessEvidenceRef: 'CAPA/EVIDENCE/001' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('closed');
    expect(res.body.closureVerifiedBy).toBe('qa-reviewer');
    expect(res.body.closureVerifiedByName).toBe('QA Verifier');
    expect(res.body.closureVerifiedAt).toBeTruthy();
    expect(res.body.closedAt).toBeTruthy();
    expect(res.body.effectivenessEvidenceRef).toBe('CAPA/EVIDENCE/001');
    expect(DeviationCapa.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ _id: dev._id, status: 'resolved', signedOffBy: 'investigator-1', updatedAt: dev.updatedAt }),
      expect.objectContaining({ $set: expect.objectContaining({ status: 'closed', closureVerifiedBy: 'qa-reviewer' }) }),
      expect.objectContaining({ returnDocument: 'after', runValidators: true })
    );
  });
});

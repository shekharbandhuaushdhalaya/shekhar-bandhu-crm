const express = require('express');
const request = require('supertest');

jest.mock('../models/IdempotencyKey', () => ({
  find: jest.fn(),
  countDocuments: jest.fn(),
  findOne: jest.fn(),
  findOneAndUpdate: jest.fn()
}));

const IdempotencyKey = require('../models/IdempotencyKey');
const router = require('../routes/system/idempotencyReconciliation');

function queryResult(value) {
  return {
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(value)
  };
}

describe('idempotency operator reconciliation', () => {
  let app;
  const recordId = '507f1f77bcf86cd799439011';
  const admin = { id: recordId, name: 'Firm Admin', firmRole: 'admin' };

  beforeEach(() => {
    jest.clearAllMocks();
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = req.headers['x-role'] === 'mr'
        ? { id: '507f1f77bcf86cd799439012', role: 'mr' }
        : admin;
      next();
    });
    app.use('/api/system/idempotency-reconciliation', router);
  });

  test('denies non-admin users from the uncertain request queue', async () => {
    const response = await request(app).get('/api/system/idempotency-reconciliation/needs-review').set('x-role', 'mr');
    expect(response.status).toBe(403);
    expect(IdempotencyKey.find).not.toHaveBeenCalled();
  });

  test('returns a bounded queue without exposing fingerprints or stored responses', async () => {
    IdempotencyKey.find.mockReturnValue(queryResult([{
      _id: recordId, key: 'stock-issue-123', method: 'POST', path: '/api/stock-movements',
      status: 'needs_review', processingStartedAt: new Date('2026-12-08T08:00:00Z'),
      needsReviewAt: new Date('2026-12-08T08:20:00Z'), fingerprint: 'private-fingerprint',
      response: { sensitive: true }
    }]));
    IdempotencyKey.countDocuments.mockResolvedValue(1);
    const response = await request(app).get('/api/system/idempotency-reconciliation/needs-review?limit=50');
    expect(response.status).toBe(200);
    expect(response.body.total).toBe(1);
    expect(response.body.data[0].key).toBe('stock-issue-123');
    expect(response.body.data[0].fingerprint).toBeUndefined();
    expect(response.body.data[0].response).toBeUndefined();
    expect(IdempotencyKey.find).toHaveBeenCalledWith({ status: 'needs_review' });
  });

  test('requires an explicit outcome, reason and reconciliation reference', async () => {
    const response = await request(app).post(`/api/system/idempotency-reconciliation/${recordId}/resolve`).send({
      outcome: 'committed', reason: 'checked'
    });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVALID_RESOLUTION_REASON');
    expect(IdempotencyKey.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('resolves only a still-pending review and preserves a non-replayable terminal state', async () => {
    IdempotencyKey.findOneAndUpdate.mockReturnValue(queryResult({
      _id: recordId, key: 'payment-capture-123', method: 'POST', path: '/api/payments',
      status: 'resolved_committed', resolvedOutcome: 'committed',
      resolutionReference: 'FIN-JRN-2026-0042', resolvedByName: 'Firm Admin'
    }));
    const response = await request(app).post(`/api/system/idempotency-reconciliation/${recordId}/resolve`).send({
      outcome: 'committed',
      reason: 'Verified captured payment and matching invoice ledger entry.',
      reference: 'FIN-JRN-2026-0042'
    });
    expect(response.status).toBe(200);
    expect(response.body.record.status).toBe('resolved_committed');
    expect(IdempotencyKey.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: recordId, status: 'needs_review' },
      { $set: expect.objectContaining({
        status: 'resolved_committed',
        resolvedOutcome: 'committed',
        resolutionReference: 'FIN-JRN-2026-0042'
      }) },
      { returnDocument: 'after', runValidators: true }
    );
  });

  test('returns a conflict when another operator already resolved the record', async () => {
    IdempotencyKey.findOneAndUpdate.mockReturnValue(queryResult(null));
    const response = await request(app).post(`/api/system/idempotency-reconciliation/${recordId}/resolve`).send({
      outcome: 'not_committed',
      reason: 'Verified no stock or finance write exists for this request.',
      reference: 'OPS-RECON-2026-010'
    });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('IDEMPOTENCY_REVIEW_ALREADY_RESOLVED');
  });
});

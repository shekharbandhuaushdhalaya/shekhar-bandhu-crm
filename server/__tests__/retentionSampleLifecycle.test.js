const express = require('express');
const request = require('supertest');

jest.mock('../models/RetentionSample');
jest.mock('../models/BatchProduction');
jest.mock('../models/Product');
jest.mock('../models/RolePermission');

const RetentionSample = require('../models/RetentionSample');
const RolePermission = require('../models/RolePermission');
const router = require('../routes/manufacturing/retentionSamples');

describe('Retention sample disposal lifecycle', () => {
  let app;
  const sampleId = '507f1f77bcf86cd799439011';

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { id: req.headers['x-user-id'] || '507f191e810c19729de860ea', name: 'QC Officer', role: 'admin' };
      next();
    });
    app.use('/api/retention-samples', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });
  });

  test('requires disposal method, named witness and substantive notes', async () => {
    RetentionSample.findById.mockResolvedValue({ _id: sampleId, status: 'stored', retentionUntil: new Date(Date.now() - 86400000) });
    const response = await request(app).patch(`/api/retention-samples/${sampleId}/dispose`).send({
      disposalMethod: 'autoclaving',
      disposalNotes: 'Disposed after retention period'
    });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('RETENTION_DISPOSAL_EVIDENCE_REQUIRED');
    expect(RetentionSample.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('does not allow disposal before the retention period expires', async () => {
    RetentionSample.findById.mockResolvedValue({ _id: sampleId, status: 'stored', retentionUntil: new Date(Date.now() + 86400000) });
    const response = await request(app).patch(`/api/retention-samples/${sampleId}/dispose`).send({
      disposalMethod: 'autoclaving',
      witnessedBy: 'Independent QC Witness',
      disposalNotes: 'Sample destruction completed under approved procedure'
    });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('RETENTION_PERIOD_ACTIVE');
    expect(RetentionSample.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('records disposal atomically with authenticated officer and witness evidence', async () => {
    const expiredAt = new Date(Date.now() - 86400000);
    RetentionSample.findById.mockResolvedValue({ _id: sampleId, status: 'stored', retentionUntil: expiredAt });
    RetentionSample.findOneAndUpdate.mockResolvedValue({
      _id: sampleId,
      status: 'disposed',
      disposedBy: '507f191e810c19729de860ea',
      disposedByName: 'QC Officer',
      disposalMethod: 'autoclaving',
      witnessedBy: 'Independent QC Witness'
    });
    const response = await request(app).patch(`/api/retention-samples/${sampleId}/dispose`).send({
      disposalMethod: 'autoclaving',
      witnessedBy: 'Independent QC Witness',
      disposalNotes: 'Sample destroyed under approved procedure and recorded in log'
    });
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('disposed');
    expect(RetentionSample.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ _id: sampleId, status: 'stored', retentionUntil: expect.objectContaining({ $lte: expect.any(Date) }) }),
      expect.objectContaining({ $set: expect.objectContaining({
        status: 'disposed',
        disposedBy: '507f191e810c19729de860ea',
        disposedByName: 'QC Officer',
        disposalMethod: 'autoclaving',
        witnessedBy: 'Independent QC Witness'
      }) }),
      { returnDocument: 'after', runValidators: true }
    );
  });

  test('rejects already disposed samples and concurrent disposal losers', async () => {
    RetentionSample.findById.mockResolvedValue({ _id: sampleId, status: 'disposed', retentionUntil: new Date(Date.now() - 86400000) });
    const alreadyDisposed = await request(app).patch(`/api/retention-samples/${sampleId}/dispose`).send({
      disposalMethod: 'autoclaving',
      witnessedBy: 'Independent QC Witness',
      disposalNotes: 'Sample destroyed under approved procedure and recorded in log'
    });
    expect(alreadyDisposed.status).toBe(409);
    expect(alreadyDisposed.body.code).toBe('RETENTION_SAMPLE_NOT_STORED');

    RetentionSample.findById.mockResolvedValue({ _id: sampleId, status: 'stored', retentionUntil: new Date(Date.now() - 86400000) });
    RetentionSample.findOneAndUpdate.mockResolvedValue(null);
    const raceLoser = await request(app).patch(`/api/retention-samples/${sampleId}/dispose`).send({
      disposalMethod: 'autoclaving',
      witnessedBy: 'Independent QC Witness',
      disposalNotes: 'Sample destroyed under approved procedure and recorded in log'
    });
    expect(raceLoser.status).toBe(409);
    expect(raceLoser.body.code).toBe('RETENTION_DISPOSAL_CONFLICT');
  });

  test('rejects malformed retention sample identifiers', async () => {
    const response = await request(app).patch('/api/retention-samples/not-an-id/dispose').send({});
    expect(response.status).toBe(400);
    expect(RetentionSample.findById).not.toHaveBeenCalled();
  });
});

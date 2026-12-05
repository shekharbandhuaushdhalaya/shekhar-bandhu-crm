const express = require('express');
const request = require('supertest');

jest.mock('../models/Equipment');
jest.mock('../models/RolePermission');

const Equipment = require('../models/Equipment');
const RolePermission = require('../models/RolePermission');
const equipmentRouter = require('../routes/manufacturing/equipment');

describe('Equipment calibration evidence verification', () => {
  let app;
  const recorderId = '507f1f77bcf86cd799439011';
  const reviewerId = '507f1f77bcf86cd799439022';
  let item;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { id: req.headers['x-user-id'] || recorderId, name: req.headers['x-user-name'] || 'Calibration Engineer', role: 'admin' };
      next();
    });
    app.use('/api/manufacturing/equipment', equipmentRouter);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });
    item = { _id: 'equipment-1', status: 'calibration_due', calibrationLogs: [], maintenanceLogs: [], save: jest.fn().mockResolvedValue(true) };
    Equipment.findById.mockResolvedValue(item);
  });

  test('rejects calibration submissions without certificate evidence and dates', async () => {
    const res = await request(app).post('/api/manufacturing/equipment/equipment-1/calibrate').send({ certificateNo: 'CAL-FAKE-01' });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('certificate evidence reference');
    expect(Equipment.findById).not.toHaveBeenCalled();
  });

  test('returns conflict when another calibration update wins optimistic concurrency', async () => {
    const calibratedOn = new Date(Date.now() - 86400000);
    const nextDue = new Date(Date.now() + 180 * 86400000);
    const versionError = new Error('Document version changed');
    versionError.name = 'VersionError';
    item.save.mockRejectedValue(versionError);
    const res = await request(app).post('/api/manufacturing/equipment/equipment-1/calibrate')
      .send({
        certificateNo: 'LAB-CERT-2026-0091',
        certificateRef: 'documents/calibration/LAB-CERT-2026-0091.pdf',
        calibratedOn: calibratedOn.toISOString(),
        nextCalibrationDue: nextDue.toISOString()
      });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('EQUIPMENT_CONCURRENT_UPDATE');
  });

  test('keeps equipment unavailable until a different user verifies the calibration record', async () => {
    const calibratedOn = new Date(Date.now() - 86400000);
    const nextDue = new Date(Date.now() + 180 * 86400000);
    const submitted = await request(app).post('/api/manufacturing/equipment/equipment-1/calibrate')
      .send({
        certificateNo: 'LAB-CERT-2026-0091',
        certificateRef: 'documents/calibration/LAB-CERT-2026-0091.pdf',
        calibratedOn: calibratedOn.toISOString(),
        nextCalibrationDue: nextDue.toISOString()
      });
    expect(submitted.status).toBe(201);
    expect(item.status).toBe('calibration_due');
    expect(item.calibrationLogs[0].status).toBe('pending_verification');

    const selfReview = await request(app).patch('/api/manufacturing/equipment/equipment-1/calibrations/0/verify')
      .send({ status: 'verified' });
    expect(selfReview.status).toBe(400);
    expect(selfReview.body.error).toContain('Independent calibration review');

    const verified = await request(app).patch('/api/manufacturing/equipment/equipment-1/calibrations/0/verify')
      .set('x-user-id', reviewerId).set('x-user-name', 'QA Reviewer').send({ status: 'verified' });
    expect(verified.status).toBe(200);
    expect(item.status).toBe('active');
    expect(item.calibrationLogs[0].status).toBe('verified');
    expect(item.calibrationLogs[0].verifiedBy).toBe(reviewerId);
    expect(item.calibrationLogs[0].verifiedAt).toBeInstanceOf(Date);
    expect(item.calibrationDueDate).toEqual(nextDue);
  });

  test('preserves the maintenance lockout when calibration is submitted and independently verified', async () => {
    item.status = 'under_maintenance';
    const calibratedOn = new Date(Date.now() - 86400000);
    const nextDue = new Date(Date.now() + 180 * 86400000);

    const submitted = await request(app).post('/api/manufacturing/equipment/equipment-1/calibrate')
      .send({
        certificateNo: 'LAB-CERT-MAINT-01',
        certificateRef: 'documents/calibration/LAB-CERT-MAINT-01.pdf',
        calibratedOn: calibratedOn.toISOString(),
        nextCalibrationDue: nextDue.toISOString()
      });
    expect(submitted.status).toBe(201);
    expect(item.status).toBe('under_maintenance');
    expect(item.calibrationDueDate).toBeNull();

    const verified = await request(app).patch('/api/manufacturing/equipment/equipment-1/calibrations/0/verify')
      .set('x-user-id', reviewerId).set('x-user-name', 'QA Reviewer').send({ status: 'verified' });
    expect(verified.status).toBe(200);
    expect(item.status).toBe('under_maintenance');
    expect(item.calibrationDueDate).toEqual(nextDue);
  });

  test('does not replace the maintenance lockout when calibration evidence is rejected', async () => {
    item.status = 'under_maintenance';
    item.calibrationLogs = [{
      calibratedOn: new Date(Date.now() - 86400000),
      calibratedByUser: recorderId,
      nextDue: new Date(Date.now() + 180 * 86400000),
      certificateNo: 'LAB-CERT-MAINT-02',
      certificateRef: 'documents/calibration/LAB-CERT-MAINT-02.pdf',
      status: 'pending_verification'
    }];
    const rejected = await request(app).patch('/api/manufacturing/equipment/equipment-1/calibrations/0/verify')
      .set('x-user-id', reviewerId).set('x-user-name', 'QA Reviewer').send({ status: 'rejected' });
    expect(rejected.status).toBe(200);
    expect(item.status).toBe('under_maintenance');
    expect(item.calibrationDueDate).toBeNull();
  });

  describe('Equipment maintenance completion', () => {
    const addCurrentCalibration = () => {
      const nextDue = new Date(Date.now() + 180 * 86400000);
      item.calibrationDueDate = nextDue;
      item.calibrationLogs = [{
        calibratedOn: new Date(Date.now() - 86400000),
        calibratedByUser: recorderId,
        nextDue,
        certificateNo: 'CAL-MAINT-RELEASE-01',
        certificateRef: 'documents/calibration/CAL-MAINT-RELEASE-01.pdf',
        status: 'verified',
        verifiedBy: reviewerId,
        verifiedAt: new Date()
      }];
    };

    beforeEach(() => {
      item.status = 'under_maintenance';
      item.maintenanceLogs = [{
        maintainedByUser: recorderId,
        maintainedBy: 'Calibration Engineer',
        status: 'open',
        details: 'Bearing replacement'
      }];
    });

    test('requires independent reviewer and bounded completion notes', async () => {
      const selfReview = await request(app).patch('/api/manufacturing/equipment/equipment-1/maintenance/0/complete')
        .send({ notes: 'Work completed' });
      expect(selfReview.status).toBe(400);
      expect(selfReview.body.error).toContain('Independent maintenance completion review');

      const missingNotes = await request(app).patch('/api/manufacturing/equipment/equipment-1/maintenance/0/complete')
        .set('x-user-id', reviewerId).set('x-user-name', 'QA Reviewer').send({});
      expect(missingNotes.status).toBe(400);
    });

    test('releases equipment only after all maintenance is closed and current calibration is verified', async () => {
      addCurrentCalibration();
      const completed = await request(app).patch('/api/manufacturing/equipment/equipment-1/maintenance/0/complete')
        .set('x-user-id', reviewerId).set('x-user-name', 'QA Reviewer')
        .send({ notes: 'Mechanical inspection passed; equipment ready for use' });
      expect(completed.status).toBe(200);
      expect(item.maintenanceLogs[0].status).toBe('completed');
      expect(item.maintenanceLogs[0].completedByUser).toBe(reviewerId);
      expect(item.maintenanceLogs[0].completedOn).toBeInstanceOf(Date);
      expect(item.status).toBe('active');
    });

    test('returns equipment to calibration due when maintenance closes without current verified calibration', async () => {
      const completed = await request(app).patch('/api/manufacturing/equipment/equipment-1/maintenance/0/complete')
        .set('x-user-id', reviewerId).set('x-user-name', 'QA Reviewer')
        .send({ notes: 'Mechanical repair completed; calibration still required' });
      expect(completed.status).toBe(200);
      expect(item.status).toBe('calibration_due');
      expect(item.calibrationDueDate).toBeNull();
    });

    test('keeps the maintenance lockout while another maintenance record remains open', async () => {
      addCurrentCalibration();
      item.maintenanceLogs.push({ maintainedByUser: '507f1f77bcf86cd799439033', status: 'open' });
      const completed = await request(app).patch('/api/manufacturing/equipment/equipment-1/maintenance/0/complete')
        .set('x-user-id', reviewerId).set('x-user-name', 'QA Reviewer')
        .send({ notes: 'One maintenance task completed; second task remains open' });
      expect(completed.status).toBe(200);
      expect(item.status).toBe('under_maintenance');
    });

    test('rejects repeat completion of an already completed maintenance record', async () => {
      item.maintenanceLogs[0].status = 'completed';
      const completed = await request(app).patch('/api/manufacturing/equipment/equipment-1/maintenance/0/complete')
        .set('x-user-id', reviewerId).set('x-user-name', 'QA Reviewer')
        .send({ notes: 'Duplicate completion attempt' });
      expect(completed.status).toBe(409);
    });
  });

  test('prevents direct PUT from bypassing controlled equipment status and calibration workflows', async () => {
    const res = await request(app).put('/api/manufacturing/equipment/equipment-1').send({ status: 'active', calibrationDueDate: '2028-01-01' });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('controlled workflows');
    expect(Equipment.findById).not.toHaveBeenCalled();
  });

  describe('Equipment maintenance evidence', () => {
  test('records the authenticated maintainer and rejects invalid costs or types', async () => {
    const res = await request(app).post('/api/manufacturing/equipment/equipment-1/maintenance')
      .send({ type: 'preventive', details: 'Quarterly service', cost: 1250 });
    expect(res.status).toBe(200);
    expect(item.maintenanceLogs[0].maintainedByUser).toBe(recorderId);
    expect(item.maintenanceLogs[0].maintainedBy).toBe('Calibration Engineer');
    expect(item.maintenanceLogs[0].cost).toBe(1250);

    const negative = await request(app).post('/api/manufacturing/equipment/equipment-1/maintenance')
      .send({ type: 'preventive', details: 'Invalid cost', cost: -1 });
    expect(negative.status).toBe(400);

    const invalidType = await request(app).post('/api/manufacturing/equipment/equipment-1/maintenance')
      .send({ type: 'untracked', details: 'Invalid type', cost: 0 });
    expect(invalidType.status).toBe(400);
  });
  });
});

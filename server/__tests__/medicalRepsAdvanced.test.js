const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const MedicalRepresentative = require('../models/MedicalRepresentative');
const SalesTarget = require('../models/SalesTarget');
const Invoice = require('../models/Invoice');
const MrTourPlan = require('../models/MrTourPlan');
const MrSampleBag = require('../models/MrSampleBag');
const Doctor = require('../models/Doctor');
const SalesHierarchyNode = require('../models/SalesHierarchyNode');
const medicalRepsRouter = require('../routes/crm/medicalReps');

jest.mock('../middleware/authorize', () => ({
  authorize: () => (req, res, next) => {
    req.user = req.headers['x-test-manager'] === 'true'
      ? { id: '507f1f77bcf86cd799439099', name: 'Area Manager', role: 'manager' }
      : { id: '507f1f77bcf86cd799439011', name: 'Admin', role: 'admin' };
    next();
  }
}));

let mongoServer;
let app;

describe('MR Advanced Suite Models & Performance Summary API', () => {
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());

    app = express();
    app.use(express.json());
    app.use('/api/medical-reps', medicalRepsRouter);
  }, 30000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    await MedicalRepresentative.deleteMany({});
    await SalesTarget.deleteMany({});
    await Invoice.deleteMany({});
    await Doctor.deleteMany({});
    await SalesHierarchyNode.deleteMany({});
  });


  it('allows a manager to create an MR only inside their configured reporting and territory scope', async () => {
    const managerId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439099');
    await SalesHierarchyNode.create({
      userId: managerId, title: 'Area Manager', levelKey: 'area', levelOrder: 2,
      territories: ['Lanka Varanasi']
    });

    const allowed = await request(app).post('/api/medical-reps')
      .set('x-test-manager', 'true')
      .send({ name: 'Scoped New MR', phone: '9876500095', email: 'scoped-new-mr@example.com', code: 'MR-SCOPE-01', territory: 'Lanka Varanasi' });
    expect(allowed.status).toBe(201);
    expect(String(allowed.body.reportingTo)).toBe(String(managerId));
    expect(allowed.body.territories).toContain('Lanka Varanasi');

    const outsideTerritory = await request(app).post('/api/medical-reps')
      .set('x-test-manager', 'true')
      .send({ name: 'Out of Scope MR', phone: '9876500096', email: 'out-of-scope-mr@example.com', code: 'MR-SCOPE-02', territory: 'Other Zone' });
    expect(outsideTerritory.status).toBe(403);

    const forgedReportingLine = await request(app).post('/api/medical-reps')
      .set('x-test-manager', 'true')
      .send({ name: 'Forged Reporting MR', phone: '9876500097', email: 'forged-reporting-mr@example.com', code: 'MR-SCOPE-03', territory: 'Lanka Varanasi', reportingTo: '507f1f77bcf86cd799439088' });
    expect(forgedReportingLine.status).toBe(403);
  });

  it('requires an auditable reason before a superior assigns doctors', async () => {
    const mr = await MedicalRepresentative.create({
      name: 'Assignment Control MR', code: 'MR-ASG-01',
      email: 'assignment-control@example.com', phone: '9876500091'
    });
    const response = await request(app).post('/api/medical-reps/assign-doctors').send({
      mrId: String(mr._id), doctorIds: []
    });
    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/reason is required/i);
  });

  it('prevents pending or inactive doctor nominations from bypassing superior approval', async () => {
    const mr = await MedicalRepresentative.create({
      name: 'Assignment Approval MR', code: 'MR-ASG-02',
      email: 'assignment-approval@example.com', phone: '9876500092'
    });
    const doctor = await Doctor.create({
      name: 'Pending Doctor Nomination', approvalStatus: 'pending', isActive: false
    });
    const response = await request(app).post('/api/medical-reps/assign-doctors').send({
      mrId: String(mr._id), doctorIds: [String(doctor._id)], reason: 'Portfolio onboarding'
    });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('DOCTOR_APPROVAL_REQUIRED');
    const unchanged = await Doctor.findById(doctor._id).lean();
    expect(unchanged.assignedMrId).toBeNull();
  });

  it('prevents legacy bulk assignment from moving a doctor owned by another MR', async () => {
    const mr = await MedicalRepresentative.create({
      name: 'Target Assignment MR', code: 'MR-ASG-03',
      email: 'target-assignment@example.com', phone: '9876500093'
    });
    const owner = await MedicalRepresentative.create({
      name: 'Current Doctor Owner', code: 'MR-ASG-04',
      email: 'current-owner@example.com', phone: '9876500094'
    });
    const doctor = await Doctor.create({
      name: 'Assigned Doctor', approvalStatus: 'approved', isActive: true, assignedMrId: owner._id
    });
    const response = await request(app).post('/api/medical-reps/assign-doctors').send({
      mrId: String(mr._id), doctorIds: [String(doctor._id)], reason: 'Territory realignment'
    });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('DOCTOR_TRANSFER_REQUIRED');
    const unchanged = await Doctor.findById(doctor._id).lean();
    expect(String(unchanged.assignedMrId)).toBe(String(owner._id));
  });

  it('validates MrTourPlan creation correctly', () => {
    const tp = new MrTourPlan({
      mrId: '507f1f77bcf86cd799439011',
      month: '09',
      year: 2026,
      status: 'submitted',
      entries: [
        {
          date: new Date(),
          territory: 'North Zone',
          targetDoctorNames: ['Dr. Sharma', 'Dr. Verma'],
          notes: 'Focus on Ayush Syrup'
        }
      ]
    });

    expect(tp.mrId.toString()).toBe('507f1f77bcf86cd799439011');
    expect(tp.status).toBe('submitted');
    expect(tp.entries.length).toBe(1);
    expect(tp.entries[0].targetDoctorNames).toContain('Dr. Sharma');
  });

  it('validates MrSampleBag stock balance model', () => {
    const sb = new MrSampleBag({
      mrId: '507f1f77bcf86cd799439011',
      productId: '507f1f77bcf86cd799439022',
      batchNo: 'BATCH-2026-01',
      qty: 25
    });

    expect(sb.qty).toBe(25);
    expect(sb.batchNo).toBe('BATCH-2026-01');
  });

  it('rejects malformed and parameter-tampered scorecard month values', async () => {
    const mr = await MedicalRepresentative.create({
      name: 'Scorecard Validation MR', code: 'MR-VAL-01',
      email: 'scorecard-validation@example.com', phone: '9876500001'
    });
    const malformed = await request(app).get(`/api/medical-reps/${mr._id}/scorecard?month=2026-99`);
    expect(malformed.status).toBe(400);
    const repeated = await request(app).get(`/api/medical-reps/${mr._id}/scorecard?month=2026-01&month=2026-02`);
    expect(repeated.status).toBe(400);
  });

  it('reports invoice-backed achievement without inventing a commission payout', async () => {
    const mr = await MedicalRepresentative.create({
      name: 'Rakesh Verma',
      code: 'MR-101',
      email: 'rakesh@example.com',
      phone: '9876543210',
      monthlyTarget: 100000
    });

    const now = new Date();
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();

    await SalesTarget.create({
      mrId: mr._id,
      agentId: mr._id,
      agentName: mr.name,
      month: currentMonth,
      year: currentYear,
      targetAmount: 100000
    });

    await Invoice.create({
      invoiceNo: 'INV-2026-001',
      type: 'sale',
      isFinalized: true,
      mrId: mr._id,
      assignedMrId: mr._id,
      amount: 150000,
      nettTotal: 150000,
      date: now
    });

    const res = await request(app).get(`/api/medical-reps/${mr._id}/scorecard`);

    expect(res.status).toBe(200);
    expect(res.body.mrId.toString()).toBe(mr._id.toString());
    expect(res.body.targetAmount).toBe(100000);
    expect(res.body.actualAchievedAmount).toBe(150000);
    expect(res.body.achievementPercent).toBe(150);
    expect(res.body.incentivePayout).toBeNull();
    expect(res.body.commissionStatus).toBe('policy_not_configured');
  });
});

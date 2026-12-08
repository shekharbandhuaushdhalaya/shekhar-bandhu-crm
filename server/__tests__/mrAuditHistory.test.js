const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const MedicalRepresentative = require('../models/MedicalRepresentative');
const MrVisit = require('../models/MrVisit');
const MrExpense = require('../models/MrExpense');
const PermanentJourneyPlan = require('../models/PermanentJourneyPlan');
require('../models/User'); // register the populated approver reference for this isolated router test
const medicalRepsRouter = require('../routes/crm/medicalReps');

const USER_ID = '507f1f77bcf86cd799439099';
const OTHER_USER_ID = '507f1f77bcf86cd799439098';

jest.mock('../middleware/authorize', () => ({
  authorize: () => (req, res, next) => {
    req.user = { id: USER_ID, name: 'Operations Admin', email: 'admin@example.com', role: 'admin' };
    next();
  }
}));

let mongoReplSet;
let app;

describe('MR visit and expense audit history', () => {
  beforeAll(async () => {
    mongoReplSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(mongoReplSet.getUri());
    app = express();
    app.use(express.json());
    app.use('/api/medical-reps', medicalRepsRouter);
  }, 30000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoReplSet) await mongoReplSet.stop();
  });

  beforeEach(async () => {
    await MedicalRepresentative.deleteMany({});
    await MrVisit.deleteMany({});
    await MrExpense.deleteMany({});
    await PermanentJourneyPlan.deleteMany({});
  });

  async function createMr() {
    return MedicalRepresentative.create({
      name: 'Audit Trail MR',
      email: 'audit-mr@example.com',
      phone: '9876500001',
      code: 'MR-AUDIT-01'
    });
  }

  test('cancels a visit without sample handovers while retaining its audit record', async () => {
    const mr = await createMr();
    const doctorId = new mongoose.Types.ObjectId();
    const visitDate = new Date();
    const visit = await MrVisit.create({
      mrId: mr._id,
      doctorId,
      date: visitDate,
      doctorName: 'Dr. Visit Audit',
      purpose: 'followup'
    });
    await PermanentJourneyPlan.create({
      mrId: mr._id,
      plannedDate: visitDate,
      targetDoctors: [{
        doctorId,
        doctorName: 'Dr. Visit Audit',
        visited: true,
        visitedAt: visitDate
      }],
      status: 'completed',
      adherencePercentage: 100
    });

    const response = await request(app)
      .delete(`/api/medical-reps/visits/${visit._id}`)
      .send({ reason: 'Duplicate visit entry recorded by mistake' });

    expect(response.status).toBe(200);
    const retained = await MrVisit.findById(visit._id).lean();
    expect(retained).toBeTruthy();
    expect(retained.status).toBe('cancelled');
    expect(retained.cancelledAt).toBeTruthy();
    expect(String(retained.cancelledBy)).toBe(USER_ID);
    expect(retained.cancellationReason).toBe('Duplicate visit entry recorded by mistake');
    const pjp = await PermanentJourneyPlan.findOne({ mrId: mr._id }).lean();
    expect(pjp.targetDoctors[0].visited).toBe(false);
    expect(pjp.adherencePercentage).toBe(0);
    expect(pjp.status).toBe('planned');
  });

  test('blocks visit cancellation and sample edits until sample handovers are reconciled', async () => {
    const mr = await createMr();
    const visit = await MrVisit.create({
      mrId: mr._id,
      date: new Date(),
      doctorName: 'Dr. Sample Audit',
      purpose: 'sampling',
      sampleDetails: [{
        productId: new mongoose.Types.ObjectId(),
        name: 'Sample Churna',
        qty: 2,
        batchNo: 'BATCH-SAMPLE-01'
      }]
    });

    const cancel = await request(app)
      .delete(`/api/medical-reps/visits/${visit._id}`)
      .send({ reason: 'Incorrect visit entry requiring cancellation' });
    expect(cancel.status).toBe(409);
    expect(cancel.body.code).toBe('SAMPLE_RETURN_REQUIRED');

    const edit = await request(app)
      .put(`/api/medical-reps/visits/${visit._id}`)
      .send({ sampleDetails: [] });
    expect(edit.status).toBe(409);
    expect(edit.body.code).toBe('SAMPLE_LEDGER_ADJUSTMENT_REQUIRED');

    const retained = await MrVisit.findById(visit._id).lean();
    expect(retained.status).toBe('planned');
    expect(retained.sampleDetails[0].qty).toBe(2);
  });

  test('cancels pending expenses with a reason and retains the record', async () => {
    const mr = await createMr();
    const expense = await MrExpense.create({
      mrId: mr._id,
      date: new Date(),
      category: 'travel',
      amount: 450,
      createdBy: OTHER_USER_ID,
      createdByName: 'Field Representative'
    });

    const response = await request(app)
      .delete(`/api/medical-reps/expenses/${expense._id}`)
      .send({ reason: 'Duplicate expense claim entered in error' });

    expect(response.status).toBe(200);
    const retained = await MrExpense.findById(expense._id).lean();
    expect(retained).toBeTruthy();
    expect(retained.status).toBe('cancelled');
    expect(String(retained.cancelledBy)).toBe(USER_ID);
    expect(retained.cancelledAt).toBeTruthy();
    expect(retained.cancellationReason).toBe('Duplicate expense claim entered in error');
  });

  test('prevents cancellation of approved expenses and prevents self-approval', async () => {
    const mr = await createMr();
    const approved = await MrExpense.create({
      mrId: mr._id,
      date: new Date(),
      category: 'travel',
      amount: 500,
      status: 'approved',
      createdBy: OTHER_USER_ID
    });
    const cancel = await request(app)
      .delete(`/api/medical-reps/expenses/${approved._id}`)
      .send({ reason: 'Attempted removal of approved expense' });
    expect(cancel.status).toBe(409);
    expect(cancel.body.code).toBe('APPROVED_EXPENSE_REVERSAL_REQUIRED');

    const own = await MrExpense.create({
      mrId: mr._id,
      date: new Date(),
      category: 'food',
      amount: 250,
      createdBy: USER_ID
    });
    const selfApproval = await request(app)
      .put(`/api/medical-reps/expenses/${own._id}/approve`)
      .send({ status: 'approved' });
    expect(selfApproval.status).toBe(403);
    expect(selfApproval.body.code).toBe('EXPENSE_MAKER_CHECKER_REQUIRED');

    const other = await MrExpense.create({
      mrId: mr._id,
      date: new Date(),
      category: 'stay',
      amount: 1200,
      createdBy: OTHER_USER_ID
    });
    const approval = await request(app)
      .put(`/api/medical-reps/expenses/${other._id}/approve`)
      .send({ status: 'approved' });
    expect(approval.status).toBe(200);
    expect(approval.body.status).toBe('approved');
    const persistedApproval = await MrExpense.findById(other._id).lean();
    expect(String(persistedApproval.approvedBy)).toBe(USER_ID);
    expect(persistedApproval.approvedAt).toBeTruthy();
  });
});

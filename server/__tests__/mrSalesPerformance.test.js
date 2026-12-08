const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const MedicalRepresentative = require('../models/MedicalRepresentative');
const Invoice = require('../models/Invoice');
const CreditNote = require('../models/CreditNote');
const Order = require('../models/Order');
const medicalRepsRouter = require('../routes/crm/medicalReps');

jest.mock('../middleware/authorize', () => ({
  authorize: () => (req, res, next) => {
    req.user = { id: '507f1f77bcf86cd799439099', name: 'Admin', role: 'admin' };
    next();
  }
}));

let mongoServer;
let app;

describe('MR sales performance attribution', () => {
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    app = express();
    app.use(express.json());
    app.use('/api/medical-reps', medicalRepsRouter);
  }, 30000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await MedicalRepresentative.deleteMany({});
    await Invoice.deleteMany({});
    await CreditNote.deleteMany({});
    await Order.deleteMany({});
  });

  test('uses net finalized invoice sales and never invents a target or commission payout', async () => {
    const mr = await MedicalRepresentative.create({
      name: 'Invoice Sales MR',
      email: 'invoice-sales@example.com',
      phone: '9876500022',
      code: 'MR-INVOICE-01',
      monthlyTarget: 0
    });
    const invoice = await Invoice.create({
      invoiceNo: 'INV-MR-ATTR-001',
      type: 'sale',
      amount: 2500,
      isFinalized: true,
      status: 'unpaid',
      date: new Date(),
      mrId: mr._id
    });
    await CreditNote.create({
      noteNo: 'CN-MR-ATTR-001',
      type: 'credit_note',
      invoiceId: invoice._id,
      partyType: 'Customer',
      partyId: new mongoose.Types.ObjectId(),
      partyName: 'Test Customer',
      totalAmount: 500,
      status: 'finalized',
      date: new Date()
    });

    const response = await request(app).get('/api/medical-reps/' + mr._id + '/sales-performance');

    expect(response.status).toBe(200);
    expect(response.body.totalSalesBooked).toBe(2000);
    expect(response.body.grossInvoicedSales).toBe(2500);
    expect(response.body.creditNoteValue).toBe(500);
    expect(response.body.invoiceCount).toBe(1);
    expect(response.body.creditNoteCount).toBe(1);
    expect(response.body.monthlyTarget.targetAmount).toBeNull();
    expect(response.body.monthlyTarget.achievementPercentage).toBeNull();
    expect(response.body.totalCommissionEarned).toBeNull();
    expect(response.body.commissionStatus).toBe('policy_not_configured');
  });
});

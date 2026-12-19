const express = require('express');
const request = require('supertest');

// Mocks
jest.mock('../models/Doctor');
jest.mock('../models/Invoice');
// The MR field-bag sample stock read/write path was consolidated onto the
// canonical MrSampleBag model (Warehouse -> MR Bag -> Doctor); MrSampleStock
// is no longer read by these routes. See routes/crm/medicalReps.js.
jest.mock('../models/MrSampleBag');
jest.mock('../models/MedicalRepresentative');
jest.mock('../models/MrVisit');
jest.mock('../models/Notification');
jest.mock('../models/BatchProduction');
jest.mock('../models/RawMaterialEntry');
jest.mock('../models/SystemSettings');
jest.mock('../models/LineClearance');
jest.mock('../models/RetentionSample');
jest.mock('../models/MaterialDispensing');
jest.mock('../models/DeviationCapa');
jest.mock('../models/Product');
jest.mock('../models/RolePermission');
jest.mock('../models/PharmacopoeiaEntry');
// sendDoctorGreetings/checkOverdueTasks-style scanners now iterate every
// active tenant (Firm.find) and run per-firm inside runWithTenant. Mock Firm
// so this outer loop doesn't hang on a real unconnected Mongoose model.
jest.mock('../models/Firm');
// Greeting delivery is claimed through the durable DoctorGreetingDelivery
// record and sent through smsFallbackService; the real persistence and retry
// behaviour is covered against a database in doctorGreetingsScheduler.test.js.
jest.mock('../models/DoctorGreetingDelivery');
jest.mock('../services/smsFallbackService', () => ({
  sendMultiChannelNotification: jest.fn()
}));
// Sample issuance to the MR field bag and MrVisit creation now run inside a
// real Mongoose transaction (see services/mrSampleInventoryService.js and
// routes/crm/medicalReps.js). Run the callback without a session for these
// mocked-model unit tests, since a real replica-set transaction isn't
// available in this sandbox.
jest.mock('../utils/withTransaction', () => ({
  withTransaction: jest.fn(work => work(null)),
}));
jest.mock('../services/mrSampleInventoryService');
jest.mock('../utils/botanicalLookup', () => ({
  getBotanicalProfile: jest.fn().mockResolvedValue({ latinName: 'Withania somnifera', partUsed: 'Root', standard: 'API', monographRef: 'API Part I, Vol I, Pg 15' })
}));

jest.setTimeout(15000);

const Doctor = require('../models/Doctor');
const Invoice = require('../models/Invoice');
const MrSampleBag = require('../models/MrSampleBag');
const MedicalRepresentative = require('../models/MedicalRepresentative');
const MrVisit = require('../models/MrVisit');
const Notification = require('../models/Notification');
const BatchProduction = require('../models/BatchProduction');
const RawMaterialEntry = require('../models/RawMaterialEntry');
const RolePermission = require('../models/RolePermission');
const PharmacopoeiaEntry = require('../models/PharmacopoeiaEntry');
const MaterialDispensing = require('../models/MaterialDispensing');
const DeviationCapa = require('../models/DeviationCapa');

RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });

// Routers
const doctorsRouter = require('../routes/crm/doctors');
const mrRouter = require('../routes/crm/medicalReps');
const batchRouter = require('../routes/manufacturing/batchProductions');
const { sendDoctorGreetings } = require('../utils/digestScheduler');

describe('5 CRM Enhancements Integration Suite', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { id: '507f1f77bcf86cd799439011', name: 'Test User', role: 'admin' };
      next();
    });
    app.use('/api/doctors', doctorsRouter);
    app.use('/api/medical-reps', mrRouter);
    app.use('/api/batch-productions', batchRouter);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    RolePermission.getEffectivePermissions.mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });
    DeviationCapa.find.mockReturnValue({
      lean: jest.fn().mockResolvedValue([]),
      session: jest.fn().mockReturnThis()
    });
    if (PharmacopoeiaEntry.findOne) {
      PharmacopoeiaEntry.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue({ verified: true, source: 'manual' }) });
    }
  });

  describe('1. Doctor Rx Sales Analytics', () => {
    test('GET /api/doctors/:id/rx-analytics computes total revenue from prescribing doctor invoices', async () => {
      Doctor.findById.mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: 'doc_123', name: 'Dr. V. K. Sharma' })
      });
      // The totals come from an aggregation now; the list is a bounded page.
      Invoice.aggregate.mockResolvedValue([{ _id: null, totalRxRevenue: 8500, invoiceCount: 2 }]);
      Invoice.find.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([
          { _id: 'inv_1', invoiceNo: 'INV-001', amount: 5000, customerName: 'Apollomed' },
          { _id: 'inv_2', invoiceNo: 'INV-002', amount: 3500, customerName: 'City Chemist' }
        ])
      });

      const res = await request(app).get('/api/doctors/doc_123/rx-analytics');
      expect(res.status).toBe(200);
      expect(res.body.doctorId).toBe('doc_123');
      expect(res.body.totalRxRevenue).toBe(8500);
      expect(res.body.invoiceCount).toBe(2);
    });
  });

  describe('2. MR Field Bag Sample Stock', () => {
    test('GET /api/medical-reps/:mrId/sample-stock returns MR bag inventory', async () => {
      MrSampleBag.find.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([{ mrId: '507f1f77bcf86cd799439033', qty: 10 }])
        })
      });

      const res = await request(app).get('/api/medical-reps/507f1f77bcf86cd799439033/sample-stock');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
    });

    // Issuance now goes through mrSampleInventoryService.issueSamplesToMr inside
    // a transaction rather than a direct MrSampleStock.findOneAndUpdate; mock the
    // service itself since it owns the Warehouse/InventoryEntry/StockLedger writes.
    test('POST /api/medical-reps/:mrId/sample-stock/issue updates bag stock', async () => {
      MedicalRepresentative.findById.mockResolvedValue({ name: 'Rajesh' });
      const { issueSamplesToMr } = require('../services/mrSampleInventoryService');
      issueSamplesToMr.mockResolvedValue({ warehouse: { _id: 'wh_1' }, items: [{ mrId: '507f1f77bcf86cd799439033', qty: 15 }] });

      const res = await request(app)
        .post('/api/medical-reps/507f1f77bcf86cd799439033/sample-stock/issue')
        .send({ items: [{ productId: 'prod_1', qty: 5 }] });

      expect(res.status).toBe(200);
      expect(res.body.stock).toHaveLength(1);
    });
  });

  describe('3. Automated Doctor Birthday & Anniversary Greetings', () => {
    test('sendDoctorGreetings dispatches SMS & creates notification for matching doctor event', async () => {
      const Firm = require('../models/Firm');
      const DoctorGreetingDelivery = require('../models/DoctorGreetingDelivery');
      const { sendMultiChannelNotification } = require('../services/smsFallbackService');
      Firm.find.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([{ _id: '507f1f77bcf86cd799439099' }]) }) });
      DoctorGreetingDelivery.findOneAndUpdate.mockResolvedValue(null);
      DoctorGreetingDelivery.create.mockResolvedValue({ _id: 'delivery_1' });
      DoctorGreetingDelivery.updateOne.mockResolvedValue({ modifiedCount: 1 });
      sendMultiChannelNotification.mockResolvedValue({ success: true, channel: 'sms' });
      const today = new Date();
      Doctor.find.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            {
              _id: 'doc_1',
              name: 'A. K. Gupta',
              phone: '9876543210',
              birthday: today,
              assignedMrId: { name: 'Rajesh' }
            }
          ])
        })
      });

      Notification.create.mockResolvedValue({});

      // sendDoctorGreetings() now iterates every active tenant/Firm and
      // returns one result per firm (see utils/digestScheduler.js).
      const results = await sendDoctorGreetings();
      expect(results[0].sentCount).toBeGreaterThanOrEqual(1);
      expect(Notification.create).toHaveBeenCalled();
    });
  });

  describe('4. Pharmacopoeia BMR Validation', () => {
    test('GET /api/batch-productions/:id/bmr-report attaches only verified pharmacopoeia references to raw materials', async () => {
      const SystemSettings = require('../models/SystemSettings');
      const LineClearance = require('../models/LineClearance');
      const RetentionSample = require('../models/RetentionSample');
      const Product = require('../models/Product');
      const PharmacopoeiaEntry = require('../models/PharmacopoeiaEntry');

      MaterialDispensing.find.mockReturnValue({ sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) });
      PharmacopoeiaEntry.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([{ ayurvedicName: 'Ashwagandha', verified: true, source: 'manual' }])
      });
      SystemSettings.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue({}) });
      LineClearance.find.mockReturnValue({ lean: jest.fn().mockResolvedValue([]) });
      RetentionSample.find.mockReturnValue({ lean: jest.fn().mockResolvedValue([]) });
      Product.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([])
        })
      });

      BatchProduction.findById.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          populate: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue({
              _id: 'batch_1',
              batchNo: 'B-2026-01',
              ingredientsConsumed: [
                {
                  rawMaterialId: { name: 'Ashwagandha', unit: 'kg' },
                  rawMaterialEntryId: 'rm_entry_1',
                  qtyConsumed: 10,
                  batchNo: 'RM-BATCH-1'
                }
              ]
            })
          })
        })
      });

      // The BMR report now loads every consumed lot in one batched query.
      RawMaterialEntry.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([{ _id: 'rm_entry_1', purchaseRate: 150 }])
        })
      });

      const res = await request(app).get('/api/batch-productions/batch_1/bmr-report');
      if (res.status !== 200) console.log('BMR REPORT ERROR PAYLOAD:', res.body);
      expect(res.status).toBe(200);
      expect(res.body.ingredients).toHaveLength(1);
      expect(res.body.ingredients[0].pharmacopoeiaReference).toEqual(expect.objectContaining({ verified: true, source: 'manual' }));
      expect(res.body.ingredients[0].pharmacopoeialStandard).toBeNull();
    });
  });

  describe('5. Doctor Matrix Performance', () => {
    test('GET /api/doctors/matrix preserves visit compliance while loading independent reads together', async () => {
      const doctors = [
        { _id: 'doctor_a', name: 'Dr. A', clinicName: 'Clinic A', category: 'A', specialization: 'Ayurveda', assignedMrId: { _id: 'mr_1', name: 'MR One', code: 'MR1' } },
        { _id: 'doctor_b', name: 'Dr. B', clinicName: 'Clinic B', category: 'B', specialization: 'General', assignedMrId: { _id: 'mr_2', name: 'MR Two', code: 'MR2' } }
      ];
      Doctor.find.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue(doctors)
        })
      });
      // One document: the counts per doctor id and per typed name.
      MrVisit.aggregate.mockResolvedValue([{
        byId: [{ _id: 'doctor_a', count: 3 }, { _id: 'doctor_b', count: 2 }],
        byName: [{ _id: 'dr. a', count: 3 }, { _id: 'dr. b', count: 2 }]
      }]);

      const res = await request(app).get('/api/doctors/matrix');

      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(2);
      expect(res.body[0]).toEqual(expect.objectContaining({ _id: 'doctor_a', requiredVisits: 4, actualVisits: 3, compliancePct: 75 }));
      expect(res.body[1]).toEqual(expect.objectContaining({ _id: 'doctor_b', requiredVisits: 2, actualVisits: 2, compliancePct: 100 }));
      expect(Doctor.find).toHaveBeenCalledWith(expect.objectContaining({
        category: { $in: ['A', 'B', 'C'] },
        approvalStatus: { $nin: ['pending', 'returned_for_correction', 'rejected'] },
        isActive: { $ne: false }
      }));
      expect(MrVisit.aggregate).toHaveBeenCalledTimes(1);
      const visitFilter = MrVisit.aggregate.mock.calls[0][0][0].$match;
      expect(visitFilter.date.$gte).toBeInstanceOf(Date);
      expect(visitFilter.date.$lte).toBeInstanceOf(Date);
      expect(visitFilter.mrId).toBeUndefined();
    });
  });

  describe('5. Doctor Route Map Clustering', () => {
    test('POST /api/medical-reps/:mrId/optimize-route clusters doctors and returns area summary', async () => {
      Doctor.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { _id: 'd1', name: 'Dr. A', areaName: 'Varanasi Central', category: 'A', latitude: 25.31, longitude: 82.97 },
          { _id: 'd2', name: 'Dr. B', areaName: 'Varanasi Central', category: 'B', latitude: 25.32, longitude: 82.98 }
        ])
      });

      const res = await request(app)
        .post('/api/medical-reps/507f1f77bcf86cd799439032/optimize-route')
        .send({ areaName: 'Varanasi' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.areaClusters).toBeDefined();
      expect(res.body.itinerary).toHaveLength(2);
    });
  });
});

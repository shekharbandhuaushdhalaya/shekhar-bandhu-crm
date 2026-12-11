const express = require('express');
const request = require('supertest');

jest.mock('../models/Doctor');
jest.mock('../models/Invoice');
jest.mock('../models/CreditNote');
// Field-bag sample stock now lives on the canonical MrSampleBag model, and
// sample issuance to a doctor runs inside a real Mongoose transaction via
// mrSampleInventoryService.consumeSamplesFromMr (see routes/crm/medicalReps.js).
jest.mock('../models/MrSampleBag');
jest.mock('../services/mrSampleInventoryService');
jest.mock('../middleware/requiredIdempotency', () => (req, res, next) => next());
jest.mock('../utils/withTransaction', () => ({
  withTransaction: jest.fn(work => work({ id: 'transaction-session' })),
}));
jest.mock('../utils/documentCounter', () => ({
  generateAtomicDocumentNumber: jest.fn().mockResolvedValue('MRR-000001')
}));
jest.mock('../models/MrSampleIssuance');
jest.mock('../models/MedicalRepresentative');
jest.mock('../models/MrVisit');
jest.mock('../models/MrTourPlan');
jest.mock('../models/MrLeave');
jest.mock('../models/Product');
jest.mock('../models/RolePermission');
jest.mock('../models/SampleConversion');

const Doctor = require('../models/Doctor');
const Invoice = require('../models/Invoice');
const CreditNote = require('../models/CreditNote');
const MrVisit = require('../models/MrVisit');
const MrLeave = require('../models/MrLeave');
const MrSampleIssuance = require('../models/MrSampleIssuance');
const MedicalRepresentative = require('../models/MedicalRepresentative');
const Product = require('../models/Product');
const RolePermission = require('../models/RolePermission');
const SampleConversion = require('../models/SampleConversion');
const { consumeSamplesFromMr, reserveDoctorMonthlySampleQuota, returnSamplesFromMr, recordMrSampleIssuances } = require('../services/mrSampleInventoryService');

RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });

const doctorsRouter = require('../routes/crm/doctors');
const mrRouter = require('../routes/crm/medicalReps');

describe('Task 3: Sample Issuance Log, Doctor ROI & Doctor-Linked Tour Planning', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = req.headers['x-test-mr'] === 'true'
        ? { id: '507f1f77bcf86cd799439012', name: 'Test MR', role: 'medical_rep', mrId: '507f1f77bcf86cd799439013' }
        : { id: '507f1f77bcf86cd799439011', name: 'Test Manager', role: 'admin' };
      next();
    });
    app.use('/api/doctors', doctorsRouter);
    app.use('/api/medical-reps', mrRouter);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    RolePermission.getEffectivePermissions.mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });
  });

  test('POST /api/medical-reps/:mrId/sample-stock/return records an authenticated batch-specific quarantined return', async () => {
    const mrId = '507f1f77bcf86cd799439033';
    returnSamplesFromMr.mockResolvedValue({
      _id: 'return_1',
      returnNo: 'MRR-000001',
      mrId,
      status: 'quarantined',
      items: [{ productId: '507f1f77bcf86cd799439035', batchNo: 'BATCH-2026-001', qty: 2, condition: 'sealed' }]
    });
    const res = await request(app)
      .post(`/api/medical-reps/${mrId}/sample-stock/return`)
      .send({
        reason: 'Territory transfer stock reconciliation',
        items: [{
          productId: '507f1f77bcf86cd799439035',
          batchNo: 'BATCH-2026-001',
          qty: 2,
          condition: 'sealed'
        }]
      });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('quarantined');
    expect(returnSamplesFromMr).toHaveBeenCalledWith(expect.objectContaining({
      mrId,
      actorId: '507f1f77bcf86cd799439011',
      actorName: 'Test Manager',
      reason: 'Territory transfer stock reconciliation',
      returnNo: 'MRR-000001',
      session: expect.any(Object)
    }));
  });

  test('MR master detail, update and deactivation routes deny another representative record', async () => {
    const targetMrId = '507f1f77bcf86cd799439033';
    const getRes = await request(app).get(`/api/medical-reps/${targetMrId}`).set('x-test-mr', 'true');
    const putRes = await request(app).put(`/api/medical-reps/${targetMrId}`).set('x-test-mr', 'true').send({ territory: 'Other territory' });
    const deleteRes = await request(app).delete(`/api/medical-reps/${targetMrId}`).set('x-test-mr', 'true');

    expect(getRes.status).toBe(403);
    expect(putRes.status).toBe(403);
    expect(deleteRes.status).toBe(403);
    // The scope guard performs a read-only reporting-line lookup before denying access.
    expect(MedicalRepresentative.findById).toHaveBeenCalledTimes(3);
  });

  describe('3a. Sample Issuance Log', () => {
    // Issuance now runs inside a real Mongoose transaction: sample stock is
    // debited from the canonical MrSampleBag via
    // mrSampleInventoryService.consumeSamplesFromMr (mocked below) instead of
    // a direct MrSampleStock.findOneAndUpdate, and MrSampleIssuance/
    // SampleConversion are both created with the transaction session. See
    // routes/crm/medicalReps.js.
    test('POST /api/medical-reps/sample-stock/issue-to-doctor blocks handover when no approved doctor quota is configured', async () => {
      Doctor.findOne.mockReturnValue({
        session: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({
            _id: '507f1f77bcf86cd799439034',
            name: 'Dr. S. K. Roy',
            monthlySampleQuota: null,
            category: 'A'
          })
        })
      });

      const res = await request(app)
        .post('/api/medical-reps/sample-stock/issue-to-doctor')
        .set('Idempotency-Key', 'mr-doctor-issuance-no-policy')
        .send({
          mrId: '507f1f77bcf86cd799439033',
          doctorId: '507f1f77bcf86cd799439034',
          productId: '507f1f77bcf86cd799439035',
          qty: 1
        });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SAMPLE_QUOTA_POLICY_REQUIRED');
      expect(reserveDoctorMonthlySampleQuota).not.toHaveBeenCalled();
      expect(consumeSamplesFromMr).not.toHaveBeenCalled();
      expect(recordMrSampleIssuances).not.toHaveBeenCalled();
    });

    test('POST /api/medical-reps/sample-stock/issue-to-doctor decrements stock and creates MrSampleIssuance and SampleConversion records', async () => {
      consumeSamplesFromMr.mockResolvedValue({ mrId: '507f1f77bcf86cd799439033', allocations: [{ productId: '507f1f77bcf86cd799439035', batchNo: 'BATCH-2026-001', qty: 5 }] });
      reserveDoctorMonthlySampleQuota.mockResolvedValue({ usedQty: 5, monthlyQuota: 10 });
      Doctor.findOne.mockReturnValue({
        session: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({
            _id: '507f1f77bcf86cd799439034',
            name: 'Dr. S. K. Roy',
            monthlySampleQuota: 10,
            category: 'A'
          })
        })
      });
      Product.findOne.mockReturnValue({
        session: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({ price: 150, name: 'Ashwagandha Churna' })
        })
      });
      MedicalRepresentative.findOne.mockReturnValue({
        session: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({ _id: '507f1f77bcf86cd799439033', name: 'Ramesh' })
        })
      });
      recordMrSampleIssuances.mockResolvedValue([{ _id: 'issuance_1', costStatus: 'missing', unitCost: 0 }]);
      SampleConversion.create.mockImplementation(async ([data]) => [{
        _id: 'conversion_1',
        ...data
      }]);

      const res = await request(app)
        .post('/api/medical-reps/sample-stock/issue-to-doctor')
        .set('Idempotency-Key', 'mr-doctor-issuance-0001')
        .send({
          mrId: '507f1f77bcf86cd799439033',
          doctorId: '507f1f77bcf86cd799439034',
          productId: '507f1f77bcf86cd799439035',
          qty: 5
        });

      expect(res.status).toBe(201);
      expect(reserveDoctorMonthlySampleQuota).toHaveBeenCalledWith(expect.objectContaining({
        doctorId: '507f1f77bcf86cd799439034',
        requestedQty: 5,
        monthlyQuota: 10
      }));
      expect(consumeSamplesFromMr).toHaveBeenCalledWith(expect.objectContaining({
        mrId: '507f1f77bcf86cd799439033',
        sampleDetails: [expect.objectContaining({ productId: '507f1f77bcf86cd799439035', qty: 5 })]
      }));
      expect(recordMrSampleIssuances).toHaveBeenCalledWith(expect.objectContaining({
        mrId: '507f1f77bcf86cd799439033',
        doctorId: '507f1f77bcf86cd799439034',
        allocations: [{ productId: '507f1f77bcf86cd799439035', batchNo: 'BATCH-2026-001', qty: 5 }],
        session: expect.any(Object)
      }));
      expect(SampleConversion.create).toHaveBeenCalledWith(
        [expect.objectContaining({
          mrId: '507f1f77bcf86cd799439033',
          doctorId: '507f1f77bcf86cd799439034',
          productId: '507f1f77bcf86cd799439035',
          samplesQtyGiven: 5,
          conversionStatus: 'pending'
        })],
        expect.any(Object)
      );
    });
  });

  describe('3b. Doctor ROI & MR Rollup Reports', () => {
    test('POST /api/medical-reps/sample-stock/issue-to-doctor rejects zero or fractional sample quantities', async () => {
      const res = await request(app)
        .post('/api/medical-reps/sample-stock/issue-to-doctor')
        .send({
          mrId: '507f1f77bcf86cd799439033',
          doctorId: '507f1f77bcf86cd799439034',
          productId: '507f1f77bcf86cd799439035',
          qty: 0
        });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/positive whole number/i);
      const fractionalRes = await request(app)
        .post('/api/medical-reps/sample-stock/issue-to-doctor')
        .send({
          mrId: '507f1f77bcf86cd799439033',
          doctorId: '507f1f77bcf86cd799439034',
          productId: '507f1f77bcf86cd799439035',
          qty: 1.5
        });
      expect(fractionalRes.status).toBe(400);
      expect(reserveDoctorMonthlySampleQuota).not.toHaveBeenCalled();
      expect(consumeSamplesFromMr).not.toHaveBeenCalled();
    });

    test('GET /api/doctors/:id/sample-roi computes total sample cost, rx revenue, and ROI ratio', async () => {
      Doctor.findById.mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: '507f1f77bcf86cd799439034', name: 'Dr. S. K. Roy' })
      });
      SampleConversion.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([])
      });
      Invoice.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { _id: 'inv_1', amount: 10000 },
          { _id: 'inv_2', amount: 5000 }
        ])
      });
      MrSampleIssuance.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { qty: 10, unitCost: 100 },
          { qty: 5, unitCost: 200 }
        ])
      });

      const res = await request(app).get('/api/doctors/doc_101/sample-roi');
      expect(res.status).toBe(200);
      expect(res.body.doctorId).toBe('507f1f77bcf86cd799439034');
      expect(res.body.totalRxRevenue).toBe(15000);
      expect(res.body.totalSampleCost).toBe(2000); // (10*100) + (5*200) = 2000
      expect(res.body.roiRatio).toBe(7.5); // 15000 / 2000 = 7.5
    });

    test('GET /api/doctors/:id/sample-roi uses converted SampleConversion revenue when available', async () => {
      Doctor.findById.mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: '507f1f77bcf86cd799439034', name: 'Dr. S. K. Roy' })
      });
      SampleConversion.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { conversionStatus: 'converted', prescriptionOrderAmount: 25000 }
        ])
      });
      Invoice.find.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([
          { _id: '507f1f77bcf86cd799439051', mrId: '507f1f77bcf86cd799439033', prescribingDoctorId: '507f1f77bcf86cd799439034', amount: 5000 }
        ])
      });
      CreditNote.find.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([])
      });
      MrVisit.find.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([])
      });
      MrSampleIssuance.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { qty: 10, unitCost: 100 }
        ])
      });

      const res = await request(app).get('/api/doctors/doc_101/sample-roi');
      expect(res.status).toBe(200);
      expect(res.body.totalRxRevenue).toBe(25000);
      expect(res.body.totalSampleCost).toBe(1000);
      expect(res.body.roiRatio).toBe(25);
    });

    test('GET /api/medical-reps/:id/sample-roi reports invoice and cost evidence without inventing ROI', async () => {
      MedicalRepresentative.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue({ _id: '507f1f77bcf86cd799439033', name: 'Ramesh' })
      });
      Doctor.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { _id: '507f1f77bcf86cd799439034', name: 'Dr. S. K. Roy' },
          { _id: 'doc_102', name: 'Dr. P. Sharma' }
        ])
      });
      SampleConversion.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([])
      });
      MrSampleIssuance.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { qty: 10, unitCost: 100 }
        ])
      });
      Invoice.find.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([
          { _id: 'inv_1', amount: 5000 }
        ])
      });
      MrVisit.find.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([])
      });

      const res = await request(app).get('/api/medical-reps/507f1f77bcf86cd799439033/sample-roi');
      expect(res.status).toBe(200);
      expect(res.body.mrId).toBe('507f1f77bcf86cd799439033');
      expect(res.body.doctorCount).toBe(2);
      expect(res.body.totalSampleCost).toBe(1000);
      expect(res.body.sampleCostComplete).toBe(true);
      expect(res.body.netInvoicedSales).toBe(5000);
      expect(res.body.totalRxRevenue).toBeNull();
      expect(res.body.roiRatio).toBeNull();
      expect(res.body.roiStatus).toBe('sample_attribution_policy_not_configured');
      expect(Doctor.find).toHaveBeenCalledTimes(1);
      expect(MrSampleIssuance.find).toHaveBeenCalledTimes(1);
      expect(SampleConversion.find).toHaveBeenCalledTimes(1);
      expect(MrVisit.find).toHaveBeenCalledTimes(1);
      expect(Invoice.find).toHaveBeenCalledTimes(1);
    });
  });

  describe('3c. Doctor-Linked Tour Plan Suggestions', () => {
    test('GET /api/medical-reps/tour-plans/suggest filters doctors by preferred visit day for specified date', async () => {
      Doctor.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { _id: 'doc_1', name: 'Dr. Monday Doc', preferredVisitDay: 'Monday', latitude: 25.31, longitude: 82.97 }
        ])
      });

      // 2026-09-07 is a Monday
      const res = await request(app).get('/api/medical-reps/tour-plans/suggest?mrId=507f1f77bcf86cd799439033&date=2026-09-07&lat=25.30&lng=82.96');
      if (res.status !== 200) console.log('SUGGEST ERROR PAYLOAD:', res.body);
      expect(res.status).toBe(200);
      expect(res.body.dayOfWeek).toBe('Monday');
      expect(res.body.suggestedCount).toBe(1);
      expect(res.body.doctors[0].name).toBe('Dr. Monday Doc');
      expect(res.body.doctors[0].distanceKm).toBeDefined();
    });
  });
});


describe('MR leave list pagination', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { id: '507f1f77bcf86cd799439011', name: 'Test Admin', role: 'admin' };
      next();
    });
    app.use('/api/medical-reps', mrRouter);
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('returns a paged array with total-count header and preserves MR/status filters', async () => {
    const leaves = [{ _id: 'leave-1' }];
    const query = {
      populate: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(leaves)
    };
    MrLeave.find.mockReturnValue(query);
    MrLeave.countDocuments.mockResolvedValue(23);

    const response = await request(app)
      .get('/api/medical-reps/leaves?page=2&limit=10&status=pending&mrId=507f1f77bcf86cd799439033');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(leaves);
    expect(response.headers['x-total-count']).toBe('23');
    expect(MrLeave.find).toHaveBeenCalledWith({ mrId: { $eq: '507f1f77bcf86cd799439033' }, status: { $eq: 'pending' } });
    expect(MrLeave.countDocuments).toHaveBeenCalledWith({ mrId: { $eq: '507f1f77bcf86cd799439033' }, status: { $eq: 'pending' } });
    expect(query.populate).toHaveBeenCalledWith('mrId', 'name code territory');
    expect(query.sort).toHaveBeenCalledWith({ startDate: -1 });
    expect(query.skip).toHaveBeenCalledWith(10);
    expect(query.limit).toHaveBeenCalledWith(10);
  });

  test('rejects invalid page/limit values with the stable pagination error code', async () => {
    const response = await request(app).get('/api/medical-reps/leaves?page=0&limit=10');

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVALID_PAGINATION');
    expect(MrLeave.find).not.toHaveBeenCalled();
    expect(MrLeave.countDocuments).not.toHaveBeenCalled();
  });

  test('keeps the legacy array payload and applies the bounded default limit', async () => {
    const query = {
      populate: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([])
    };
    MrLeave.find.mockReturnValue(query);
    MrLeave.countDocuments.mockResolvedValue(0);

    const response = await request(app).get('/api/medical-reps/leaves');

    expect(response.status).toBe(200);
    expect(Array.isArray(response.body)).toBe(true);
    expect(response.headers['x-total-count']).toBe('0');
    expect(query.skip).toHaveBeenCalledWith(0);
    expect(query.limit).toHaveBeenCalledWith(1000);
  });
});


describe('MR sample distribution pagination', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { id: '507f1f77bcf86cd799439011', name: 'Test Admin', role: 'admin' };
      next();
    });
    app.use('/api/medical-reps', mrRouter);
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('returns a bounded visit array with count header and unchanged sample-detail populations', async () => {
    const visits = [{ _id: 'visit-1' }];
    const query = {
      sort: jest.fn().mockReturnThis(),
      populate: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(visits)
    };
    MrVisit.find.mockReturnValue(query);
    MrVisit.countDocuments.mockResolvedValue(42);

    const response = await request(app).get('/api/medical-reps/samples/distribution?page=3&limit=10');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(visits);
    expect(response.headers['x-total-count']).toBe('42');
    expect(MrVisit.find).toHaveBeenCalledWith({ 'sampleDetails.0': { $exists: true } });
    expect(MrVisit.countDocuments).toHaveBeenCalledWith({ 'sampleDetails.0': { $exists: true } });
    expect(query.sort).toHaveBeenCalledWith({ date: -1 });
    expect(query.populate).toHaveBeenNthCalledWith(1, 'mrId', 'name code territory');
    expect(query.populate).toHaveBeenNthCalledWith(2, 'sampleDetails.productId', 'name sku');
    expect(query.skip).toHaveBeenCalledWith(20);
    expect(query.limit).toHaveBeenCalledWith(10);
  });

  test('rejects malformed paging without executing the visit read', async () => {
    const response = await request(app).get('/api/medical-reps/samples/distribution?limit=0');

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVALID_PAGINATION');
    expect(MrVisit.find).not.toHaveBeenCalled();
    expect(MrVisit.countDocuments).not.toHaveBeenCalled();
  });
});

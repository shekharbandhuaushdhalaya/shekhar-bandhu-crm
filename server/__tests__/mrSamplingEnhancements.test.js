const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const MedicalRepresentative = require('../models/MedicalRepresentative');
const Doctor = require('../models/Doctor');
const Product = require('../models/Product');
const MrSampleBag = require('../models/MrSampleBag');
const MrVisit = require('../models/MrVisit');
const Warehouse = require('../models/Warehouse');
const InventoryEntry = require('../models/InventoryEntry');
const User = require('../models/User');
const medicalRepRoutes = require('../routes/crm/medicalReps');

let mongoServer;
let app;
let currentUser = { id: '507f1f77bcf86cd799439011', role: 'admin', email: 'admin@company.com' };

async function createTraceableBag({ mrId, product, batchNo, qty, expiryDate }) {
  const warehouse = await Warehouse.create({ name: `Sample source ${batchNo}`, type: 'main' });
  const sourceEntry = await InventoryEntry.create({
    warehouseId: warehouse._id, warehouseName: warehouse.name, productId: product._id,
    qtyBoxes: 0, packing: 1, batchNo, expiryDate, qcStatus: 'approved', marketReleased: true
  });
  return MrSampleBag.create({
    mrId, productId: product._id, batchNo, qty, expiryDate,
    sourceAllocations: [{
      sourceInventoryEntryId: sourceEntry._id, warehouseId: warehouse._id, batchNo,
      qty, packing: 1, expiryDate, marketReleased: true,
      purchaseRate: 0, purchaseRateBasis: 'unknown', unitCostPerBox: 0, costStatus: 'missing'
    }]
  });
}

describe('Doctor Sample Management Enhancements (Expiry Warnings, Quotas, Signature & OTP)', () => {
  const originalMockOtp = process.env.ALLOW_MOCK_OTP;

  beforeAll(async () => {
    // The sample OTP is only mocked when the process opts in; NODE_ENV=test alone
    // is not consent, which is what keeps a mis-set NODE_ENV from echoing a code.
    process.env.ALLOW_MOCK_OTP = 'true';
    // Inventory allocation and sample handover use MongoDB transactions.
    mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(mongoServer.getUri());

    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = currentUser;
      next();
    });
    app.use('/api/medical-reps', medicalRepRoutes);
  }, 30000);

  afterAll(async () => {
    if (originalMockOtp === undefined) delete process.env.ALLOW_MOCK_OTP;
    else process.env.ALLOW_MOCK_OTP = originalMockOtp;
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    await MedicalRepresentative.deleteMany({});
    await User.deleteMany({ email: 'suresh@company.com' });
    await Doctor.deleteMany({});
    await Product.deleteMany({});
    await MrSampleBag.deleteMany({});
    await MrVisit.deleteMany({});
    await InventoryEntry.deleteMany({});
    await Warehouse.deleteMany({});
    currentUser = { id: '507f1f77bcf86cd799439011', role: 'admin', email: 'admin@company.com' };
  });

  it('deactivates an MR without deleting sample or account audit history', async () => {
    const mr = await MedicalRepresentative.create({
      name: 'Suresh Kumar',
      email: 'suresh@company.com',
      phone: '9876543210',
      code: 'MR-201'
    });
    const product = await Product.create({ name: 'Sample Churna', sku: 'SKU-DEACT-01', stockLevel: 10 });
    const bag = await MrSampleBag.create({ mrId: mr._id, productId: product._id, batchNo: 'BATCH-RET-01', qty: 3 });
    await User.create({
      name: 'Suresh Kumar',
      email: 'suresh@company.com',
      password: 'test-password-hash',
      role: 'agent',
      activeSessions: [{ sessionId: 'session-1' }]
    });

    const response = await request(app)
      .delete(`/api/medical-reps/${mr._id}`)
      .set('Idempotency-Key', 'mr-deactivate-1');

    expect(response.status).toBe(200);
    expect(response.body.message).toContain('history retained');

    const retainedMr = await MedicalRepresentative.findById(mr._id).lean();
    expect(retainedMr.isActive).toBe(false);
    expect(retainedMr.deactivatedAt).toBeTruthy();

    const retainedBag = await MrSampleBag.findById(bag._id).lean();
    expect(retainedBag).toBeTruthy();
    expect(retainedBag.qty).toBe(3);

    const disabledUser = await User.findOne({ email: 'suresh@company.com' }).lean();
    expect(disabledUser).toBeTruthy();
    expect(disabledUser.role).toBe('disabled');
    expect(disabledUser.activeSessions).toHaveLength(0);
  });

  it('issues sample bag stock with expiry date & calculates near-expiry flags', async () => {
    const mr = await MedicalRepresentative.create({
      name: 'Suresh Kumar',
      email: 'suresh@company.com',
      phone: '9876543210',
      code: 'MR-201'
    });

    const prod = await Product.create({
      name: 'Ashwagandha Churna Sample',
      sku: 'SKU-SMP-01',
      stockLevel: 100,
      mrp: 150
    });

    const warehouse = await Warehouse.create({ name: 'Main Sample Warehouse', type: 'main', isDefault: true });
    // Expiry is inherited from the source inventory lot when it is allocated to the MR bag.
    const futureExpiry = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
    await InventoryEntry.create({ warehouseId: warehouse._id, warehouseName: warehouse.name, productId: prod._id, qtyBoxes: 100, packing: 1, batchNo: 'BATCH-2026-X', expiryDate: futureExpiry, qcStatus: 'approved' });

    const issueRes = await request(app)
      .post(`/api/medical-reps/${mr._id}/sample-bag/issue`)
      .set('Idempotency-Key', 'sample-bag-issue-1')
      .send({
        productId: prod._id.toString(),
        batchNo: 'BATCH-2026-X',
        qty: 20,
        expiryDate: futureExpiry.toISOString()
      });

    expect(issueRes.status).toBe(201);
    expect(issueRes.body.items[0].qty).toBe(20);

    const bagRes = await request(app)
      .get(`/api/medical-reps/${mr._id}/sample-bag`);

    expect(bagRes.status).toBe(200);
    expect(bagRes.body.length).toBe(1);
    expect(bagRes.body[0].isNearExpiry).toBe(true);
    expect(bagRes.body[0].isExpired).toBe(false);
    expect(bagRes.body[0].daysToExpiry).toBeLessThanOrEqual(15);
  });

  it('blocks MR sample allocation from warehouse lots with unknown expiry', async () => {
    const mr = await MedicalRepresentative.create({
      name: 'Unknown Expiry MR',
      email: 'unknown-expiry-mr@example.com',
      phone: '9876543299',
      code: 'MR-UNKNOWN-EXPIRY'
    });
    const product = await Product.create({
      name: 'Unknown Expiry Sample',
      sku: 'SKU-UNKNOWN-EXPIRY',
      stockLevel: 10
    });
    const warehouse = await Warehouse.create({
      name: 'Unknown Expiry Sample Warehouse',
      type: 'main',
      isDefault: true
    });
    const lot = await InventoryEntry.create({
      warehouseId: warehouse._id,
      warehouseName: warehouse.name,
      productId: product._id,
      qtyBoxes: 10,
      packing: 1,
      batchNo: 'BATCH-UNKNOWN-EXPIRY',
      qcStatus: 'approved',
      marketReleased: true
    });

    const response = await request(app)
      .post(`/api/medical-reps/${mr._id}/sample-bag/issue`)
      .set('Idempotency-Key', 'sample-bag-unknown-expiry')
      .send({
        productId: product._id.toString(),
        batchNo: 'BATCH-UNKNOWN-EXPIRY',
        qty: 2
      });

    expect(response.status).toBe(400);
    expect(await MrSampleBag.countDocuments({ mrId: mr._id })).toBe(0);
    expect((await InventoryEntry.findById(lot._id).lean()).qtyBoxes).toBe(10);
    expect((await Product.findById(product._id).lean()).stockLevel).toBe(10);
  });

  it('enforces doctor monthly sample quota based on category and custom limit', async () => {
    const mr = await MedicalRepresentative.create({
      name: 'Suresh Kumar',
      email: 'suresh@company.com',
      phone: '9876543210',
      code: 'MR-201'
    });

    // Doctor with category 'B' (Default quota: 5 units/month)
    const doctor = await Doctor.create({
      name: 'Dr. Category B Doctor',
      category: 'B',
      phone: '9876543211',
      monthlySampleQuota: 5
    });

    const prod = await Product.create({
      name: 'Syrup Sample',
      sku: 'SKU-SMP-02',
      stockLevel: 100
    });

    await createTraceableBag({
      mrId: mr._id, product: prod, batchNo: 'BATCH-QUOTA-01', qty: 20,
      expiryDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000)
    });

    // Visit 1: Hand over 4 samples (Allowed)
    const visit1 = await request(app)
      .post(`/api/medical-reps/${mr._id}/visits`)
      .send({
        doctorId: doctor._id.toString(),
        doctorName: doctor.name,
        purpose: 'sampling',
        sampleDetails: [{ productId: prod._id.toString(), name: prod.name, qty: 4 }]
      });

    expect(visit1.status).toBe(201);

    // Visit 2: Attempt to hand over 3 more samples (4 + 3 = 7 > quota 5 -> Blocked)
    const visit2 = await request(app)
      .post(`/api/medical-reps/${mr._id}/visits`)
      .send({
        doctorId: doctor._id.toString(),
        doctorName: doctor.name,
        purpose: 'sampling',
        sampleDetails: [{ productId: prod._id.toString(), name: prod.name, qty: 3 }]
      });

    expect(visit2.status).toBe(400);
    expect(visit2.body.error).toContain('Sample monthly quota exceeded');
    expect(visit2.body.monthlyQuota).toBe(5);
    expect(visit2.body.alreadyGivenQty).toBe(4);
  });

  it('serializes concurrent sample visits against one doctor monthly quota', async () => {
    const mr = await MedicalRepresentative.create({
      name: 'Concurrent Quota MR',
      email: 'quota-mr@example.com',
      phone: '9876543212',
      code: 'MR-QUOTA-01'
    });
    const doctor = await Doctor.create({
      name: 'Dr. Concurrent Quota',
      category: 'B',
      monthlySampleQuota: 5
    });
    const product = await Product.create({
      name: 'Concurrent Sample',
      sku: 'SKU-QUOTA-CONCURRENT',
      stockLevel: 20
    });
    await createTraceableBag({
      mrId: mr._id, product, batchNo: 'BATCH-QUOTA-CONCURRENT', qty: 20,
      expiryDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000)
    });

    const submitVisit = () => request(app)
      .post(`/api/medical-reps/${mr._id}/visits`)
      .send({
        doctorId: doctor._id.toString(),
        doctorName: doctor.name,
        purpose: 'sampling',
        sampleDetails: [{ productId: product._id.toString(), name: product.name, qty: 4 }]
      });

    const results = await Promise.all([submitVisit(), submitVisit()]);
    expect(results.map(result => result.status).sort()).toEqual([201, 400]);
    expect(await MrVisit.countDocuments({ mrId: mr._id })).toBe(1);

    const updatedDoctor = await Doctor.findById(doctor._id).lean();
    const periodKey = `y${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}`;
    expect(Number(updatedDoctor.sampleQuotaUsage?.get?.(periodKey) ?? updatedDoctor.sampleQuotaUsage?.[periodKey])).toBe(4);

    const bag = await MrSampleBag.findOne({ mrId: mr._id, productId: product._id }).lean();
    expect(bag.qty).toBe(16);
  });

  it('sends and verifies doctor sample acknowledgment OTP', async () => {
    const doctor = await Doctor.create({
      name: 'Dr. V. K. Singh',
      phone: '9876500000'
    });

    // 1. Send OTP
    const sendRes = await request(app)
      .post('/api/medical-reps/sample-otp/send')
      .send({ doctorId: doctor._id.toString(), doctorPhone: doctor.phone });

    expect(sendRes.status).toBe(200);
    expect(sendRes.body.success).toBe(true);
    expect(sendRes.body.otp).toBe('1234');

    // 2. Verify with wrong OTP
    const wrongRes = await request(app)
      .post('/api/medical-reps/sample-otp/verify')
      .send({ otpKey: doctor._id.toString(), otp: '9999' });

    expect(wrongRes.status).toBe(400);
    expect(wrongRes.body.verified).toBe(false);

    // 3. Verify with correct OTP
    const verifyRes = await request(app)
      .post('/api/medical-reps/sample-otp/verify')
      .send({ otpKey: doctor._id.toString(), otp: '1234' });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.verified).toBe(true);
  });

  it('logs doctor visit with digital signature and verified OTP status', async () => {
    const mr = await MedicalRepresentative.create({
      name: 'Suresh Kumar',
      email: 'suresh@company.com',
      phone: '9876543210',
      code: 'MR-201'
    });

    const doc = await Doctor.create({
      name: 'Dr. Signature Doctor',
      phone: '9876543222',
      // Explicit authority-configured quota; category defaults are intentionally disabled.
      monthlySampleQuota: 10
    });

    const prod = await Product.create({ name: 'Churna', sku: 'SKU-SMP-03', stockLevel: 50 });
    await createTraceableBag({
      mrId: mr._id, product: prod, batchNo: 'BATCH-SIGNATURE-01', qty: 10,
      expiryDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000)
    });

    const visitRes = await request(app)
      .post(`/api/medical-reps/${mr._id}/visits`)
      .send({
        doctorId: doc._id.toString(),
        doctorName: doc.name,
        purpose: 'sampling',
        doctorSignature: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0...',
        sampleAckOtp: '1234',
        sampleOtpVerified: true,
        sampleDetails: [{ productId: prod._id.toString(), name: prod.name, qty: 2 }]
      });

    expect(visitRes.status).toBe(201);
    expect(visitRes.body.doctorSignature).toContain('data:image/svg+xml');
    expect(visitRes.body.sampleOtpVerified).toBe(true);
  });
});

const express = require('express');
const MedicalRepresentative = require('../../../models/MedicalRepresentative');
const MrSampleBag = require('../../../models/MrSampleBag');
const MrSampleOtp = require('../../../models/MrSampleOtp');
const MrSampleReturn = require('../../../models/MrSampleReturn');
const { authorize } = require('../../../middleware/authorize');
const config = require('../../../src/config');
const { consumeSamplesFromMr } = require('../../../services/mrSampleInventoryService');
const crypto = require('crypto');
const { generateAtomicDocumentNumber } = require('../../../utils/documentCounter');
const idempotency = require('../../../middleware/idempotency');
const { issueSamplesToMr } = require('../../../services/mrSampleInventoryService');
const mongoose = require('mongoose');
const mrSchemas = require('../../../validation/mrSchemas');
const { recordMrSampleIssuances } = require('../../../services/mrSampleInventoryService');
const { requireMrBodyScope } = require('../../../middleware/requireMrScope');
const { requireMrParamScope } = require('../../../middleware/requireMrScope');
const requiredIdempotency = require('../../../middleware/requiredIdempotency');
const { reserveDoctorMonthlySampleQuota } = require('../../../services/mrSampleInventoryService');
const { respondWithError } = require('../../../utils/httpErrors');
const { returnSamplesFromMr } = require('../../../services/mrSampleInventoryService');
const { safeMessage } = require('../../../utils/httpErrors');
const schemas = require('../../../validation/schemas');
const { sendInternalError } = require('../../../utils/sendInternalError');
const { sendWhatsAppNotification } = require('../../../utils/whatsappService');
const { validate } = require('../../../middleware/validate');
const { verifyMrAccess } = require('../../../utils/medicalRepAccess');
const { withTransaction } = require('../../../utils/withTransaction');

const router = express.Router();

// ─── MR Sample Bag Inventory ───

// ─── MR Sample Bag Inventory ───

router.get('/:mrId/sample-bag', authorize('mr:view'), requireMrParamScope(), async (req, res) => {
  try {
    if (!(await verifyMrAccess(req, req.params.mrId, MedicalRepresentative))) {
      return res.status(403).json({ error: 'Access denied: You can only view your own sample bag.' });
    }

    const items = await MrSampleBag.find({ mrId: req.params.mrId })
      .populate('productId', 'name sku unit category')
      .lean();

    const now = Date.now();
    const enriched = items.map(item => {
      let daysToExpiry = null;
      let isNearExpiry = false;
      let isExpired = false;

      if (item.expiryDate) {
        const diffMs = new Date(item.expiryDate).getTime() - now;
        daysToExpiry = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
        if (daysToExpiry <= 0) {
          isExpired = true;
        } else if (daysToExpiry <= 30) {
          isNearExpiry = true;
        }
      }

      return {
        ...item,
        daysToExpiry,
        isNearExpiry,
        isExpired
      };
    });

    res.json(enriched);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.post('/:mrId/sample-bag/issue', authorize('mr:edit'), requireMrParamScope(), validate(schemas.mrSampleIssueSchema), requiredIdempotency, async (req, res) => {
  try {
    if (!(await verifyMrAccess(req, req.params.mrId, MedicalRepresentative))) return res.status(403).json({ error: 'Access denied' });
    const { productId, batchNo = '', qty, warehouseId } = req.body;
    const result = await issueSamplesToMr({
      mrId: req.params.mrId,
      items: [{ productId, batchNo, qty }],
      warehouseId: warehouseId || null,
      actorId: mongoose.Types.ObjectId.isValid(req.user?.id) ? req.user.id : null,
      actorName: req.user?.name || 'System',
    });
    if (req.io) req.io.emit('medrep_updated', { type: 'sample_issued', mrId: req.params.mrId, productId });
    res.status(201).json({ warehouseId: result.warehouse._id, items: result.items });
  } catch (err) {
    res.status(err.code === 'WAREHOUSE_NOT_FOUND' ? 404 : 400).json({ error: safeMessage(err, 'Unable to complete the sample operation'), code: err.code || 'SAMPLE_ISSUE_FAILED' });
  }
});

// ─── Doctor Sample OTP Acknowledgment ───

router.post('/sample-otp/send', authorize('mr:visits'), idempotency, validate(mrSchemas.otpSend), async (req, res) => {
  try {
    const { doctorId, doctorPhone, doctorName } = req.body;
    if (!doctorId && !doctorPhone && !doctorName) return res.status(400).json({ error: 'doctorId, doctorPhone, or doctorName is required' });
    const otpKey = String(doctorId || doctorPhone || doctorName).trim().toLowerCase();
    const keyHash = crypto.createHash('sha256').update(otpKey).digest('hex');
    const isMock = process.env.ALLOW_MOCK_OTP === 'true'
      && ['test', 'development'].includes(process.env.NODE_ENV);
    if (config.isProduction && isMock) return res.status(503).json({ error: 'Mock OTP is disabled in production' });
    if (config.isProduction && (!config.twilio?.accountSid || !config.twilio?.authToken || !config.twilio?.whatsappNumber || !doctorPhone)) {
      return res.status(503).json({ error: 'Production sample OTP requires a configured WhatsApp provider and doctor phone number' });
    }

    const otp = isMock ? '1234' : String(crypto.randomInt(100000, 1000000));
    const codeHash = crypto.createHash('sha256').update(otp).digest('hex');
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    if (!isMock) {
      const delivery = await sendWhatsAppNotification(doctorPhone, `Your doctor sample acknowledgement OTP is ${otp}. It expires in 10 minutes.`, { purpose: 'transactional', source: 'sample_otp' });
      if (!delivery?.success || delivery.simulated) return res.status(503).json({ error: 'Unable to deliver sample OTP through the configured provider' });
    }

    await MrSampleOtp.findOneAndUpdate(
      { keyHash },
      { $set: { codeHash, expiresAt, attempts: 0, usedAt: null } },
      { upsert: true, returnDocument: 'after', runValidators: true }
    );
    res.json({ success: true, message: isMock ? 'Development sample OTP generated.' : 'Sample verification OTP sent to doctor.', otpKey, ...(isMock ? { otp } : {}) });
  } catch (err) { sendInternalError(err, req, res); }
});

router.post('/sample-otp/verify', authorize('mr:visits'), idempotency, validate(mrSchemas.otpVerify), async (req, res) => {
  try {
    const { otpKey, otp } = req.body;
    if (!otpKey || !otp) return res.status(400).json({ error: 'otpKey and otp are required' });
    const keyHash = crypto.createHash('sha256').update(String(otpKey).trim().toLowerCase()).digest('hex');
    const record = await MrSampleOtp.findOne({ keyHash });
    if (!record || record.usedAt || record.expiresAt < new Date()) return res.status(400).json({ verified: false, error: 'OTP expired or not requested' });
    if (record.attempts >= 5) return res.status(429).json({ verified: false, error: 'Too many OTP attempts. Request a new code.' });
    const codeHash = crypto.createHash('sha256').update(String(otp).trim()).digest('hex');
    if (!crypto.timingSafeEqual(Buffer.from(record.codeHash), Buffer.from(codeHash))) {
      record.attempts += 1;
      await record.save();
      return res.status(400).json({ verified: false, error: 'Invalid OTP entered' });
    }
    record.usedAt = new Date();
    await record.save();
    res.json({ verified: true, message: 'Doctor sample acknowledgment OTP verified successfully.' });
  } catch (err) { sendInternalError(err, req, res); }
});

// ─── MR Field Bag Sample Stock API ───

// GET /api/medical-reps/:mrId/sample-stock — backwards-compatible view of the canonical MR sample bag
router.get('/:mrId/sample-stock', authorize('mr:view'), requireMrParamScope(), async (req, res) => {
  try {
    if (!(await verifyMrAccess(req, req.params.mrId, MedicalRepresentative))) return res.status(403).json({ error: 'Access denied' });
    const stock = await MrSampleBag.find({ mrId: req.params.mrId }).populate('productId', 'name sku productType packing stockLevel').lean();
    res.json(stock);
  } catch (err) { sendInternalError(err, req, res); }
});

// GET /api/medical-reps/:mrId/sample-stock/returns — immutable quarantine return history
router.get('/:mrId/sample-stock/returns', authorize('mr:view'), requireMrParamScope(), async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const filter = { mrId: { $eq: req.params.mrId } };
    const [items, total] = await Promise.all([
      MrSampleReturn.find(filter).sort({ returnedAt: -1 }).skip((page - 1) * limit).limit(limit).populate('items.productId', 'name sku').lean(),
      MrSampleReturn.countDocuments(filter)
    ]);
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (err) { sendInternalError(err, req, res); }
});

// POST /api/medical-reps/:mrId/sample-stock/return — return batch-specific stock to quarantine, never directly to saleable inventory
router.post('/:mrId/sample-stock/return', authorize('mr:edit'), requireMrParamScope(), requiredIdempotency, validate(mrSchemas.sampleReturn), async (req, res) => {
  try {
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!mongoose.Types.ObjectId.isValid(actorId) || !actorName) {
      return res.status(403).json({ error: 'Authenticated return recorder identity is required' });
    }
    if (!Array.isArray(req.body?.items) || req.body.items.length === 0) {
      return res.status(400).json({ error: 'At least one batch-specific sample return line is required' });
    }
    const returnNo = await generateAtomicDocumentNumber('mrSampleReturnNo', 'MRR-', 6);
    const record = await withTransaction(session => returnSamplesFromMr({
      mrId: req.params.mrId,
      items: req.body.items,
      actorId: String(actorId),
      actorName,
      reason: req.body.reason,
      returnNo,
      session
    }));
    if (req.io) req.io.emit('medrep_updated', { type: 'sample_returned', mrId: req.params.mrId, returnId: record._id });
    res.status(201).json(record);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request', code: 'SAMPLE_RETURN_FAILED' });
  }
});

// POST /api/medical-reps/:mrId/sample-stock/issue — allocate approved warehouse stock into the canonical MR bag
router.post('/:mrId/sample-stock/issue', authorize('mr:edit'), requireMrParamScope(), requiredIdempotency, validate(mrSchemas.sampleIssue), async (req, res) => {
  try {
    if (!(await verifyMrAccess(req, req.params.mrId, MedicalRepresentative))) return res.status(403).json({ error: 'Access denied' });
    const { items, warehouseId } = req.body;
    if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: 'items array is required' });
    const mr = await MedicalRepresentative.findById(req.params.mrId);
    if (!mr) return res.status(404).json({ error: 'MR not found' });
    if (mr.isActive === false) return res.status(409).json({ error: 'Inactive medical representatives cannot receive new sample stock', code: 'MR_INACTIVE_SAMPLE_ALLOCATION_BLOCKED' });
    const result = await issueSamplesToMr({
      mrId: req.params.mrId, items, warehouseId: warehouseId || null,
      actorId: mongoose.Types.ObjectId.isValid(req.user?.id) ? req.user.id : null,
      actorName: req.user?.name || 'System',
    });
    res.json({ message: `Sample stock allocated to ${mr.name}`, warehouseId: result.warehouse._id, stock: result.items });
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to complete the medical representative request', code: 'SAMPLE_ISSUE_FAILED' }); }
});

// POST /api/medical-reps/sample-stock/issue-to-doctor — backwards-compatible direct issuance using the same MR bag
router.post('/sample-stock/issue-to-doctor', authorize('mr:visits'), requireMrBodyScope('mrId'), requiredIdempotency, validate(mrSchemas.sampleIssueToDoctor), async (req, res) => {
  try {

    if (typeof req.body?.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.body.mrId) ||
        typeof req.body?.doctorId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.body.doctorId) ||
        typeof req.body?.productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.body.productId)) {
      return res.status(400).json({ error: 'Valid MR, doctor and product identifiers are required' });
    }
    const Product = require('../../../models/Product');
    const { mrId, doctorId, productId, qty, date, batchNo = '' } = req.body;
    if (typeof mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(mrId) ||
        typeof doctorId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(doctorId) ||
        typeof productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(productId)) {
      return res.status(400).json({ error: 'Valid MR, doctor and product identifiers are required' });
    }
    const qtyVal = Number(qty);
    if (!Number.isInteger(qtyVal) || qtyVal < 1) return res.status(400).json({ error: 'Sample quantity must be a positive whole number' });
    if (typeof batchNo !== 'string' || batchNo.length > 100) return res.status(400).json({ error: 'Invalid sample batch number' });
    const visitDate = date === undefined ? new Date() : new Date(date);
    if (Number.isNaN(visitDate.getTime())) return res.status(400).json({ error: 'Invalid sample issuance date' });
    if (!(await verifyMrAccess(req, mrId, MedicalRepresentative))) return res.status(403).json({ error: 'Access denied' });
    const issuance = await withTransaction(async session => {
      const Doctor = require('../../../models/Doctor');
      const doctor = await Doctor.findOne({ _id: { $eq: doctorId } }).session(session).lean();
      if (!doctor) {
        const error = new Error('Doctor record not found');
        error.code = 'SAMPLE_DOCTOR_NOT_FOUND';
        throw error;
      }
      if (doctor.monthlySampleQuota === null || doctor.monthlySampleQuota === undefined ||
          !Number.isInteger(Number(doctor.monthlySampleQuota)) || Number(doctor.monthlySampleQuota) < 0) {
        const error = new Error('An administrator must configure an approved whole-unit monthly sample quota for this doctor before sample handover.');
        error.code = 'SAMPLE_QUOTA_POLICY_REQUIRED';
        throw error;
      }
      const monthlyQuota = Number(doctor.monthlySampleQuota);
      await reserveDoctorMonthlySampleQuota({
        doctorId,
        doctorName: doctor.name,
        visitDate,
        requestedQty: qtyVal,
        monthlyQuota,
        session
      });
      const consumed = await consumeSamplesFromMr({ mrId, sampleDetails: [{ productId, qty: qtyVal, batchNo }], session });
      const prod = await Product.findOne({ _id: { $eq: productId } }).session(session).lean();
      // COGS is derived only from explicit source InventoryEntry purchase-rate basis
      // carried through the MR field bag. Unknown legacy source costs remain unavailable;
      // never substitute the product's selling price or MRP for actual sample COGS.
      const [created] = await recordMrSampleIssuances({
        mrId,
        doctorId,
        date: visitDate,
        allocations: consumed.allocations,
        session
      });

      const SampleConversion = require('../../../models/SampleConversion');
      const mrObj = req.body.mrName ? null : await MedicalRepresentative.findOne({ _id: { $eq: mrId } }).session(session).lean();
      const mrName = req.body.mrName || (mrObj ? mrObj.name : 'Medical Rep');
      const doctorName = req.body.doctorName || doctor.name || 'Doctor';
      const productName = req.body.productName || (prod ? prod.name : 'Sample Product');
      await SampleConversion.create([{
        mrId, mrName, doctorId, doctorName, productId, productName,
        samplesQtyGiven: qtyVal,
        givenDate: visitDate,
        conversionStatus: 'pending'
      }], { session });

      return created;
    });
    if (req.io) req.io.emit('medrep_updated', { type: 'sample_given_to_doctor', mrId, doctorId, productId });
    res.status(201).json(issuance);
  } catch (err) {
    const status = err.code === 'SAMPLE_QUOTA_POLICY_REQUIRED' ? 409 : 400;
    res.status(status).json({ error: safeMessage(err, 'Unable to complete the sample operation'), code: err.code || 'SAMPLE_CONSUME_FAILED' });
  }
});

module.exports = router;

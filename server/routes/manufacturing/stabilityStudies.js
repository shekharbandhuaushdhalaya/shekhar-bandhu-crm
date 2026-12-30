const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const mongoose = require('mongoose');
const StabilityStudy = require('../../models/StabilityStudy');
const Product = require('../../models/Product');
const BatchProduction = require('../../models/BatchProduction');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');
const { readListWindow, sendList } = require('../../utils/listWindow');

const numeric = z.union([z.number(), z.string()]);
const stabilitySchemas = {
  create: z.object({
    productId: z.string().optional(),
    batchId: z.string().optional(),
    studyType: z.string().optional(),
    durationMonthsStudied: numeric.optional(),
    grantedShelfLifeYears: numeric.optional(),
    reportRef: z.string().optional(),
    notes: z.string().optional(),
  }).passthrough(),
  followUp: z.object({
    realTimeFollowUpStudyId: z.string().optional(),
    reportSubmittedAt: z.union([z.string(), z.number()]).optional(),
    reportRef: z.string().optional(),
  }).passthrough().default({}),
};

const router = express.Router();
const STUDY_TYPES = ['accelerated', 'real_time'];
const LIST_FILTERS = new Set(['productId', 'studyType', 'status', 'page', 'limit']);

function validDate(value) {
  if (value === undefined || value === null || value === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// GET /api/stability-studies — List stability studies
router.get('/', authorize('manufacturing:view'), async (req, res) => {
  try {
    const unsupported = Object.keys(req.query).filter(key => !LIST_FILTERS.has(key));
    if (unsupported.length) return res.status(400).json({ error: 'Unsupported stability study filter', fields: unsupported });
    const { productId, studyType, status } = req.query;
    const filter = {};
    if (productId) {
      if (typeof productId !== 'string' || !mongoose.isValidObjectId(productId)) return res.status(400).json({ error: 'A valid productId is required' });
      filter.productId = new mongoose.Types.ObjectId(productId);
    }
    if (studyType) {
      if (typeof studyType !== 'string' || !STUDY_TYPES.includes(studyType)) return res.status(400).json({ error: 'Unsupported stability study type' });
      filter.studyType = studyType;
    }
    if (status) {
      if (typeof status !== 'string' || !['open', 'follow_up_due', 'closed'].includes(status)) return res.status(400).json({ error: 'Unsupported stability study status' });
      filter.status = status;
    }

    const window = readListWindow(req, res, { defaultLimit: 100, maxLimit: 200 });
    if (!window) return;
    const total = await StabilityStudy.countDocuments(filter);
    const list = await StabilityStudy.find(filter)
      .populate('productId', 'name sku')
      .populate('batchId', 'batchNo')
      .sort({ createdAt: -1, _id: -1 })
      .skip(window.skip)
      .limit(window.limit)
      .lean();
    return sendList(res, { items: list, total, window });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/stability-studies — Create stability study
router.post('/', authorize('manufacturing:edit'), idempotency, validate(stabilitySchemas.create), async (req, res) => {
  try {
    const { productId, batchId, studyType, durationMonthsStudied, grantedShelfLifeYears, reportRef, notes } = req.body;
    if (typeof productId !== 'string' || !mongoose.isValidObjectId(productId) ||
        typeof studyType !== 'string' || !STUDY_TYPES.includes(studyType) ||
        !Number.isFinite(Number(durationMonthsStudied)) || Number(durationMonthsStudied) <= 0 || Number(durationMonthsStudied) > 120 ||
        !Number.isFinite(Number(grantedShelfLifeYears)) || Number(grantedShelfLifeYears) <= 0 || Number(grantedShelfLifeYears) > 50 ||
        (batchId !== undefined && batchId !== null && (typeof batchId !== 'string' || !mongoose.isValidObjectId(batchId))) ||
        (reportRef !== undefined && (typeof reportRef !== 'string' || reportRef.trim().length > 200)) ||
        (notes !== undefined && (typeof notes !== 'string' || notes.length > 2000))) {
      return res.status(400).json({ error: 'Valid product, study type, duration (0–120 months), shelf life (0–50 years), optional batch and bounded report/notes are required' });
    }

    const productObjectId = new mongoose.Types.ObjectId(productId);
    const prod = await Product.findById(productObjectId);
    if (!prod) return res.status(404).json({ error: 'Product not found' });
    if (batchId) {
      const batch = await BatchProduction.findById(new mongoose.Types.ObjectId(batchId)).select('productId').lean();
      if (!batch) return res.status(404).json({ error: 'Batch not found' });
      if (String(batch.productId) !== String(productId)) return res.status(409).json({ error: 'Stability study batch must belong to the selected product' });
    }

    const realTimeFollowUpDueBy = studyType === 'accelerated'
      ? new Date(Date.now() + (Number(grantedShelfLifeYears) + 1) * 365 * 24 * 60 * 60 * 1000)
      : null;
    const study = await StabilityStudy.create({
      productId: productObjectId,
      batchId: batchId ? new mongoose.Types.ObjectId(batchId) : null,
      studyType,
      durationMonthsStudied: Number(durationMonthsStudied),
      grantedShelfLifeYears: Number(grantedShelfLifeYears),
      reportRef: (reportRef || '').trim(),
      realTimeFollowUpDueBy,
      notes: (notes || '').trim(),
      status: 'open'
    });
    res.status(201).json(study);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the stability study request' });
  }
});

// PATCH /api/stability-studies/:id/follow-up — Link real-time follow-up study
router.patch('/:id/follow-up', authorize('manufacturing:edit'), idempotency, validate(stabilitySchemas.followUp), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'A valid stability study identifier is required' });
    const { realTimeFollowUpStudyId, reportSubmittedAt, reportRef } = req.body;
    if (typeof realTimeFollowUpStudyId !== 'string' || !mongoose.isValidObjectId(realTimeFollowUpStudyId) ||
        (reportSubmittedAt !== undefined && !validDate(reportSubmittedAt)) ||
        (reportRef !== undefined && (typeof reportRef !== 'string' || !reportRef.trim() || reportRef.trim().length > 200))) {
      return res.status(400).json({ error: 'A valid real-time follow-up study, submission date and bounded report reference are required' });
    }
    if (String(req.params.id) === String(realTimeFollowUpStudyId)) return res.status(400).json({ error: 'A study cannot be its own real-time follow-up' });

    const study = await StabilityStudy.findById(req.params.id);
    if (!study) return res.status(404).json({ error: 'Stability study not found' });
    if (study.studyType !== 'accelerated' || !['open', 'follow_up_due'].includes(study.status) || study.submittedToLicensingAuthority) {
      return res.status(409).json({ error: 'Only an open accelerated study can be submitted with a real-time follow-up' });
    }
    const followUp = await StabilityStudy.findById(new mongoose.Types.ObjectId(realTimeFollowUpStudyId)).select('productId studyType status').lean();
    if (!followUp) return res.status(404).json({ error: 'Real-time follow-up study not found' });
    if (followUp.studyType !== 'real_time' || String(followUp.productId) !== String(study.productId) || followUp.status === 'closed') {
      return res.status(409).json({ error: 'Follow-up must be an open real-time study for the same product' });
    }

    const submittedAt = validDate(reportSubmittedAt) || new Date();
    if (submittedAt > new Date()) return res.status(400).json({ error: 'Report submission date cannot be in the future' });
    const updated = await StabilityStudy.findOneAndUpdate(
      { _id: study._id, studyType: 'accelerated', status: study.status, submittedToLicensingAuthority: { $ne: true }, realTimeFollowUpStudyId: null },
      { $set: {
        realTimeFollowUpStudyId,
        submittedToLicensingAuthority: true,
        reportSubmittedAt: submittedAt,
        ...(reportRef !== undefined ? { reportRef: reportRef.trim() } : {}),
        status: 'closed'
      } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!updated) return res.status(409).json({ error: 'Stability study changed concurrently; reload before retrying' });
    res.json(updated);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the stability study request' });
  }
});

module.exports = router;

const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const mongoose = require('mongoose');
const Product = require('../../models/Product');
const qualitySpecSchemas = {
  create: z.object({
    productId: z.string().optional(),
    systemOfMedicine: z.string().optional(),
    dosageForm: z.string().optional(),
    pharmacopoeialStandard: z.string().optional(),
    monographReference: z.string().optional(),
    specificationVersion: z.string().optional(),
    effectiveDate: z.union([z.string(), z.number()]).optional(),
    tests: z.array(z.unknown()).optional(),
    sourceNote: z.string().optional(),
  }).passthrough(),
};

const router = express.Router();
const ProductQualitySpecification = require('../../models/ProductQualitySpecification');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');
const { LIST_CAP } = require('../../utils/queryLimits');
const { readListWindow, sendList } = require('../../utils/listWindow');

router.get('/', authorize('quality:view'), async (req, res) => {
  try {
    const filter = {};
    if (req.query.productId !== undefined) {
      if (typeof req.query.productId !== 'string' || !mongoose.Types.ObjectId.isValid(req.query.productId)) {
        return res.status(400).json({ error: 'Invalid productId filter' });
      }
      filter.productId = new mongoose.Types.ObjectId(req.query.productId);
    }
    if (req.query.status !== undefined) {
      if (!['draft', 'approved', 'superseded'].includes(req.query.status)) {
        return res.status(400).json({ error: 'Invalid quality specification status filter' });
      }
      switch (req.query.status) {
        case 'draft': filter.status = 'draft'; break;
        case 'approved': filter.status = 'approved'; break;
        case 'superseded': filter.status = 'superseded'; break;
      }
    }
    const window = readListWindow(req, res, { defaultLimit: LIST_CAP, maxLimit: 200 });
    if (!window) return;
    const total = await ProductQualitySpecification.countDocuments(filter);
    const list = await ProductQualitySpecification.find(filter)
      .populate('productId', 'name sku size')
      .sort({ effectiveDate: -1, _id: -1 })
      .skip(window.skip)
      .limit(window.limit)
      .lean();
    return sendList(res, { items: list, total, window });
  } catch (err) { sendInternalError(err, req, res); }
});

router.post('/', authorize('quality:create'), idempotency, validate(qualitySpecSchemas.create), async (req, res) => {
  try {
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!actorId || !actorName) return res.status(401).json({ error: 'Authenticated specification author identity is required' });
    const { productId, systemOfMedicine, dosageForm, pharmacopoeialStandard, monographReference, specificationVersion, effectiveDate, tests, sourceNote } = req.body || {};
    for (const [field, value] of Object.entries({ productId, dosageForm, pharmacopoeialStandard, specificationVersion })) {
      if (value === undefined || value === null || String(value).trim() === '') return res.status(400).json({ error: field + ' is required' });
    }
    if (typeof productId !== 'string' || !mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({ error: 'productId must be a valid product identifier' });
    }
    const productExists = await Product.exists({ _id: new mongoose.Types.ObjectId(productId) });
    if (!productExists) return res.status(404).json({ error: 'Product not found' });
    if (!Array.isArray(tests) || tests.length === 0) return res.status(400).json({ error: 'At least one product-specific QC test is required' });
    const seen = new Set();
    for (const test of tests) {
      const code = String(test?.code || '').trim().toUpperCase();
      if (!code || !String(test?.name || '').trim() || !String(test?.specification || '').trim()) {
        return res.status(400).json({ error: 'Each test requires a unique code, name and specification' });
      }
      if (seen.has(code)) return res.status(400).json({ error: 'Duplicate QC test code: ' + code });
      seen.add(code);
    }
    if (!tests.some(test => test.mandatory !== false)) return res.status(400).json({ error: 'At least one mandatory QC test is required' });
    const effective = effectiveDate === undefined ? new Date() : new Date(effectiveDate);
    if (Number.isNaN(effective.getTime())) return res.status(400).json({ error: 'effectiveDate must be a valid date' });
    const spec = await ProductQualitySpecification.create({
      productId: new mongoose.Types.ObjectId(productId), systemOfMedicine, dosageForm: String(dosageForm).trim(),
      pharmacopoeialStandard: String(pharmacopoeialStandard).trim(),
      monographReference, specificationVersion: String(specificationVersion).trim(),
      effectiveDate: effective, tests: tests.map(test => ({
        code: String(test.code).trim().toUpperCase(), name: String(test.name).trim(),
        category: test.category, specification: String(test.specification).trim(),
        unit: test.unit || '', methodReference: test.methodReference || '',
        mandatory: test.mandatory !== false
      })),
      sourceNote: typeof sourceNote === 'string' ? sourceNote.trim() : '',
      status: 'draft', createdByUserId: actorId, createdByName: actorName,
      approvedBy: null, approvedByName: '', approvedAt: null
    });
    res.status(201).json(spec);
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to complete the quality specification request' }); }
});

router.patch('/:id/approve', authorize('quality:approve'), idempotency, async (req, res) => {
  try {
    const spec = await ProductQualitySpecification.findById(req.params.id);
    if (!spec) return res.status(404).json({ error: 'Specification not found' });
    const reviewerId = req.user?.id || req.user?._id;
    const reviewerName = req.user?.name || req.user?.email;
    if (!reviewerId || !reviewerName) return res.status(401).json({ error: 'Authenticated QA approver identity is required' });
    if (spec.status !== 'draft') return res.status(409).json({ error: 'Only draft quality specifications can be approved' });
    if (spec.createdByUserId && String(spec.createdByUserId) === String(reviewerId)) {
      return res.status(409).json({ error: 'The specification author cannot approve their own specification' });
    }
    const tests = Array.isArray(spec.tests) ? spec.tests : [];
    const codes = tests.map(test => String(test.code || '').trim().toUpperCase());
    if (!tests.length || !tests.some(test => test.mandatory !== false) || codes.some(code => !code) || new Set(codes).size !== codes.length) {
      return res.status(409).json({ error: 'Specification requires unique test codes and at least one mandatory test before approval' });
    }
    if (tests.some(test => !String(test.name || '').trim() || !String(test.specification || '').trim())) {
      return res.status(409).json({ error: 'Every specification test requires a name and approved acceptance specification' });
    }
    // The conditional update makes maker-checker approval atomic: only one
    // reviewer can transition a draft, even when approvals race concurrently.
    const approved = await ProductQualitySpecification.findOneAndUpdate(
      { _id: spec._id, status: 'draft', createdByUserId: { $ne: reviewerId } },
      { $set: {
        status: 'approved',
        approvedBy: reviewerId,
        approvedByName: reviewerName,
        approvedAt: new Date()
      } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!approved) {
      return res.status(409).json({ error: 'Specification was changed or approved by another reviewer; reload before retrying' });
    }
    res.json(approved);
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to complete the quality specification request' }); }
});

module.exports = router;

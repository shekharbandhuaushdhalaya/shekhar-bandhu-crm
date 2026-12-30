const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const mongoose = require('mongoose');
const VendorQualification = require('../../models/VendorQualification');
const Vendor = require('../../models/Vendor');
const RawMaterial = require('../../models/RawMaterial');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');
const { readListWindow, sendList } = require('../../utils/listWindow');

const numeric = z.union([z.number(), z.string()]);
const qualificationSchemas = {
  create: z.object({
    vendorId: z.string().optional(),
    qualificationStatus: z.string().optional(),
    auditDate: z.union([z.string(), z.number()]).optional(),
    nextAuditDue: z.union([z.string(), z.number()]).optional(),
    gmpComplianceScore: numeric.optional(),
    findings: z.union([z.string(), z.array(z.unknown())]).optional(),
    rawMaterialIds: z.array(z.string()).optional(),
    documents: z.array(z.unknown()).optional(),
  }).passthrough(),
  verify: z.object({
    verificationNotes: z.string().optional(),
  }).passthrough().default({}),
};

const router = express.Router();

// GET /api/vendor-qualifications — List supplier qualification audit records.
router.get('/', authorize('manufacturing:view'), async (req, res) => {
  try {
    const allowedKeys = new Set(['vendorId', 'status', 'rawMaterialId', 'page', 'limit']);
    if (Object.keys(req.query).some(key => !allowedKeys.has(key))) {
      return res.status(400).json({ error: 'Unsupported supplier qualification filter' });
    }
    const { vendorId, status, rawMaterialId } = req.query;
    if (vendorId !== undefined && (typeof vendorId !== 'string' || !mongoose.isValidObjectId(vendorId))) {
      return res.status(400).json({ error: 'vendorId must be a valid identifier' });
    }
    if (rawMaterialId !== undefined && (typeof rawMaterialId !== 'string' || !mongoose.isValidObjectId(rawMaterialId))) {
      return res.status(400).json({ error: 'rawMaterialId must be a valid identifier' });
    }
    if (status !== undefined && (typeof status !== 'string' || !['pending_verification', 'approved', 'conditional', 'disqualified'].includes(status))) {
      return res.status(400).json({ error: 'Invalid supplier qualification status filter' });
    }
    const filter = {};
    if (vendorId) filter.vendorId = new mongoose.Types.ObjectId(vendorId);
    if (status) {
      switch (status) {
        case 'pending_verification': filter.qualificationStatus = 'pending_verification'; break;
        case 'approved': filter.qualificationStatus = 'approved'; break;
        case 'conditional': filter.qualificationStatus = 'conditional'; break;
        case 'disqualified': filter.qualificationStatus = 'disqualified'; break;
      }
    }
    if (rawMaterialId) filter.rawMaterialIds = new mongoose.Types.ObjectId(rawMaterialId);
    // Preserve the legacy array response while bounding the amount of audit history returned.
    const window = readListWindow(req, res, { defaultLimit: 100, maxLimit: 200 });
    if (!window) return;
    const total = await VendorQualification.countDocuments(filter);
    const list = await VendorQualification.find(filter).sort({ auditDate: -1, _id: -1 }).skip(window.skip).limit(window.limit).lean();
    return sendList(res, { items: list, total, window });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/vendor-qualifications — Record a supplier audit with explicit evidence.
router.post('/', authorize('manufacturing:qcApprove'), idempotency, validate(qualificationSchemas.create), async (req, res) => {
  try {
    const {
      vendorId, qualificationStatus = 'conditional', auditDate, nextAuditDue,
      gmpComplianceScore, findings, rawMaterialIds, documents
    } = req.body;

    if (!vendorId || !mongoose.isValidObjectId(vendorId)) {
      return res.status(400).json({ error: 'A valid vendorId is required' });
    }
    if (!['approved', 'conditional', 'disqualified'].includes(qualificationStatus)) {
      return res.status(400).json({ error: 'Invalid qualificationStatus' });
    }
    const auditorId = req.user?.id || req.user?._id;
    const auditorName = req.user?.name || req.user?.email;
    if (!auditorId || !auditorName) {
      return res.status(403).json({ error: 'Authenticated auditor identity is required' });
    }

    const auditAt = auditDate ? new Date(auditDate) : new Date();
    const nextDue = nextAuditDue ? new Date(nextAuditDue) : null;
    if (!Number.isFinite(auditAt.getTime()) || auditAt > new Date()) {
      return res.status(400).json({ error: 'auditDate must be a valid date no later than today' });
    }
    if (!nextDue || !Number.isFinite(nextDue.getTime()) || nextDue <= auditAt) {
      return res.status(400).json({ error: 'A valid nextAuditDue after auditDate is required' });
    }

    if (!Array.isArray(rawMaterialIds) || rawMaterialIds.length === 0 || rawMaterialIds.length > 100 ||
      rawMaterialIds.some(id => typeof id !== 'string' || !mongoose.isValidObjectId(id))) {
      return res.status(400).json({ error: 'Select between 1 and 100 valid raw materials for this qualification' });
    }
    const normalizedMaterialIds = rawMaterialIds.map(id => id.toLowerCase());
    if (new Set(normalizedMaterialIds).size !== normalizedMaterialIds.length) {
      return res.status(400).json({ error: 'Duplicate raw materials are not allowed in a supplier qualification' });
    }
    if (!Array.isArray(documents) || documents.length === 0 || documents.length > 20 || documents.some(doc =>
      !doc || typeof doc.name !== 'string' || !doc.name.trim() || doc.name.trim().length > 200 ||
      typeof doc.url !== 'string' || !doc.url.trim() || doc.url.trim().length > 1000
    )) {
      return res.status(400).json({ error: 'Provide between 1 and 20 named evidence references; names must be at most 200 characters and references at most 1000 characters' });
    }
    if (findings !== undefined && (typeof findings !== 'string' || findings.length > 4000)) {
      return res.status(400).json({ error: 'findings must be text of at most 4000 characters' });
    }
    let score = null;
    if (gmpComplianceScore !== undefined && gmpComplianceScore !== null && gmpComplianceScore !== '') {
      score = Number(gmpComplianceScore);
      if (!Number.isFinite(score) || score < 0 || score > 100) {
        return res.status(400).json({ error: 'gmpComplianceScore must be a number from 0 to 100' });
      }
    }
    const normalizedDocuments = documents.map(doc => ({ name: doc.name.trim(), url: doc.url.trim() }));
    const uniqueMaterialIds = normalizedMaterialIds.map((id) => new mongoose.Types.ObjectId(id));
    const [vendor, materials] = await Promise.all([
      Vendor.findById(new mongoose.Types.ObjectId(vendorId)).select('name company').lean(),
      RawMaterial.find({ _id: { $in: uniqueMaterialIds } }).select('_id').lean()
    ]);
    if (!vendor) return res.status(404).json({ error: 'Vendor not found' });
    if (materials.length !== uniqueMaterialIds.length) {
      return res.status(400).json({ error: 'One or more selected raw materials do not exist' });
    }

    const record = await VendorQualification.create({
      vendorId: new mongoose.Types.ObjectId(vendorId),
      vendorName: vendor.company || vendor.name || 'Unnamed vendor',
      qualificationStatus: 'pending_verification',
      proposedQualificationStatus: qualificationStatus,
      auditDate: auditAt,
      nextAuditDue: nextDue,
      auditorName,
      auditedByUserId: auditorId,
      gmpComplianceScore: score,
      findings: typeof findings === 'string' ? findings.trim() : '',
      documents: normalizedDocuments,
      rawMaterialIds: uniqueMaterialIds
    });

    req.io?.emit('vendor_qualification_updated', { type: 'created', id: record._id });
    res.status(201).json(record);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the vendor qualification request' });
  }
});


// PATCH /api/vendor-qualifications/:id/verify — independent review of a supplier audit.
router.patch('/:id/verify', authorize('manufacturing:qcApprove'), idempotency, validate(qualificationSchemas.verify), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'A valid supplier qualification identifier is required' });
    const record = await VendorQualification.findById(req.params.id);
    if (!record) return res.status(404).json({ error: 'Vendor qualification record not found' });
    if (record.qualificationStatus !== 'pending_verification') {
      return res.status(409).json({ error: 'Only pending supplier qualification records can be verified' });
    }
    const reviewerId = req.user?.id || req.user?._id;
    const reviewerName = req.user?.name || req.user?.email;
    if (!reviewerId || !reviewerName) {
      return res.status(403).json({ error: 'Authenticated independent reviewer identity is required' });
    }
    if (!Array.isArray(record.documents) || record.documents.length === 0 || record.documents.some(doc => !doc?.name?.trim() || !doc?.url?.trim())) {
      return res.status(409).json({ error: 'Supplier qualification cannot be approved without named supporting evidence references', code: 'SUPPLIER_QUALIFICATION_EVIDENCE_REQUIRED' });
    }
    if (String(record.auditedByUserId || '') === String(reviewerId)) {
      return res.status(403).json({ error: 'The supplier auditor cannot verify their own qualification decision', code: 'SUPPLIER_QUALIFICATION_MAKER_CHECKER_REQUIRED' });
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (record.nextAuditDue && new Date(record.nextAuditDue) < today && record.proposedQualificationStatus === 'approved') {
      return res.status(409).json({ error: 'An expired supplier audit cannot be approved', code: 'SUPPLIER_AUDIT_EXPIRED' });
    }
    const verificationNotes = typeof req.body?.verificationNotes === 'string' ? req.body.verificationNotes.trim() : '';
    if (!verificationNotes || verificationNotes.length > 2000) return res.status(400).json({ error: 'Independent verification notes are required and must not exceed 2000 characters' });

    // Conditional pending-state update ensures that concurrent reviewers have one winner.
    const verified = await VendorQualification.findOneAndUpdate(
      { _id: record._id, qualificationStatus: 'pending_verification', auditedByUserId: { $ne: reviewerId } },
      { $set: {
        qualificationStatus: record.proposedQualificationStatus,
        verifiedByUserId: reviewerId,
        verifiedByName: reviewerName,
        verifiedAt: new Date(),
        verificationNotes
      } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!verified) {
      return res.status(409).json({ error: 'Supplier qualification was already verified or changed by another reviewer', code: 'SUPPLIER_QUALIFICATION_CONCURRENT_REVIEW' });
    }
    req.io?.emit('vendor_qualification_updated', { type: 'verified', id: verified._id });
    return res.json(verified);
  } catch (err) {
    return respondWithError(res, err, req, { message: 'Unable to complete the vendor qualification request' });
  }
});

module.exports = router;

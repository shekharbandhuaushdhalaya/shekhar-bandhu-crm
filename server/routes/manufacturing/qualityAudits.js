const express = require('express');
const { z } = require('zod');
const mongoose = require('mongoose');
const InternalAudit = require('../../models/InternalAudit');
const TrainingRecord = require('../../models/TrainingRecord');
const User = require('../../models/User');
const UserFirm = require('../../models/UserFirm');
const { authorize } = require('../../middleware/authorize');
const { assertFirmMembers, findFirmMemberUser, assertFirmWarehouse } = require('../../utils/qualityAuditScope');
const idempotency = require('../../middleware/idempotency');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError, safeMessage } = require('../../utils/httpErrors');

const auditSchemas = {
  create: z.object({
    manufacturingUnitId: z.string().optional(),
    scheduledDate: z.union([z.string(), z.number()]).optional(),
    auditors: z.array(z.unknown()).optional(),
    scope: z.string().optional(),
    findings: z.array(z.unknown()).optional(),
  }).passthrough(),
  update: z.object({
    status: z.string().optional(),
    findings: z.array(z.unknown()).optional(),
    completedDate: z.union([z.string(), z.number()]).optional(),
  }).passthrough().default({}),
};

const router = express.Router();
const AUDIT_STATUSES = ['scheduled', 'in_progress', 'completed'];
const FINDING_SEVERITIES = ['minor', 'major', 'critical'];
const MAX_AUDITORS = 20;
const MAX_OPERATORS = 500;
const MAX_FINDINGS = 100;
const MAX_SCOPE = 2000;

function validFindings(findings) {
  return Array.isArray(findings) && findings.length <= MAX_FINDINGS && findings.every((finding) =>
    finding && typeof finding.area === 'string' && finding.area.trim().length > 0 && finding.area.length <= 160 &&
    typeof finding.observation === 'string' && finding.observation.trim().length > 0 && finding.observation.length <= 2000 &&
    (finding.severity === undefined || FINDING_SEVERITIES.includes(finding.severity)) &&
    (finding.correctiveAction === undefined || (typeof finding.correctiveAction === 'string' && finding.correctiveAction.length <= 2000))
  );
}

// The people an audit or a training record may name. Guarded by the audit permission rather than
// user:view, so a QA lead can record training without being granted the whole staff directory.
router.get('/operators', authorize('manufacturing:audit'), async (req, res) => {
  try {
    if (!req.user?.firmId) return res.status(403).json({ error: 'An active firm context is required' });
    const memberships = await UserFirm.find({ firmId: req.user.firmId, active: true }).select('userId').limit(MAX_OPERATORS).lean();
    const users = await User.find({ _id: { $in: memberships.map((membership) => membership.userId) } })
      .limit(MAX_OPERATORS).select('name role').sort({ name: 1 }).lean();
    res.json(users.map((user) => ({ _id: String(user._id), name: user.name || '', role: user.role || '' })));
  } catch (err) { sendInternalError(err, req, res); }
});

// --- Internal Audits ---
router.get('/internal-audits', authorize('manufacturing:audit'), async (req, res) => {
  try {
    const allowed = new Set(['status', 'manufacturingUnitId', 'limit', 'page']);
    const unsupported = Object.keys(req.query).find((key) => !allowed.has(key));
    if (unsupported) return res.status(400).json({ error: `Unsupported filter: ${unsupported}` });
    const filter = {};
    if (req.query.status !== undefined) {
      if (!AUDIT_STATUSES.includes(req.query.status)) return res.status(400).json({ error: 'Invalid audit status' });
      switch (req.query.status) {
        case 'scheduled': filter.status = 'scheduled'; break;
        case 'in_progress': filter.status = 'in_progress'; break;
        case 'completed': filter.status = 'completed'; break;
      }
    }
    if (req.query.manufacturingUnitId !== undefined) {
      if (!mongoose.isValidObjectId(req.query.manufacturingUnitId)) return res.status(400).json({ error: 'Invalid manufacturing unit ID' });
      filter.manufacturingUnitId = new mongoose.Types.ObjectId(req.query.manufacturingUnitId);
    }
    const hasPagination = req.query.limit !== undefined || req.query.page !== undefined;
    let query = InternalAudit.find(filter).sort({ scheduledDate: -1 });
    if (hasPagination) {
      const limit = req.query.limit === undefined ? 50 : Number(req.query.limit);
      const page = req.query.page === undefined ? 1 : Number(req.query.page);
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(page) || page < 1) {
        return res.status(400).json({ error: 'Pagination must use a positive page and a limit from 1 to 100' });
      }
      query = query.skip((page - 1) * limit).limit(limit);
    }
    res.json(await query.lean());
  } catch (err) { sendInternalError(err, req, res); }
});

router.post('/internal-audits', authorize('manufacturing:audit'), idempotency, validate(auditSchemas.create), async (req, res) => {
  try {
    const { manufacturingUnitId, scheduledDate, auditors, scope, findings } = req.body;
    if (!manufacturingUnitId || !scheduledDate) return res.status(400).json({ error: 'manufacturingUnitId and scheduledDate are required' });
    if (!mongoose.isValidObjectId(manufacturingUnitId)) return res.status(400).json({ error: 'Invalid manufacturing unit ID' });
    const scheduled = new Date(scheduledDate);
    if (Number.isNaN(scheduled.getTime())) return res.status(400).json({ error: 'A valid scheduled date is required' });
    if (auditors !== undefined && (!Array.isArray(auditors) || auditors.length > MAX_AUDITORS ||
      !auditors.every((id) => mongoose.isValidObjectId(id)) || new Set(auditors.map(String)).size !== auditors.length)) {
      return res.status(400).json({ error: 'Auditors must contain up to 20 unique valid user IDs' });
    }
    // Validate independent tenant references concurrently, but retain the
    // historical warehouse-first error precedence if both checks fail.
    const [warehouseCheck, memberCheck] = await Promise.allSettled([
      assertFirmWarehouse(manufacturingUnitId),
      assertFirmMembers(auditors || [], req.user?.firmId),
    ]);
    if (warehouseCheck.status === 'rejected') throw warehouseCheck.reason;
    if (memberCheck.status === 'rejected') throw memberCheck.reason;
    if (scope !== undefined && (typeof scope !== 'string' || scope.length > MAX_SCOPE)) return res.status(400).json({ error: 'Audit scope must be 2000 characters or fewer' });
    if (findings !== undefined && !validFindings(findings)) return res.status(400).json({ error: 'Audit findings are invalid or exceed the allowed limits' });
    const audit = await InternalAudit.create({
      manufacturingUnitId: new mongoose.Types.ObjectId(manufacturingUnitId), scheduledDate: scheduled,
      auditors: (auditors || []).map((id) => new mongoose.Types.ObjectId(id)),
      scope: (scope || '').trim(), findings: findings || [], status: 'scheduled'
    });
    res.status(201).json(audit);
  } catch (err) { res.status(err.status || 400).json({ error: safeMessage(err, 'Unable to complete the quality audit') }); }
});

router.patch('/internal-audits/:id', authorize('manufacturing:audit'), idempotency, validate(auditSchemas.update), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid internal audit ID' });
    const allowed = new Set(['status', 'completedDate', 'findings']);
    const unsupported = Object.keys(req.body).find((key) => !allowed.has(key));
    if (unsupported) return res.status(400).json({ error: `Unsupported audit update: ${unsupported}` });
    const audit = await InternalAudit.findById(req.params.id);
    if (!audit) return res.status(404).json({ error: 'Internal audit record not found' });
    if (audit.status === 'completed') return res.status(409).json({ error: 'Completed audits are immutable' });
    if (req.body.status !== undefined) {
      if (!AUDIT_STATUSES.includes(req.body.status)) return res.status(400).json({ error: 'Invalid audit status' });
      const transitions = { scheduled: ['scheduled', 'in_progress', 'completed'], in_progress: ['in_progress', 'completed'] };
      if (!transitions[audit.status]?.includes(req.body.status)) return res.status(409).json({ error: 'Invalid internal audit status transition' });
      audit.status = req.body.status;
    }
    if (req.body.findings !== undefined) {
      if (!validFindings(req.body.findings)) return res.status(400).json({ error: 'Audit findings are invalid or exceed the allowed limits' });
      audit.findings = req.body.findings;
    }
    if (audit.status === 'completed') {
      if (req.body.completedDate === undefined) return res.status(400).json({ error: 'A completion date is required to complete an audit' });
      const completed = new Date(req.body.completedDate);
      if (Number.isNaN(completed.getTime()) || completed > new Date() || completed < new Date(audit.scheduledDate)) {
        return res.status(400).json({ error: 'Completion date must be valid, no earlier than scheduled and not in the future' });
      }
      audit.completedDate = completed;
    } else if (req.body.completedDate !== undefined) {
      return res.status(400).json({ error: 'Completion date can only be set when completing an audit' });
    }
    await audit.save();
    res.json(audit);
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to complete the quality audit request' }); }
});

// --- Training Records (legacy quality-audit API; same evidence requirements as the canonical endpoint) ---
router.get('/training-records', authorize('manufacturing:audit'), async (req, res) => {
  try {
    const allowed = new Set(['userId', 'topic', 'limit', 'page']);
    const unsupported = Object.keys(req.query).find((key) => !allowed.has(key));
    if (unsupported) return res.status(400).json({ error: `Unsupported filter: ${unsupported}` });
    const filter = {};
    if (req.query.userId !== undefined) {
      if (!mongoose.isValidObjectId(req.query.userId)) return res.status(400).json({ error: 'Invalid operator ID' });
      filter.userId = new mongoose.Types.ObjectId(req.query.userId);
    }
    if (req.query.topic !== undefined) {
      if (typeof req.query.topic !== 'string' || !req.query.topic.trim() || req.query.topic.length > 160) return res.status(400).json({ error: 'Training topic filter must be 1–160 characters' });
      const escaped = req.query.topic.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.topic = new RegExp(escaped, 'i');
    }
    const hasPagination = req.query.limit !== undefined || req.query.page !== undefined;
    let query = TrainingRecord.find(filter).sort({ trainedOn: -1 });
    if (hasPagination) {
      const limit = req.query.limit === undefined ? 50 : Number(req.query.limit);
      const page = req.query.page === undefined ? 1 : Number(req.query.page);
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(page) || page < 1) return res.status(400).json({ error: 'Pagination must use a positive page and a limit from 1 to 100' });
      query = query.skip((page - 1) * limit).limit(limit);
    }
    res.json(await query.lean());
  } catch (err) { sendInternalError(err, req, res); }
});

router.post('/training-records', authorize('manufacturing:audit'), validate(schemas.trainingRecordSchema), idempotency, async (req, res) => {
  try {
    const { userId, topic, trainedOn, validUntil, certificateRef } = req.body;
    if (!req.user || !req.user.id || !req.user.name) return res.status(401).json({ error: 'Authenticated training recorder identity is required' });
    const start = new Date(trainedOn), end = new Date(validUntil);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > new Date() || end <= start || end <= new Date()) return res.status(400).json({ error: 'Training dates must be valid, not future-dated, and validity must be in the future' });
    const user = await findFirmMemberUser(new mongoose.Types.ObjectId(userId), req.user?.firmId);
    if (!user) return res.status(404).json({ error: 'Operator not found in the current firm' });
    const record = await TrainingRecord.create({
      userId: new mongoose.Types.ObjectId(userId), userName: user.name || '', topic: topic.trim(), trainedOn: start, validUntil: end,
      trainedBy: req.user.name, trainedByUser: req.user.id, certificateRef: certificateRef.trim(),
      status: 'pending_verification'
    });
    res.status(201).json(record);
  } catch (err) { res.status(err.status || 400).json({ error: safeMessage(err, 'Unable to complete the quality audit') }); }
});

module.exports = router;

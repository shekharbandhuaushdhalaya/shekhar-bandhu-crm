const express = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { authorize } = require('../../middleware/authorize');
const Decision = require('../../models/Decision');
const DecisionPolicy = require('../../models/DecisionPolicy');
const DecisionLog = require('../../models/DecisionLog');
const decisionService = require('../../services/decisionService');
const decisionSubjectSync = require('../../services/decisionSubjectSync');
const { respondWithError } = require('../../utils/httpErrors');

const router = express.Router();

const bandSchema = z.object({
  minAmount: z.number().min(0).default(0),
  maxAmount: z.number().min(0).nullable().default(null),
  approverRoles: z.array(z.string().min(1)).min(1),
  mode: z.enum(['any', 'all']).default('any'),
});

const policySchema = z.object({
  name: z.string().min(1).max(120),
  subjectType: z.string().min(1).max(80),
  description: z.string().max(500).optional(),
  isActive: z.boolean().optional(),
  bands: z.array(bandSchema).optional(),
  autoApprove: z.object({
    enabled: z.boolean().default(false),
    maxAmount: z.number().min(0).default(0),
  }).optional(),
  escalation: z.object({
    afterHours: z.number().int().min(1).max(720).default(24),
    role: z.string().max(40).default(''),
  }).optional(),
  fourEyes: z.boolean().optional(),
});

const POLICY_FIELDS = ['name', 'subjectType', 'description', 'isActive', 'bands', 'autoApprove', 'escalation', 'fourEyes'];

function policyPayload(body = {}) {
  return Object.fromEntries(POLICY_FIELDS.filter((key) => body[key] !== undefined).map((key) => [key, body[key]]));
}

const decideSchema = z.object({
  outcome: z.enum(['approve', 'reject', 'return']),
  comment: z.string().max(2000).optional(),
});

// The inbox. One call answers "what needs me", which is the whole point of the engine.
router.get('/', authorize('decision:view'), async (req, res) => {
  try {
    // A repeated param arrives as an array, which a Mongo filter would read as
    // "match any of these"; one status per request is the only supported shape.
    const status = req.query.status === undefined ? 'pending' : req.query.status;
    if (typeof status !== 'string') {
      return res.status(400).json({ error: 'status must be a single value', code: 'INVALID_DECISION_STATUS' });
    }
    const decisions = await decisionService.listForUser({
      user: { id: req.user.id, role: req.user.role },
      status,
      limit: Math.min(Number(req.query.limit) || 100, 200),
    });
    res.json(decisions);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the decision request' });
  }
});

router.get('/policies', authorize('decision:view'), async (req, res) => {
  try {
    const requested = req.query.subjectType;
    if (requested !== undefined && typeof requested !== 'string') {
      return res.status(400).json({ error: 'subjectType must be a single value', code: 'INVALID_POLICY_FILTER' });
    }
    const subjectType = requested === undefined ? '' : String(requested).trim().slice(0, 80);
    const filter = subjectType ? { subjectType } : {};
    res.json(await DecisionPolicy.find(filter).sort({ subjectType: 1, name: 1 }).limit(200).lean());
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the decision request' });
  }
});

router.post('/policies', authorize('decision:manage'), validate(policySchema), async (req, res) => {
  try {
    const policy = await DecisionPolicy.create(policyPayload(req.body));
    res.status(201).json(policy);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the decision request' });
  }
});

router.patch('/policies/:id', authorize('decision:manage'), validate(policySchema.partial()), async (req, res) => {
  try {
    const policy = await DecisionPolicy.findByIdAndUpdate(req.params.id, policyPayload(req.body), { new: true, runValidators: true });
    if (!policy) return res.status(404).json({ error: 'Policy not found', code: 'POLICY_NOT_FOUND' });
    return res.json(policy);
  } catch (err) {
    return respondWithError(res, err, req, { message: 'Unable to complete the decision request' });
  }
});

router.get('/:id', authorize('decision:view'), async (req, res) => {
  try {
    const decision = await Decision.findById(req.params.id).lean();
    if (!decision) return res.status(404).json({ error: 'Decision not found', code: 'DECISION_NOT_FOUND' });
    const history = await DecisionLog.find({ decisionId: decision._id }).sort({ at: 1 }).limit(500).lean();
    return res.json({ ...decision, history });
  } catch (err) {
    return respondWithError(res, err, req, { message: 'Unable to complete the decision request' });
  }
});

router.post('/:id/decide', authorize('decision:approve'), validate(decideSchema), async (req, res) => {
  try {
    const decision = await decisionService.decide({
      decisionId: req.params.id,
      actor: { id: req.user.id, role: req.user.role },
      outcome: req.body.outcome,
      comment: req.body.comment || '',
    });
    // The decision is the authority; the record it is about has to hear the outcome.
    const subject = await decisionSubjectSync.applyOutcome({
      decision,
      actor: { id: req.user.id, name: req.user.name || req.user.email || '' },
      outcome: req.body.outcome,
      reason: req.body.comment || '',
    });
    res.json(subject ? { ...decision.toObject(), subject } : decision);
  } catch (err) {
    if (err.status && err.code) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    return respondWithError(res, err, req, { message: 'Unable to complete the decision request' });
  }
});

module.exports = router;

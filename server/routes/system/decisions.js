const express = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { authorize } = require('../../middleware/authorize');
const Decision = require('../../models/Decision');
const DecisionPolicy = require('../../models/DecisionPolicy');
const DecisionLog = require('../../models/DecisionLog');
const decisionService = require('../../services/decisionService');
const { executeDisposal } = require('../../services/stockDisposal');
const decisionSubjectSync = require('../../services/decisionSubjectSync');
const policyValidation = require('../../services/decisionPolicyValidation');
const User = require('../../models/User');
const { respondWithError } = require('../../utils/httpErrors');
const { readListWindow, sendList } = require('../../utils/listWindow');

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
  delegations: z.array(z.object({
    fromUserId: z.string().min(1),
    toUserId: z.string().min(1),
    from: z.string().min(1),
    to: z.string().min(1),
  })).optional(),
});

const POLICY_FIELDS = ['name', 'subjectType', 'description', 'isActive', 'bands', 'autoApprove', 'escalation', 'fourEyes', 'delegations'];

function policyPayload(body = {}) {
  return Object.fromEntries(POLICY_FIELDS.filter((key) => body[key] !== undefined).map((key) => [key, body[key]]));
}

const cancelSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

const disposeSchema = z.object({
  qtyBoxes: z.number().positive().optional(),
  reason: z.string().max(500).optional(),
  witnessName: z.string().max(120).optional(),
});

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
    const type = req.query.type;
    if (type !== undefined && (typeof type !== 'string' || !/^[a-z_]{3,40}$/.test(type))) {
      return res.status(400).json({ error: 'type must be a single decision type', code: 'INVALID_DECISION_TYPE' });
    }
    const window = readListWindow(req, res, { defaultLimit: 100, maxLimit: 200 });
    if (!window) return;
    const user = { id: req.user.id, role: req.user.role };
    const [decisions, total] = await Promise.all([
      decisionService.listForUser({ user, status, type, limit: window.limit, skip: window.skip }),
      decisionService.countForUser({ user, status, type }),
    ]);
    sendList(res, { items: decisions, total, window });
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the decision request' });
  }
});

// What the machine approved and nobody saw. Kept next to the policies because a ceiling is
// only safe if somebody can read back what crossed it.
router.get('/auto-approved/summary', authorize('decision:view'), async (req, res) => {
  try {
    const days = req.query.days === undefined ? 30 : Number(req.query.days);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      return res.status(400).json({ error: 'days must be a whole number between 1 and 365', code: 'INVALID_DAY_WINDOW' });
    }
    res.json(await decisionService.autoApprovedSummary({ days }));
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to summarise auto-approved decisions' });
  }
});

// The second half of an approval. A disposal decision says the stock may go; this is the
// request that takes it off the lot, and it only accepts the lot the approval named.
router.post('/:id/dispose', authorize('inventory:edit'), validate(disposeSchema), async (req, res) => {
  try {
    const result = await executeDisposal({
      decisionId: req.params.id,
      qtyBoxes: req.body.qtyBoxes,
      reason: req.body.reason || '',
      witnessName: req.body.witnessName || '',
      actor: { id: req.user.id, role: req.user.role, name: req.user.name || req.user.username || '' },
    });
    res.json({
      decision: result.decision,
      entry: result.entry,
      movement: result.movement,
    });
  } catch (err) {
    if (err.code) return res.status(err.status || 400).json({ error: err.message, code: err.code });
    return respondWithError(res, err, req, { message: 'Unable to carry out the disposal' });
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

/**
 * What the policy would do with an amount, before anyone relies on it. The console shows this
 * beside the bands so an owner can see the consequence of an edit rather than infer it.
 */
router.get('/policies/effective', authorize('decision:view'), async (req, res) => {
  try {
    const subjectType = typeof req.query.subjectType === 'string' ? req.query.subjectType.trim() : '';
    if (!subjectType) {
      return res.status(400).json({ error: 'subjectType is required', code: 'INVALID_POLICY_FILTER' });
    }
    const amount = Number(req.query.amount) || 0;
    const policy = await DecisionPolicy.findOne({ subjectType, isActive: true }).sort({ updatedAt: -1 }).lean();
    if (!policy) {
      return res.json({
        subjectType, amount, policy: null, band: null, autoApprove: false,
        note: 'No active policy: the route permission applies and four eyes still holds',
      });
    }
    const band = decisionService.pickBand(policy, amount);
    const roles = band.approverRoles || [];
    const holders = await User.aggregate([
      { $match: { role: { $in: roles } } },
      { $group: { _id: '$role', count: { $sum: 1 } } },
    ]);
    const countOf = new Map(holders.map((row) => [row._id, row.count]));
    res.json({
      subjectType,
      amount,
      policy: { id: policy._id, name: policy.name },
      band,
      autoApprove: decisionService.shouldAutoApprove(policy, amount),
      escalation: policy.escalation,
      approvers: roles.map((role) => ({ role, users: countOf.get(role) || 0 })),
      warnings: roles.filter((role) => !countOf.get(role)).map((role) => `No user holds the role ${role}, so this band cannot be satisfied`),
    });
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the decision request' });
  }
});

router.post('/policies', authorize('decision:manage'), validate(policySchema), async (req, res) => {
  try {
    const payload = policyPayload(req.body);
    payload.bands = policyValidation.normaliseBands(payload.bands);
    await policyValidation.assertRolesExist(payload.bands);
    await policyValidation.assertSingleActive({ subjectType: payload.subjectType, isActive: payload.isActive !== false });
    policyValidation.assertDelegations(payload.delegations);
    const policy = await DecisionPolicy.create(payload);
    res.status(201).json(policy);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the decision request' });
  }
});

router.patch('/policies/:id', authorize('decision:manage'), validate(policySchema.partial()), async (req, res) => {
  try {
    const payload = policyPayload(req.body);
    const existing = await DecisionPolicy.findById(req.params.id).lean();
    if (!existing) return res.status(404).json({ error: 'Policy not found', code: 'POLICY_NOT_FOUND' });
    if (payload.bands !== undefined) {
      payload.bands = policyValidation.normaliseBands(payload.bands);
      await policyValidation.assertRolesExist(payload.bands);
    }
    await policyValidation.assertSingleActive({
      subjectType: payload.subjectType || existing.subjectType,
      isActive: payload.isActive === undefined ? existing.isActive : payload.isActive,
      excludeId: existing._id,
    });
    policyValidation.assertDelegations(payload.delegations);
    const policy = await DecisionPolicy.findByIdAndUpdate(req.params.id, payload, { returnDocument: 'after', runValidators: true });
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

// Withdrawing a request is not deciding it. A pending request that no longer needs an answer
// is cancelled with a reason, and the log keeps the reason; a decided one keeps its signature.
router.post('/:id/cancel', authorize('decision:manage'), validate(cancelSchema), async (req, res) => {
  try {
    const decision = await decisionService.cancel({
      decisionId: req.params.id,
      actor: { id: req.user.id, role: req.user.role },
      reason: req.body.reason,
    });
    res.json(decision);
  } catch (err) {
    if (err.code) return res.status(err.status || 400).json({ error: err.message, code: err.code });
    return respondWithError(res, err, req, { message: 'Unable to withdraw the request' });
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

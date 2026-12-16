const crypto = require('crypto');
const Decision = require('../models/Decision');
const DecisionPolicy = require('../models/DecisionPolicy');
const DecisionLog = require('../models/DecisionLog');

const DEFAULT_BAND = { minAmount: 0, maxAmount: null, approverRoles: ['admin'], mode: 'any' };

function pickBand(policy, amount = 0) {
  const bands = [...((policy && policy.bands) || [])].sort((a, b) => a.minAmount - b.minAmount);
  if (!bands.length) return DEFAULT_BAND;
  const value = Number(amount) || 0;
  return (
    bands.find((band) => value >= (band.minAmount || 0) && (band.maxAmount === null || band.maxAmount === undefined || value < band.maxAmount))
    || bands[bands.length - 1]
  );
}

function shouldAutoApprove(policy, amount = 0) {
  const auto = policy && policy.autoApprove;
  if (!auto || !auto.enabled) return false;
  return (Number(amount) || 0) <= Number(auto.maxAmount || 0);
}

function buildSteps(band) {
  return (band.approverRoles || []).map((role, index) => ({ order: index + 1, role, status: 'pending' }));
}

function signatureHash(decision, meaning) {
  return crypto
    .createHash('sha256')
    .update(`${decision._id}|${decision.subjectModel}|${decision.subjectId}|${decision.amount}|${meaning}`)
    .digest('hex')
    .slice(0, 32);
}

async function log(decision, action, actor = {}, note = '', snapshot = {}) {
  return DecisionLog.create({
    decisionId: decision._id,
    action,
    actorId: actor.id || actor._id || null,
    actorRole: actor.role || '',
    note,
    snapshot,
    at: new Date(),
  });
}

/**
 * Creates the request. If the policy allows it and the value is under the ceiling, the
 * decision is made here and the owner is told afterwards rather than asked.
 */
async function createRequest({
  type,
  subjectModel,
  subjectId,
  subjectLabel = '',
  amount = 0,
  currency = 'INR',
  evidence = {},
  requestedBy = null,
  policy = null,
}) {
  const band = pickBand(policy, amount);
  const autoApprove = shouldAutoApprove(policy, amount);
  const now = new Date();
  const hours = (policy && policy.escalation && policy.escalation.afterHours) || 24;

  const decision = await Decision.create({
    type,
    subjectModel,
    subjectId,
    subjectLabel,
    amount,
    currency,
    policyId: policy ? policy._id : null,
    status: autoApprove ? 'auto_approved' : 'pending',
    steps: autoApprove ? [] : buildSteps(band),
    currentStep: 0,
    evidence,
    requestedBy,
    dueAt: autoApprove ? null : new Date(now.getTime() + hours * 3600 * 1000),
    decidedAt: autoApprove ? now : null,
    signature: autoApprove
      ? { userId: null, meaning: 'auto-approved by policy', at: now, hash: signatureHash({ _id: 'auto', subjectModel, subjectId, amount }, 'auto') }
      : {},
  });

  await log(decision, autoApprove ? 'auto_approved' : 'created', requestedBy ? { id: requestedBy, role: 'requester' } : {}, '', { band: band.approverRoles, amount });
  return decision;
}

function canAct(decision, policy, actor) {
  if (!actor || !actor.id) return 'an actor is required';
  const step = decision.steps[decision.currentStep];
  if (!step) return 'no step is waiting';
  if (policy && policy.fourEyes !== false && decision.requestedBy && String(decision.requestedBy) === String(actor.id)) {
    return 'the person who raised this cannot approve it';
  }
  if (actor.role === 'admin') return null;
  if (step.userId && String(step.userId) === String(actor.id)) return null;
  if (step.role && step.role === actor.role) return null;
  return `waiting on ${step.role}`;
}

async function decide({ decisionId, actor, outcome, comment = '' }) {
  if (!['approve', 'reject', 'return'].includes(outcome)) throw new Error('outcome must be approve, reject or return');
  const decision = await Decision.findById(decisionId);
  if (!decision) throw notFound('decision not found');
  if (decision.status !== 'pending') throw conflict(`decision is already ${decision.status}`);

  const policy = decision.policyId ? await DecisionPolicy.findById(decision.policyId) : null;
  const blocked = canAct(decision, policy, actor);
  if (blocked) throw forbidden(blocked);

  const step = decision.steps[decision.currentStep];
  const now = new Date();
  step.comment = comment;
  step.decidedAt = now;

  if (outcome === 'reject' || outcome === 'return') {
    step.status = outcome === 'reject' ? 'rejected' : 'skipped';
    decision.status = outcome === 'reject' ? 'rejected' : 'returned';
    decision.decidedAt = now;
    decision.signature = { userId: actor.id, meaning: `${outcome} as ${step.role}`, at: now, hash: signatureHash(decision, outcome) };
    await decision.save();
    await log(decision, outcome === 'reject' ? 'step_rejected' : 'returned', actor, comment, { step: step.order });
    return decision;
  }

  step.status = 'approved';
  const band = pickBand(policy, decision.amount);
  const mode = band.mode || 'any';
  const remaining = decision.steps.slice(decision.currentStep + 1);

  if (mode === 'all' && remaining.length) {
    decision.currentStep += 1;
    const hours = (policy && policy.escalation && policy.escalation.afterHours) || 24;
    decision.dueAt = new Date(now.getTime() + hours * 3600 * 1000);
  } else {
    decision.steps.forEach((entry) => {
      if (entry.status === 'pending') entry.status = 'skipped';
    });
    decision.status = 'approved';
    decision.decidedAt = now;
    decision.signature = { userId: actor.id, meaning: `approved as ${step.role}`, at: now, hash: signatureHash(decision, 'approve') };
  }

  await decision.save();
  await log(decision, 'step_approved', actor, comment, { step: step.order, status: decision.status });
  return decision;
}

/**
 * Moves a stalled decision to the escalation role. Called by a scheduler; safe to run as
 * often as you like because a decision that escalated inside the window is skipped.
 */
async function escalateOverdue({ now = new Date() } = {}) {
  const due = await Decision.find({ status: 'pending', dueAt: { $lte: now } }).limit(500);
  const escalated = [];
  for (const decision of due) {
    const policy = decision.policyId ? await DecisionPolicy.findById(decision.policyId) : null;
    const role = policy && policy.escalation && policy.escalation.role;
    if (!role) continue;
    const windowMs = ((policy.escalation.afterHours || 24) * 3600 * 1000);
    if (decision.escalatedAt && now - decision.escalatedAt < windowMs) continue;
    decision.steps.push({ order: decision.steps.length + 1, role, status: 'pending' });
    decision.escalatedAt = now;
    decision.escalationCount += 1;
    decision.dueAt = new Date(now.getTime() + windowMs);
    await decision.save();
    await log(decision, 'escalated', { role: 'system' }, `escalated to ${role}`, { count: decision.escalationCount });
    escalated.push(decision._id);
  }
  return escalated;
}

async function listForUser({ user, status = 'pending', limit = 100 }) {
  const query = { status: status == null ? 'pending' : String(status) };
  if (!user || user.role !== 'admin') {
    query.$or = [
      { 'steps.role': user ? user.role : 'none' },
      { 'steps.userId': user ? user.id : null },
    ];
  }
  return Decision.find(query).sort({ dueAt: 1, createdAt: 1 }).limit(limit).lean();
}

function notFound(message) {
  const error = new Error(message);
  error.status = 404;
  error.code = 'DECISION_NOT_FOUND';
  return error;
}

function conflict(message) {
  const error = new Error(message);
  error.status = 409;
  error.code = 'DECISION_NOT_PENDING';
  return error;
}

function forbidden(message) {
  const error = new Error(message);
  error.status = 403;
  error.code = 'DECISION_NOT_YOURS';
  return error;
}

module.exports = {
  pickBand,
  shouldAutoApprove,
  buildSteps,
  canAct,
  createRequest,
  decide,
  escalateOverdue,
  listForUser,
  DEFAULT_BAND,
};

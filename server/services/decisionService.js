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

async function log(decision, action, actor = {}, note = '', snapshot = {}, session = null) {
  const entry = {
    decisionId: decision._id,
    action,
    actorId: actor.id || actor._id || null,
    actorRole: actor.role || '',
    note,
    snapshot,
    at: new Date(),
  };
  return session ? DecisionLog.create([entry], { session }) : DecisionLog.create(entry);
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
  session = null,
}) {
  const band = pickBand(policy, amount);
  const autoApprove = shouldAutoApprove(policy, amount);
  const now = new Date();
  const hours = (policy && policy.escalation && policy.escalation.afterHours) || 24;

  const body = {
    type,
    subjectModel,
    subjectId,
    subjectLabel,
    amount,
    currency,
    policyId: policy ? policy._id : null,
    status: autoApprove ? 'auto_approved' : 'pending',
    // Without a configured policy there is no band to name a role, so the step names none:
    // whoever the route admits may act, and four eyes still applies.
    steps: autoApprove ? [] : (policy ? buildSteps(band) : [{ order: 1, role: null, status: 'pending' }]),
    currentStep: 0,
    evidence,
    requestedBy,
    dueAt: autoApprove ? null : new Date(now.getTime() + hours * 3600 * 1000),
    decidedAt: autoApprove ? now : null,
    // The hash is filled in after the insert: hashing a placeholder id would give every
    // identical request the same hash, and a signature that cannot tell two decisions apart
    // proves nothing about either.
    signature: autoApprove ? { userId: null, meaning: 'auto-approved by policy', at: now, hash: '' } : {},
  };
  // A caller inside a transaction passes its session so the request and the record it is
  // about commit or roll back together.
  const created = await (session ? Decision.create([body], { session }) : Decision.create(body));
  const decision = Array.isArray(created) ? created[0] : created;

  if (autoApprove) {
    decision.signature.hash = signatureHash(decision, 'auto-approved by policy');
    await decision.save(session ? { session } : undefined);
  }

  // An auto-approved decision is one no person saw. The log says so in as many words, names
  // the policy and the ceiling that allowed it, and keeps the band that would have applied —
  // otherwise "approved" and "approved by a machine" read the same in an audit.
  const snapshot = autoApprove
    ? {
      band: band.approverRoles,
      amount,
      auto: true,
      policyId: policy ? String(policy._id) : null,
      policyName: policy ? policy.name : '',
      ceiling: policy && policy.autoApprove ? Number(policy.autoApprove.maxAmount || 0) : null,
      approversSkipped: band.approverRoles,
    }
    : { band: band.approverRoles, amount };
  const note = autoApprove
    ? `Approved by policy "${policy ? policy.name : 'unnamed'}" under its ${Number((policy && policy.autoApprove && policy.autoApprove.maxAmount) || 0)} ceiling. No approver saw this request.`
    : '';

  await log(decision, autoApprove ? 'auto_approved' : 'created', requestedBy ? { id: requestedBy, role: 'requester' } : {}, note, snapshot, session);
  return decision;
}

async function rolesDelegatedTo(policy, actorId) {
  if (!policy || !actorId) return [];
  const now = new Date();
  const active = (policy.delegations || []).filter((entry) => String(entry.toUserId) === String(actorId)
    && new Date(entry.from) <= now && now <= new Date(entry.to));
  if (!active.length) return [];
  const User = require('../models/User');
  const holders = await User.find({ _id: { $in: active.map((entry) => entry.fromUserId) } }).select('role').limit(50).lean();
  const roleOf = new Map(holders.map((user) => [String(user._id), user.role]));
  return active
    .map((entry) => ({ role: roleOf.get(String(entry.fromUserId)) || '', fromUserId: entry.fromUserId }))
    .filter((entry) => entry.role);
}

function canAct(decision, policy, actor, { delegatedRoles = [] } = {}) {
  if (!actor || !actor.id) return 'an actor is required';
  const step = decision.steps[decision.currentStep];
  if (!step) return 'no step is waiting';
  // Fail closed: a policy that could not be resolved must not be read as "four eyes off".
  const fourEyes = !policy || policy.fourEyes !== false;
  if (fourEyes && decision.requestedBy && String(decision.requestedBy) === String(actor.id)) {
    return 'the person who raised this cannot approve it';
  }
  // No policy for this subject means the firm has not said who may approve it, so the
  // caller's route permission stays the gate — but four eyes above still applies. Reading
  // the default band's `admin` here instead would quietly take approvals away from the
  // purchase head the moment a flow moved onto the engine.
  if (!policy) return null;
  if (!step.role && !step.userId) return null;
  if (actor.role === 'admin') return null;
  if (step.userId && String(step.userId) === String(actor.id)) return null;
  if (step.role && step.role === actor.role) return null;
  if (step.role && delegatedRoles.includes(step.role)) return null;
  return `waiting on ${step.role}`;
}

/**
 * Records one actor's decision. The write is a single conditional update guarded on the
 * state the decision was read at, so two people pressing Approve at the same moment
 * produce one signature and one conflict rather than two signatures on the same step.
 */
async function decide({ decisionId, actor, outcome, comment = '' }) {
  if (!['approve', 'reject', 'return'].includes(outcome)) throw new Error('outcome must be approve, reject or return');
  const decision = await Decision.findById(decisionId);
  if (!decision) throw notFound('decision not found');
  if (decision.status !== 'pending') throw conflict(`decision is already ${decision.status}`);

  const policy = decision.policyId ? await DecisionPolicy.findById(decision.policyId) : null;
  let blocked = canAct(decision, policy, actor);
  let actingFor = null;
  if (blocked) {
    // A delegation is the firm saying "while I am away, they may sign as me". It widens who
    // may act; it never lets the person who raised the request sign it.
    const delegated = await rolesDelegatedTo(policy, actor.id);
    if (delegated.length) {
      blocked = canAct(decision, policy, actor, { delegatedRoles: delegated.map((entry) => entry.role) });
      if (!blocked) actingFor = delegated[0].fromUserId;
    }
  }
  if (blocked) throw forbidden(blocked);

  const index = decision.currentStep;
  const step = decision.steps[index];
  if (!step || step.status !== 'pending') throw conflict('no step is waiting on a decision');

  const now = new Date();
  const guard = {
    _id: decision._id,
    status: 'pending',
    currentStep: index,
    [`steps.${index}.status`]: 'pending',
  };
  const set = {
    [`steps.${index}.comment`]: comment,
    [`steps.${index}.decidedAt`]: now,
  };

  if (outcome === 'reject' || outcome === 'return') {
    set[`steps.${index}.status`] = outcome === 'reject' ? 'rejected' : 'skipped';
    set.status = outcome === 'reject' ? 'rejected' : 'returned';
    set.decidedAt = now;
    set.signature = { userId: actor.id, meaning: `${outcome} as ${step.role}`, at: now, hash: signatureHash(decision, outcome) };
  } else {
    const band = pickBand(policy, decision.amount);
    const mode = band.mode || 'any';
    const remaining = decision.steps.slice(index + 1);

    if (mode === 'all' && remaining.length) {
      set[`steps.${index}.status`] = 'approved';
      set.currentStep = index + 1;
      const hours = (policy && policy.escalation && policy.escalation.afterHours) || 24;
      set.dueAt = new Date(now.getTime() + hours * 3600 * 1000);
    } else {
      decision.steps.forEach((entry, at) => {
        if (at !== index && entry.status === 'pending') set[`steps.${at}.status`] = 'skipped';
      });
      set[`steps.${index}.status`] = 'approved';
      set.status = 'approved';
      set.decidedAt = now;
      set.signature = { userId: actor.id, meaning: `approved as ${step.role}`, at: now, hash: signatureHash(decision, 'approve') };
    }
  }

  const updated = await Decision.findOneAndUpdate(guard, { $set: set }, { returnDocument: 'after', runValidators: true });
  if (!updated) throw conflict('someone else decided this while you were reading it; reload and check the outcome');

  const action = outcome === 'reject' ? 'step_rejected' : outcome === 'return' ? 'returned' : 'step_approved';
  await log(updated, action, actor, comment, {
    step: step.order,
    status: updated.status,
    ...(actingFor ? { onBehalfOf: actingFor } : {}),
  });
  return updated;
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
    if (decision.escalationCount >= (policy.escalation.maxEscalations || 3)) continue;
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

/**
 * The other end of escalation. A request nobody answers, escalated as far as its policy allows,
 * is expired rather than left pending forever: an inbox that only grows is a list nobody reads.
 */
async function expireExhausted({ now = new Date() } = {}) {
  const due = await Decision.find({ status: 'pending', dueAt: { $lte: now } }).limit(500);
  const expired = [];
  for (const decision of due) {
    const policy = decision.policyId ? await DecisionPolicy.findById(decision.policyId) : null;
    const ceiling = (policy && policy.escalation && policy.escalation.maxEscalations) || 3;
    if (!policy || !policy.escalation || !policy.escalation.role) continue;
    if (decision.escalationCount < ceiling) continue;
    const updated = await Decision.findOneAndUpdate(
      { _id: decision._id, status: 'pending', escalationCount: decision.escalationCount },
      { $set: { status: 'expired', decidedAt: now } },
      { returnDocument: 'after' },
    );
    if (!updated) continue;
    await log(updated, 'expired', { role: 'system' }, `nobody answered after ${updated.escalationCount} escalation(s)`, {
      escalations: updated.escalationCount,
    });
    expired.push(updated._id);
  }
  return expired;
}

/**
 * Withdraws a request that no longer needs an answer — the requisition was filled elsewhere,
 * the lot was written off by hand, the buyer changed their mind. Only a pending request can be
 * withdrawn: withdrawing is not deciding, and a decision already made keeps its signature.
 */
async function cancel({ decisionId, actor = {}, reason = '' }) {
  const decision = await Decision.findById(decisionId);
  if (!decision) throw notFound('decision not found');
  if (decision.status !== 'pending') throw conflict(`decision is already ${decision.status}`);
  const updated = await Decision.findOneAndUpdate(
    { _id: decision._id, status: 'pending' },
    { $set: { status: 'cancelled', decidedAt: new Date(), comment: String(reason || '').slice(0, 2000) } },
    { returnDocument: 'after' },
  );
  if (!updated) throw conflict('someone decided this while you were reading it');
  await log(updated, 'cancelled', actor, reason || 'withdrawn', { status: 'cancelled' });
  return updated;
}

// The inbox filter, shared by the page read and its count so the total can never describe
// a different set of rows than the page does.
function inboxFilter({ user, status = 'pending', type = null }) {
  const resolvedStatus = status == null ? 'pending' : String(status);
  const query = { status: resolvedStatus };
  if (type) query.type = String(type);
  // The step filter is an inbox rule: it answers "which of these is mine to act on". A
  // settled decision, including one a policy auto-approved, has no step to wait on, and
  // filtering it by role would hide the firm's own approval record from everyone but an
  // admin. `decision:view` on the route is the gate for history.
  if (resolvedStatus === 'pending' && (!user || user.role !== 'admin')) {
    query.$or = [
      { 'steps.role': user ? user.role : 'none' },
      { 'steps.userId': user ? user.id : null },
    ];
  }
  return query;
}

async function listForUser({ user, status = 'pending', type = null, limit = 100, skip = 0 }) {
  return Decision.find(inboxFilter({ user, status, type }))
    .sort({ dueAt: 1, createdAt: 1 })
    .skip(skip)
    .limit(limit)
    .lean();
}

async function countForUser({ user, status = 'pending', type = null }) {
  return Decision.countDocuments(inboxFilter({ user, status, type }));
}

/**
 * What the machine approved and nobody saw, over a window. This is the counterweight to
 * auto-approve: a ceiling is only safe if somebody can read back what crossed it.
 */
async function autoApprovedSummary({ days = 30, now = new Date(), limit = 20 } = {}) {
  const since = new Date(now.getTime() - Math.max(1, Math.min(Number(days) || 30, 365)) * 24 * 3600 * 1000);
  const [totals, byType, byPolicy, recent] = await Promise.all([
    Decision.aggregate([
      { $match: { status: 'auto_approved', createdAt: { $gte: since } } },
      { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$amount' } } },
    ]),
    Decision.aggregate([
      { $match: { status: 'auto_approved', createdAt: { $gte: since } } },
      { $group: { _id: '$type', count: { $sum: 1 }, amount: { $sum: '$amount' } } },
      { $sort: { count: -1 } },
      { $limit: 20 },
    ]),
    Decision.aggregate([
      { $match: { status: 'auto_approved', createdAt: { $gte: since } } },
      { $group: { _id: '$policyId', count: { $sum: 1 }, amount: { $sum: '$amount' } } },
      { $sort: { count: -1 } },
      { $limit: 20 },
    ]),
    Decision.find({ status: 'auto_approved', createdAt: { $gte: since } })
      .select('type subjectLabel amount currency policyId decidedAt createdAt signature')
      .sort({ decidedAt: -1 })
      .limit(Math.min(Number(limit) || 20, 100))
      .lean(),
  ]);

  return {
    since,
    count: totals[0] ? totals[0].count : 0,
    amount: totals[0] ? Number(totals[0].amount.toFixed(2)) : 0,
    byType: byType.map((row) => ({ type: row._id, count: row.count, amount: Number(row.amount.toFixed(2)) })),
    byPolicy: byPolicy.map((row) => ({ policyId: row._id, count: row.count, amount: Number(row.amount.toFixed(2)) })),
    recent,
  };
}

/** The request behind an inbox row, for screens that hold a reference to it. */
async function getById(decisionId) {
  return Decision.findById(decisionId);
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
  getById,
  escalateOverdue,
  expireExhausted,
  cancel,
  listForUser,
  countForUser,
  autoApprovedSummary,
  DEFAULT_BAND,
};

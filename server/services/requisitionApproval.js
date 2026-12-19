const PurchaseRequisition = require('../models/PurchaseRequisition');
const DecisionPolicy = require('../models/DecisionPolicy');
const decisionService = require('./decisionService');

const SUBJECT_TYPE = 'purchase_requisition';

/** What the owner is being asked to authorise: the requisition's own estimate. */
function estimatedTotal(requisition) {
  const items = Array.isArray(requisition?.items) ? requisition.items : [];
  return Number(items
    .reduce((sum, item) => sum + Number(item.qtyRequested || 0) * Number(item.estimatedUnitPrice || 0), 0)
    .toFixed(2));
}

async function activePolicy() {
  return DecisionPolicy.findOne({ subjectType: SUBJECT_TYPE, isActive: true }).sort({ updatedAt: -1 });
}

/**
 * Raises the decision a submitted requisition waits on. Returns the existing decision when
 * one was already raised, so a double submit cannot produce two inbox rows.
 */
async function openDecision({ requisition, user }) {
  if (requisition.decisionId) return requisition.decisionId;
  const decision = await decisionService.createRequest({
    type: SUBJECT_TYPE,
    subjectModel: 'PurchaseRequisition',
    subjectId: requisition._id,
    subjectLabel: `${requisition.requisitionNo} · ${requisition.department}`,
    amount: estimatedTotal(requisition),
    currency: 'INR',
    evidence: {
      requisitionNo: requisition.requisitionNo,
      department: requisition.department,
      justification: requisition.justification,
      itemCount: Array.isArray(requisition.items) ? requisition.items.length : 0,
    },
    requestedBy: user.id,
    policy: await activePolicy(),
  });
  await PurchaseRequisition.updateOne(
    { _id: requisition._id, decisionId: null },
    { $set: { decisionId: decision._id } },
  );
  return decision._id;
}

/**
 * Copies the engine's outcome onto the requisition. Guarded on `pending_approval`, so a
 * requisition that was converted or cancelled in the meantime is left alone rather than
 * being dragged back into an approved state.
 */
async function mirrorOutcome({ decision, actor, outcome, reason = '' }) {
  const now = new Date();
  const set = outcome === 'reject'
    ? { status: 'rejected', rejectedByUserId: actor.id, rejectedByName: actor.name || '', rejectedAt: now, rejectionReason: String(reason).slice(0, 1000) }
    : { status: 'approved', approvedByUserId: actor.id, approvedByName: actor.name || '', approvedAt: now };
  return PurchaseRequisition.findOneAndUpdate(
    { _id: decision.subjectId, status: 'pending_approval' },
    { $set: set },
    { returnDocument: 'after', runValidators: true },
  );
}

/** The decision a requisition is waiting on, if it was submitted through the engine. */
async function decisionFor(requisition) {
  return requisition?.decisionId ? decisionService.getById(requisition.decisionId) : null;
}

module.exports = { SUBJECT_TYPE, estimatedTotal, activePolicy, openDecision, mirrorOutcome, decisionFor };

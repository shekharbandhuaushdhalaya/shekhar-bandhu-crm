const PurchaseOrder = require('../models/PurchaseOrder');
const DecisionPolicy = require('../models/DecisionPolicy');
const decisionService = require('./decisionService');

const SUBJECT_TYPE = 'purchase_order';

async function activePolicy() {
  return DecisionPolicy.findOne({ subjectType: SUBJECT_TYPE, isActive: true }).sort({ updatedAt: -1 });
}

/**
 * Raises the request a draft purchase order waits on. There is no submit step: a draft PO is
 * already what the approval queue shows, so creation is the moment the firm commits spend.
 */
async function openDecision({ purchaseOrder, user, session = null }) {
  if (purchaseOrder.decisionId) return purchaseOrder.decisionId;
  const decision = await decisionService.createRequest({
    type: SUBJECT_TYPE,
    subjectModel: 'PurchaseOrder',
    subjectId: purchaseOrder._id,
    subjectLabel: `${purchaseOrder.poNo} · ${purchaseOrder.vendorName}`,
    amount: Number(purchaseOrder.totalAmount || 0),
    evidence: {
      poNo: purchaseOrder.poNo,
      vendorName: purchaseOrder.vendorName,
      sourceRequisitionId: purchaseOrder.sourceRequisitionId || null,
      procurementExceptionReason: purchaseOrder.procurementExceptionReason || '',
      lineCount: Array.isArray(purchaseOrder.items) ? purchaseOrder.items.length : 0,
    },
    requestedBy: user.id,
    policy: await activePolicy(),
    session,
  });
  await PurchaseOrder.updateOne(
    { _id: purchaseOrder._id, decisionId: null },
    { $set: { decisionId: decision._id } },
    session ? { session } : {},
  );
  purchaseOrder.decisionId = decision._id;
  return decision._id;
}

/**
 * A rejected purchase order becomes cancelled: the workflow has no rejection state, and a
 * cancelled order is what a rejected one means. The reason lives on the decision, which is
 * the record of why.
 */
async function mirrorOutcome({ decision, actor, outcome }) {
  const approved = outcome !== 'reject';
  return PurchaseOrder.findOneAndUpdate(
    { _id: decision.subjectId, status: 'draft' },
    { $set: approved
      ? { status: 'approved', approvedByUserId: actor.id, approvedBy: actor.name || '', approvedAt: new Date() }
      : { status: 'cancelled' } },
    { returnDocument: 'after', runValidators: true },
  );
}

module.exports = { SUBJECT_TYPE, activePolicy, openDecision, mirrorOutcome };

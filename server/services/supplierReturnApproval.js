const SupplierReturn = require('../models/SupplierReturn');
const DecisionPolicy = require('../models/DecisionPolicy');
const decisionService = require('./decisionService');

const SUBJECT_TYPE = 'supplier_return';

async function activePolicy() {
  return DecisionPolicy.findOne({ subjectType: SUBJECT_TYPE, isActive: true }).sort({ updatedAt: -1 });
}

/**
 * A return carries a quantity but no price — the credit note comes later — so its bands can
 * only be role-based. Zero puts it in the first band, which is the intended reading.
 */
function valueOf() {
  return 0;
}

async function openDecision({ supplierReturn, user, session = null }) {
  const decision = await decisionService.createRequest({
    type: SUBJECT_TYPE,
    subjectModel: 'SupplierReturn',
    subjectId: supplierReturn._id,
    subjectLabel: `${supplierReturn.returnNo} · ${supplierReturn.vendorName}`,
    amount: valueOf(supplierReturn),
    evidence: {
      returnNo: supplierReturn.returnNo,
      grnNo: supplierReturn.grnNo,
      itemName: supplierReturn.itemName,
      qty: supplierReturn.qty,
      reason: supplierReturn.reason,
      resolutionType: supplierReturn.resolutionType,
    },
    requestedBy: user.id,
    policy: await activePolicy(),
    session,
  });
  await SupplierReturn.updateOne(
    { _id: supplierReturn._id, decisionId: null },
    { $set: { decisionId: decision._id } },
    session ? { session } : {},
  );
  return decision._id;
}

async function mirrorOutcome({ decision, actor, outcome, reason = '' }) {
  const text = String(reason || '').trim();
  return SupplierReturn.findOneAndUpdate(
    { _id: decision.subjectId, status: 'pending_approval' },
    { $set: {
      status: outcome === 'reject' ? 'rejected' : 'approved',
      reviewedByUserId: actor.id,
      reviewedByName: actor.name || '',
      reviewedAt: new Date(),
      reviewNotes: text,
      rejectionReason: outcome === 'reject' ? text : '',
    } },
    { returnDocument: 'after', runValidators: true },
  );
}

module.exports = { SUBJECT_TYPE, valueOf, activePolicy, openDecision, mirrorOutcome };

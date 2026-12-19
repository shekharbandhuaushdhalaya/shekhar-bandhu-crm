const requisitionApproval = require('./requisitionApproval');
const supplierReturnApproval = require('./supplierReturnApproval');
const purchaseOrderApproval = require('./purchaseOrderApproval');

/**
 * Which record carries the outcome of which decision.
 *
 * A decision is the authority; the subject is the paperwork. Every subject that adopts the
 * engine registers here, so an approval made in the inbox reaches the record the operator
 * actually works with. Without this the inbox and the domain screen disagree, which is
 * worse than not migrating at all.
 */
const HANDLERS = {
  PurchaseRequisition: requisitionApproval.mirrorOutcome,
  SupplierReturn: supplierReturnApproval.mirrorOutcome,
  PurchaseOrder: purchaseOrderApproval.mirrorOutcome,
};

async function applyOutcome({ decision, actor, outcome, reason = '' }) {
  if (outcome === 'return') return null;
  const handler = HANDLERS[decision.subjectModel];
  if (!handler) return null;
  return handler({ decision, actor, outcome, reason });
}

module.exports = { applyOutcome, subjects: () => Object.keys(HANDLERS) };

const InventoryEntry = require('../models/InventoryEntry');
const Product = require('../models/Product');
const StockLedger = require('../models/StockLedger');
const Decision = require('../models/Decision');
const DecisionLog = require('../models/DecisionLog');
const { withTransaction } = require('../utils/withTransaction');
const { getFirmId } = require('../utils/tenantContext');

const DISPOSAL_TYPE = 'stock_disposal';

function refuse(message, code, status = 409) {
  const error = new Error(message);
  error.code = code;
  error.status = status;
  return error;
}

/**
 * Carries out an approved disposal. Approval said the stock may go; this is the part that
 * takes it off the lot and puts a row in the ledger saying so. Refuses anything the approval
 * does not cover — a different lot, or more than the decision named.
 */
async function executeDisposal({ decisionId, qtyBoxes, reason = '', witnessName = '', actor = {} }) {
  const decision = await Decision.findById(decisionId);
  if (!decision) throw refuse('Decision not found', 'DECISION_NOT_FOUND', 404);
  if (decision.type !== DISPOSAL_TYPE) throw refuse('This decision is not a disposal', 'NOT_A_DISPOSAL', 400);
  if (decision.status !== 'approved') {
    throw refuse('Only an approved disposal can be carried out', 'DISPOSAL_NOT_APPROVED', 409);
  }
  if (decision.execution && decision.execution.at) {
    throw refuse('This disposal has already been carried out', 'DISPOSAL_ALREADY_EXECUTED', 409);
  }
  if (decision.subjectModel !== 'InventoryEntry') {
    throw refuse('This disposal does not name a stock lot', 'DISPOSAL_SUBJECT_UNSUPPORTED', 409);
  }

  const reference = `DISPOSAL:${decision._id}`;
  const result = await withTransaction(async (session) => {
    const lot = await InventoryEntry.findById(decision.subjectId).session(session);
    if (!lot) throw refuse('The lot this disposal is about no longer exists', 'DISPOSAL_LOT_MISSING', 409);

    const available = Number(lot.qtyBoxes || 0);
    if (!(available > 0)) throw refuse('The lot holds no stock to dispose', 'DISPOSAL_LOT_EMPTY', 409);

    const qty = qtyBoxes === undefined || qtyBoxes === null ? available : Number(qtyBoxes);
    if (!Number.isFinite(qty) || qty <= 0) throw refuse('qtyBoxes must be a positive number', 'INVALID_QUANTITY', 400);
    if (qty > available) throw refuse(`The lot holds ${available} boxes`, 'DISPOSAL_EXCEEDS_LOT', 409);

    lot.qtyBoxes = available - qty;
    await lot.save({ session });

    // Mirrors the manual adjustment path, which has always moved the legacy aggregate in
    // boxes. Changing that unit is a migration of its own, not something to sneak in here.
    await Product.updateOne({ _id: lot.productId, stockLevel: { $gte: qty } }, { $inc: { stockLevel: -qty } }, { session });

    const movement = await StockLedger.create([{
      productId: lot.productId,
      warehouseId: lot.warehouseId,
      warehouseName: lot.warehouseName,
      type: 'OUT',
      qtyBoxes: -qty,
      balanceBoxes: lot.qtyBoxes,
      reference,
      note: reason || 'Disposal',
      createdBy: actor.name || '',
      packing: lot.packing,
      vendorId: lot.vendorId || '',
      vendorName: lot.vendorName || '',
      batchNo: lot.batchNo || '',
      movementKey: `${getFirmId() || 'firm'}:disposal:${decision._id}`,
    }], { session });

    return { lot, movement: movement[0], qty };
  });

  decision.set({
    execution: {
      at: new Date(),
      byUserId: actor.id || null,
      byName: actor.name || '',
      qtyBoxes: result.qty,
      movementReference: reference,
      reason,
      witnessName,
    },
  });
  await decision.save();
  await DecisionLog.create({
    decisionId: decision._id,
    action: 'executed',
    actorId: actor.id || null,
    actorRole: actor.role || '',
    note: `${result.qty} boxes written off${witnessName ? `, witnessed by ${witnessName}` : ''}${reason ? `: ${reason}` : ''}`,
    snapshot: { qtyBoxes: result.qty, reference, lotId: String(decision.subjectId) },
    at: new Date(),
  });

  return { decision, entry: result.lot, movement: result.movement };
}

module.exports = { DISPOSAL_TYPE, executeDisposal };

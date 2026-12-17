const mongoose = require('mongoose');
const MrExpense = require('../models/MrExpense');
const { withTransaction } = require('../utils/withTransaction');
const documentPosting = require('./documentPostingService');

function expenseError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

async function reverseApprovedMrExpense({ expenseId, actorId, reason, reference }) {
  const isObjectId = value => typeof value === 'string' && /^[a-fA-F0-9]{24}$/.test(value);
  if (!isObjectId(expenseId) || !isObjectId(actorId) ||
      typeof reason !== 'string' || reason.trim().length < 10 || reason.length > 1000 ||
      typeof reference !== 'string' || reference.trim().length < 4 || reference.length > 120) {
    throw expenseError('INVALID_EXPENSE_REVERSAL', 'A valid expense, authenticated reviewer, substantive reason and external finance adjustment reference are required');
  }

  const existing = await MrExpense.findById(new mongoose.Types.ObjectId(expenseId));
  if (!existing) throw expenseError('EXPENSE_REVERSAL_NOT_FOUND', 'Expense claim not found');
  if (existing.status !== 'approved') {
    throw expenseError('EXPENSE_REVERSAL_STATE_CONFLICT', 'Only approved expense claims can be reversed');
  }
  if (!existing.createdBy || !existing.approvedBy) {
    throw expenseError('EXPENSE_REVERSAL_MAKER_CHECKER_METADATA_REQUIRED', 'Legacy approved claims without submitter and approver identities require a controlled finance migration before reversal');
  }
  if ((existing.createdBy && String(existing.createdBy) === actorId) ||
      (existing.approvedBy && String(existing.approvedBy) === actorId)) {
    throw expenseError('EXPENSE_REVERSAL_MAKER_CHECKER_REQUIRED', 'The original submitter and original approver cannot reverse the same expense claim');
  }

  const filter = {
    _id: { $eq: existing._id },
    status: 'approved',
    createdBy: { $ne: actorId },
    approvedBy: { $ne: actorId }
  };
  if (existing.updatedAt) filter.updatedAt = existing.updatedAt;
  return withTransaction(async (session) => {
    const reversed = await MrExpense.findOneAndUpdate(
      filter,
      { $set: {
        status: 'reversed',
        reversedBy: actorId,
        reversedAt: new Date(),
        reversalReason: reason.trim(),
        reversalReference: reference.trim()
      } },
      { returnDocument: 'after', runValidators: true, session }
    );
    if (!reversed) {
      throw expenseError('EXPENSE_REVERSAL_CONCURRENT_UPDATE', 'Expense changed during reversal; reload and verify the finance adjustment reference before retrying');
    }
    // The claim leaves the books in the same transaction that marks it reversed.
    await documentPosting.reverseDocument({
      sourceType: 'mr_expense',
      sourceId: reversed._id,
      reason: reason.trim(),
      postedBy: actorId,
      session,
    });
    return reversed;
  });
}

module.exports = { reverseApprovedMrExpense };

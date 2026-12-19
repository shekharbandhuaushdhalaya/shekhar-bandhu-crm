const express = require('express');
const MrExpense = require('../../../models/MrExpense');
const { authorize } = require('../../../middleware/authorize');
const idempotency = require('../../../middleware/idempotency');
const { logAction } = require('../../../utils/auditLogger');
const mrSchemas = require('../../../validation/mrSchemas');
const { requireMrOrganizationScope } = require('../../../middleware/requireMrScope');
const { requireMrParamScope } = require('../../../middleware/requireMrScope');
const { requireMrRecordScope } = require('../../../middleware/requireMrScope');
const { respondWithError } = require('../../../utils/httpErrors');
const { reverseApprovedMrExpense } = require('../../../services/mrExpenseService');
const documentPosting = require('../../../services/documentPostingService');
const { withTransaction } = require('../../../utils/withTransaction');
const { safeMessage } = require('../../../utils/httpErrors');
const schemas = require('../../../validation/schemas');
const { sendInternalError } = require('../../../utils/sendInternalError');
const { validate } = require('../../../middleware/validate');

const router = express.Router();

// ─── Expense Claims ───

router.get('/:mrId/expenses', authorize('mr:view'), requireMrParamScope(), async (req, res) => {
  try {
    const { from, to, status, page, limit } = req.query;
    const filter = { mrId: req.params.mrId };
    if (from || to) {
      filter.date = {};
      if (from) filter.date.$gte = new Date(from);
      if (to) filter.date.$lte = new Date(to);
    }
    if (typeof status === 'string' && status) filter.status = { $eq: status };
    const hasPagination = page !== undefined;
    const pageNum = Math.max(1, Number.parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 25));
        const legacyLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 100));
    // The window sits on the find itself, so no path can read the whole collection.
    let query = MrExpense.find(filter).sort({ date: -1, _id: -1 }).populate('approvedBy', 'name').populate('reversedBy', 'name').limit(hasPagination ? limitNum : legacyLimit);
    if (hasPagination) query = query.skip((pageNum - 1) * limitNum).limit(limitNum);
    const items = await query.lean();
    if (!hasPagination) return res.json(items);
    const total = await MrExpense.countDocuments(filter);
    res.json({ items, total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.post('/:mrId/expenses', authorize('mr:expenses'), requireMrParamScope(), validate(schemas.mrExpenseSchema), idempotency, async (req, res) => {
  try {
    const actorId = req.user?.id || req.user?._id;
    if (!actorId) return res.status(403).json({ error: 'Authenticated expense submitter identity is required' });
    const data = {
      ...req.body,
      mrId: req.params.mrId,
      createdBy: actorId,
      createdByName: req.user?.name || req.user?.email || ''
    };
    if (!data.date) data.date = new Date();
    const expense = await MrExpense.create(data);
    if (req.io) {
      req.io.emit('medrep_updated', { type: 'expense_created', mrId: req.params.mrId });
    }
    res.status(201).json(expense);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
  }
});

router.put('/expenses/:expenseId/approve', authorize('mr:approveExpenses'), requireMrOrganizationScope(), idempotency, validate(mrSchemas.decision), async (req, res) => {
  try {
    if (typeof req.params.expenseId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.expenseId)) return res.status(400).json({ error: 'Invalid expense identifier' });
    const approverId = req.user?.id || req.user?._id;
    if (!approverId) return res.status(403).json({ error: 'Authenticated expense reviewer identity is required' });
    const { status, rejectionReason } = req.body;
    if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Status must be approved or rejected' });
    if (rejectionReason !== undefined && (typeof rejectionReason !== 'string' || rejectionReason.length > 1000)) {
      return res.status(400).json({ error: 'Invalid expense rejection reason' });
    }
    if (status === 'rejected' && String(rejectionReason || '').trim().length < 10) {
      return res.status(400).json({ error: 'A substantive rejection reason of at least 10 characters is required', code: 'EXPENSE_REJECTION_REASON_REQUIRED' });
    }
    const existing = await MrExpense.findById(req.params.expenseId);
    if (!existing) return res.status(404).json({ error: 'Expense not found' });
    if (existing.status !== 'pending') return res.status(409).json({ error: 'Only pending expenses can be reviewed', code: 'EXPENSE_REVIEW_STATE_CONFLICT' });
    if (existing.createdBy && String(existing.createdBy) === String(approverId)) {
      return res.status(403).json({ error: 'Expense submitter cannot approve or reject their own claim', code: 'EXPENSE_MAKER_CHECKER_REQUIRED' });
    }
    const filter = { _id: existing._id, status: 'pending' };
    if (existing.updatedAt) filter.updatedAt = existing.updatedAt;
    const expense = await withTransaction(async session => {
      const updated = await MrExpense.findOneAndUpdate(
        filter,
        { $set: { status, approvedBy: approverId, approvedAt: new Date(), rejectionReason: rejectionReason || '' } },
        { returnDocument: 'after', runValidators: true, session }
      );
      if (!updated) throw Object.assign(new Error('Expense changed during review'), { status: 409, code: 'EXPENSE_REVIEW_CONCURRENT_UPDATE' });
      // Approval is the moment the claim becomes a cost, so it reaches the books now.
      if (status === 'approved') {
        await documentPosting.postMrExpense({ expense: updated, session, postedBy: approverId });
      }
      return updated;
    });
    await expense.populate('approvedBy', 'name');
    if (req.io) req.io.emit('medrep_updated', { type: 'expense_reviewed', expenseId: expense._id });
    res.json(expense);
  } catch (err) {
    if (err.code === 'EXPENSE_REVIEW_CONCURRENT_UPDATE') {
      return res.status(409).json({ error: 'Expense changed during review; reload and review it again', code: err.code });
    }
    sendInternalError(err, req, res);
  }
});


router.put('/expenses/:expenseId/reverse', authorize('mr:approveExpenses'), requireMrOrganizationScope(), idempotency, validate(mrSchemas.expenseReverse), async (req, res) => {
  try {
    const actorId = String(req.user?.id || req.user?._id || '');
    if (!/^[a-fA-F0-9]{24}$/.test(actorId)) return res.status(403).json({ error: 'Authenticated expense reversal identity is required' });
    const { reason, reference } = req.body || {};
    const expense = await reverseApprovedMrExpense({
      expenseId: req.params.expenseId,
      actorId,
      reason,
      reference
    });
    await logAction({
      action: 'MR_EXPENSE_REVERSED',
      description: 'Approved medical representative expense claim reversed after finance adjustment',
      details: {
        expenseId: expense._id,
        mrId: expense.mrId,
        amount: expense.amount,
        reversalReference: expense.reversalReference,
        reversalReason: expense.reversalReason
      },
      req
    });
    if (req.io) req.io.emit('medrep_updated', { type: 'expense_reversed', expenseId: expense._id });
    return res.json(expense);
  } catch (err) {
    const status = err.code === 'EXPENSE_REVERSAL_NOT_FOUND' ? 404 :
      err.code === 'EXPENSE_REVERSAL_MAKER_CHECKER_REQUIRED' ? 403 :
      ['EXPENSE_REVERSAL_STATE_CONFLICT', 'EXPENSE_REVERSAL_CONCURRENT_UPDATE', 'EXPENSE_REVERSAL_MAKER_CHECKER_METADATA_REQUIRED'].includes(err.code) ? 409 :
      err.code === 'INVALID_EXPENSE_REVERSAL' ? 400 : 500;
    if (status === 500) return sendInternalError(err, req, res);
    return res.status(status).json({ error: safeMessage(err, 'Unable to complete the sample operation') || 'Unable to reverse expense claim', code: err.code || 'EXPENSE_REVERSAL_FAILED' });
  }
});

router.delete('/expenses/:expenseId', authorize('mr:delete'), requireMrRecordScope(MrExpense, 'expenseId', 'Expense'), idempotency, validate(mrSchemas.reasonOnly), async (req, res) => {
  try {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (reason.length < 10) return res.status(400).json({ error: 'A cancellation reason of at least 10 characters is required', code: 'EXPENSE_CANCELLATION_REASON_REQUIRED' });
    const actorId = req.user?.id || req.user?._id;
    if (!actorId) return res.status(403).json({ error: 'Authenticated cancellation identity is required' });
    const existing = await MrExpense.findById(req.params.expenseId);
    if (!existing) return res.status(404).json({ error: 'Expense not found' });
    if (existing.status !== 'pending') {
      return res.status(409).json({
        error: existing.status === 'approved'
          ? 'Approved expenses cannot be deleted; use a controlled financial reversal.'
          : 'Only pending expenses can be cancelled.',
        code: existing.status === 'approved' ? 'APPROVED_EXPENSE_REVERSAL_REQUIRED' : 'EXPENSE_CANCELLATION_STATE_CONFLICT'
      });
    }
    const filter = { _id: existing._id, status: 'pending' };
    if (existing.updatedAt) filter.updatedAt = existing.updatedAt;
    const expense = await MrExpense.findOneAndUpdate(
      filter,
      { $set: { status: 'cancelled', cancelledAt: new Date(), cancelledBy: actorId, cancellationReason: reason } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!expense) return res.status(409).json({ error: 'Expense changed before cancellation; reload and retry', code: 'EXPENSE_CANCELLATION_CONCURRENT_UPDATE' });
    if (req.io) req.io.emit('medrep_updated', { type: 'expense_cancelled', expenseId: expense._id });
    res.json({ message: 'Expense cancelled; audit history retained', expense });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;

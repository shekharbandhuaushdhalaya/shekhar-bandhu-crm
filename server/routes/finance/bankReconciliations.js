const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const BankStatement = require('../../models/BankStatement');
const Payment = require('../../models/Payment');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { withTransaction } = require('../../utils/withTransaction');
const { suggestBankStatementMatches, evaluateBankPaymentMatch } = require('../../services/bankReconciliationService');
const { sendInternalError } = require('../../utils/sendInternalError');
const { safeMessage } = require('../../utils/httpErrors');

const bankSchemas = {
  match: z.object({ paymentId: z.string().optional(), reviewNotes: z.string().optional() }).passthrough().default({}),
  review: z.object({ decision: z.string().optional(), reviewNotes: z.string().optional() }).passthrough().default({}),
};

const router = express.Router();
const RECONCILIATION_SCAN_LIMIT = 2000;

// GET /api/bank-reconciliations — bounded review suggestions only; never auto-post.
router.get('/', authorize('payment:view'), async (req, res) => {
  try {
    // Split the bounded bank-line scan into pending and exception buckets so an
    // old exception backlog cannot starve new statement lines from the review queue.
    const perQueueLimit = Math.floor(RECONCILIATION_SCAN_LIMIT / 2);
    const pendingFilter = { reviewStatus: { $in: ['pending', null] } };
    const exceptionFilter = { reviewStatus: 'exception' };
    const [pendingRows, exceptionRows, paymentRows, totalStatementEntries, pendingReviewCount, exceptionCount, verifiedPostedCount] = await Promise.all([
      BankStatement.find(pendingFilter)
        .sort({ transactionDate: 1, _id: 1 })
        .limit(perQueueLimit + 1)
        .lean(),
      BankStatement.find(exceptionFilter)
        .sort({ transactionDate: 1, _id: 1 })
        .limit(perQueueLimit + 1)
        .lean(),
      Payment.find({ status: 'active' })
        .sort({ date: 1, _id: 1 })
        .limit(RECONCILIATION_SCAN_LIMIT + 1)
        .lean(),
      BankStatement.countDocuments({}),
      BankStatement.countDocuments(pendingFilter),
      BankStatement.countDocuments(exceptionFilter),
      BankStatement.countDocuments({ reviewStatus: 'verified_posted' })
    ]);
    const hasMorePendingReview = pendingRows.length > perQueueLimit;
    const hasMoreExceptions = exceptionRows.length > perQueueLimit;
    const hasMoreBankLines = hasMorePendingReview || hasMoreExceptions;
    const hasMoreLedgerPayments = paymentRows.length > RECONCILIATION_SCAN_LIMIT;
    const bankStatements = [
      ...pendingRows.slice(0, perQueueLimit),
      ...exceptionRows.slice(0, perQueueLimit)
    ];
    const ledgerPayments = paymentRows.slice(0, RECONCILIATION_SCAN_LIMIT);
    const reviewQueue = bankStatements;
    const result = suggestBankStatementMatches({ bankStatements: reviewQueue.filter(row => ['unmatched', 'flagged'].includes(row.status)), ledgerPayments });
    const complete = !hasMoreBankLines && !hasMoreLedgerPayments;
    res.json({
      reconciliationMode: 'mandatory_authority_review_no_automatic_ledger_posting',
      reviewRequired: true,
      totalStatementEntries: Number(totalStatementEntries || 0),
      pendingReviewCount: Number(pendingReviewCount || 0),
      exceptionCount: Number(exceptionCount || 0),
      verifiedPostedCount: Number(verifiedPostedCount || 0),
      reviewQueue: reviewQueue.map(row => ({
        bankStatementId: row._id,
        transactionDate: row.transactionDate,
        description: row.description || '',
        reference: row.reference || '',
        debit: Number(row.debit || 0),
        credit: Number(row.credit || 0),
        balance: Number(row.balance || 0),
        status: row.status,
        reviewStatus: row.reviewStatus || 'pending',
        reviewDecision: row.reviewDecision || '',
        reviewNotes: row.reviewNotes || '',
        matchedPaymentId: row.matchedPaymentId || null,
        reviewedAt: row.reviewedAt || null,
        reviewedByName: row.reviewedByName || ''
      })),
      complete,
      warning: complete ? null : 'The scan reached its safety limit; results are partial and must not be treated as a complete reconciliation',
      scanLimit: RECONCILIATION_SCAN_LIMIT,
      totalBankLinesAnalyzed: bankStatements.length,
      ledgerPaymentsAnalyzed: ledgerPayments.length,
      hasMoreBankLines,
      hasMorePendingReview,
      hasMoreExceptions,
      hasMoreLedgerPayments,
      matchedCount: result.matches.length,
      unreconciledCount: result.unreconciledBankLines.length,
      matches: result.matches,
      unreconciledBankLines: result.unreconciledBankLines
    });
  } catch (_err) {
    sendInternalError(_err, req, res, { message: 'Bank reconciliation suggestions are temporarily unavailable' });
  }
});

router.patch('/:id/match', authorize('payment:create'), idempotency, validate(bankSchemas.match), async (req, res) => {
  try {
    const paymentId = String(req.body.paymentId || '').trim();
    const reviewNotes = String(req.body.reviewNotes || '').trim();
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!paymentId || reviewNotes.length < 10 || !actorId || !actorName) {
      return res.status(400).json({ error: 'Payment, at least 10 characters of review notes and authenticated reviewer identity are required', code: 'BANK_MATCH_REVIEW_EVIDENCE_REQUIRED' });
    }

    const matched = await withTransaction(async session => {
      const statement = await BankStatement.findOne({
        _id: req.params.id, status: { $in: ['unmatched', 'flagged', 'matched'] }
      }).session(session);
      if (!statement) throw Object.assign(new Error('Bank statement line not found'), { statusCode: 404 });
      if (statement.reviewStatus === 'verified_posted') throw Object.assign(new Error('This bank statement line has already been verified as posted'), { statusCode: 409, code: 'BANK_LINE_ALREADY_VERIFIED' });
      if (statement.matchedPaymentId && String(statement.matchedPaymentId) !== String(paymentId)) throw Object.assign(new Error('This statement line is already linked to a different ledger payment'), { statusCode: 409, code: 'BANK_LINE_PAYMENT_CONFLICT' });

      const payment = await Payment.findOne({ _id: paymentId, status: 'active' }).session(session);
      if (!payment) throw Object.assign(new Error('Active ledger payment not found'), { statusCode: 404 });

      const matchBasis = evaluateBankPaymentMatch(statement, payment);
      if (!matchBasis) throw Object.assign(
        new Error('Bank line and payment do not agree on direction, amount, reference or permitted date window'),
        { statusCode: 409, code: 'BANK_MATCH_EVIDENCE_MISMATCH' }
      );

      const priorMatch = await BankStatement.findOne({
        matchedPaymentId: payment._id, status: 'matched', _id: { $ne: statement._id }
      }).session(session).lean();
      if (priorMatch) throw Object.assign(
        new Error('This payment is already reconciled to another bank statement line'),
        { statusCode: 409, code: 'PAYMENT_ALREADY_RECONCILED' }
      );

      const updated = await BankStatement.findOneAndUpdate(
        { _id: statement._id, status: { $in: ['unmatched', 'flagged', 'matched'] }, matchedPaymentId: statement.matchedPaymentId || null, reviewStatus: { $ne: 'verified_posted' } },
        { $set: {
          status: 'matched', matchedPaymentId: payment._id,
          matchedByUserId: actorId, matchedByName: actorName,
          matchedAt: new Date(), matchBasis, matchNotes: reviewNotes,
          reviewStatus: 'verified_posted', reviewDecision: 'posted_in_ledger',
          reviewNotes, reviewedAt: new Date(), reviewedByUserId: actorId, reviewedByName: actorName
        } },
        { returnDocument: 'after', runValidators: true, session }
      );
      if (!updated) throw Object.assign(
        new Error('Bank statement line changed while reconciliation was being confirmed'),
        { statusCode: 409, code: 'BANK_MATCH_CONCURRENT_UPDATE' }
      );
      return updated;
    });
    return res.json(matched);
  } catch (err) {
    // The firm-scoped unique index is the final guard against two concurrent
    // confirmations assigning one payment to different bank statement lines.
    if (err.code === 11000) {
      return res.status(409).json({
        error: 'This payment was reconciled to another bank statement line concurrently',
        code: 'PAYMENT_ALREADY_RECONCILED'
      });
    }
    const status = err.statusCode || 400;
    return res.status(status).json({ error: safeMessage(err, 'Unable to complete the reconciliation'), ...(err.code ? { code: err.code } : {}) });
  }
});

 
// Record an authority review for a statement line that is not present in the ledger.
// This deliberately creates no Payment/LedgerEntry: the normal finance posting workflow
// must create the underlying accounting record after party and source-document details exist.
router.patch('/:id/review', authorize('payment:create'), idempotency, validate(bankSchemas.review), async (req, res) => {
  try {
    const decision = String(req.body?.decision || '').trim();
    const reviewNotes = String(req.body?.reviewNotes || '').trim();
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (decision !== 'not_posted' || reviewNotes.length < 10 || !actorId || !actorName) {
      return res.status(400).json({
        error: 'A not_posted decision, at least 10 characters of review notes and authenticated finance authority identity are required',
        code: 'BANK_STATEMENT_REVIEW_EVIDENCE_REQUIRED'
      });
    }
    const reviewed = await withTransaction(async session => {
      const statement = await BankStatement.findOne({
        _id: req.params.id,
        reviewStatus: { $ne: 'verified_posted' }
      }).session(session);
      if (!statement) throw Object.assign(new Error('Unverified bank statement line not found'), { statusCode: 404 });
      const updated = await BankStatement.findOneAndUpdate(
        { _id: statement._id, reviewStatus: { $ne: 'verified_posted' } },
        { $set: {
          status: 'flagged',
          reviewStatus: 'exception',
          reviewDecision: 'not_posted',
          reviewNotes,
          reviewedAt: new Date(),
          reviewedByUserId: actorId,
          reviewedByName: actorName
        } },
        { returnDocument: 'after', runValidators: true, session }
      );
      if (!updated) throw Object.assign(new Error('Bank statement line changed during review; reload and retry'), { statusCode: 409, code: 'BANK_STATEMENT_REVIEW_CONFLICT' });
      return updated;
    });
    return res.json(reviewed);
  } catch (err) {
    return res.status(err.statusCode || 400).json({ error: safeMessage(err, 'Unable to complete the reconciliation'), ...(err.code ? { code: err.code } : {}) });
  }
});

module.exports = router;

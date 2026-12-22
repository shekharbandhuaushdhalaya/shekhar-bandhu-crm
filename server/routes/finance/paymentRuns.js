const express = require('express');
const { z } = require('zod');
const router = express.Router();

const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { validate } = require('../../middleware/validate');
const { BusinessError, safeMessage } = require('../../utils/httpErrors');
const { sendInternalError } = require('../../utils/sendInternalError');
const PaymentRun = require('../../models/PaymentRun');
const {
  approvePaymentRun,
  buildAdvice,
  withholdingForRun,
  cancelPaymentRun,
  createPaymentRun,
  postPaymentRun,
} = require('../../services/paymentRunService');
const { paymentRunsEnabled } = require('../../utils/featureFlags');

// A run pays every due supplier in one action and posts the batch to the ledger and the
// vendor balances together. The pilot records payments one at a time, so the whole mount
// is switched off unless the deployment enables it: a 404 says the feature is not part
// of this installation, where a 403 would suggest the caller could ask for permission.
router.use((req, res, next) => {
  if (paymentRunsEnabled()) return next();
  return res.status(404).json({ error: 'Payment runs are switched off', code: 'PAYMENT_RUN_DISABLED' });
});

const createRunSchema = z.object({
  dueOnOrBefore: z.string().or(z.date()),
  asOfDate: z.string().or(z.date()).optional(),
  mode: z.enum(['regular', 'cash']).default('regular'),
  vendorIds: z.array(z.string()).default([]),
  notes: z.string().max(500).default(''),
}).passthrough();

const cancelRunSchema = z.object({
  reason: z.string().max(500).default(''),
}).passthrough();

function actorFrom(req) {
  return {
    id: req.user?.id || req.user?._id || null,
    name: req.user?.name || req.user?.email || '',
  };
}

function failure(res, err, fallback, code) {
  const status = err.status || (err.code === 'PAYMENT_RUN_NOT_FOUND' ? 404 : 400);
  return res.status(status).json({
    error: safeMessage(err, fallback),
    code: err.code || code,
    details: err.details,
  });
}

// GET /api/payment-runs — newest first, with the open ones first among equals.
router.get('/', authorize('payment:view'), async (req, res) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const filter = {};
    if (req.query.status) filter.status = String(req.query.status);
    const runs = await PaymentRun.find(filter)
      .select('runNo status mode asOfDate dueOnOrBefore totals createdByName approvedByName postedByName createdAt')
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    res.json({ runs });
  } catch (err) {
    sendInternalError(err, req, res, { code: 'PAYMENT_RUN_LIST_FAILED' });
  }
});

// POST /api/payment-runs — build a draft from the invoices due on or before a date.
router.post('/', authorize('payment:create'), idempotency, validate(createRunSchema), async (req, res) => {
  try {
    const { dueOnOrBefore, asOfDate, mode, vendorIds, notes } = req.body;
    if (mode === 'cash' && (!req.user || !req.user.canAccessCash)) {
      return res.status(403).json({ error: 'Access denied: You do not have permission to perform cash transactions.' });
    }
    const { run, skippedClaimed } = await createPaymentRun({
      dueOnOrBefore,
      asOfDate,
      vendorIds,
      mode,
      notes,
      actor: actorFrom(req),
    });
    if (req.io) req.io.emit('payment_run_updated', { type: 'created', id: run._id });
    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      action: 'CREATE_PAYMENT_RUN',
      description: `Built payment run ${run.runNo}: ${run.totals.invoices} invoices, ₹${run.totals.amount}`,
      details: { id: run._id },
      req,
    });
    res.status(201).json({ run, skippedClaimed });
  } catch (err) {
    failure(res, err, 'Unable to build the payment run', 'PAYMENT_RUN_CREATE_FAILED');
  }
});

// GET /api/payment-runs/:id — the run with every line.
router.get('/:id', authorize('payment:view'), async (req, res) => {
  try {
    const run = await PaymentRun.findById(req.params.id).lean();
    if (!run) throw new BusinessError('Payment run not found.', { status: 404, code: 'PAYMENT_RUN_NOT_FOUND' });
    const tds = await withholdingForRun(run);
    res.json({ ...run, tds });
  } catch (err) {
    failure(res, err, 'Unable to read the payment run', 'PAYMENT_RUN_READ_FAILED');
  }
});

// GET /api/payment-runs/:id/advice — vendor-wise remittance advice.
router.get('/:id/advice', authorize('payment:view'), async (req, res) => {
  try {
    const run = await PaymentRun.findById(req.params.id).lean();
    if (!run) throw new BusinessError('Payment run not found.', { status: 404, code: 'PAYMENT_RUN_NOT_FOUND' });
    const tds = await withholdingForRun(run);
    res.json(buildAdvice(run, tds.rows));
  } catch (err) {
    failure(res, err, 'Unable to build the payment advice', 'PAYMENT_RUN_ADVICE_FAILED');
  }
});

// PATCH /api/payment-runs/:id/approve — a second person signs the run off.
router.patch('/:id/approve', authorize('payment:approve'), idempotency, async (req, res) => {
  try {
    const run = await approvePaymentRun(req.params.id, actorFrom(req));
    if (req.io) req.io.emit('payment_run_updated', { type: 'approved', id: run._id });
    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      action: 'APPROVE_PAYMENT_RUN',
      description: `Approved payment run ${run.runNo} (₹${run.totals.amount})`,
      details: { id: run._id },
      req,
    });
    res.json(run);
  } catch (err) {
    failure(res, err, 'Unable to approve the payment run', 'PAYMENT_RUN_APPROVE_FAILED');
  }
});

// POST /api/payment-runs/:id/post — one payment per vendor, all in one transaction.
router.post('/:id/post', authorize('payment:create'), idempotency, async (req, res) => {
  try {
    const run = await PaymentRun.findById(req.params.id).lean();
    if (!run) throw new BusinessError('Payment run not found.', { status: 404, code: 'PAYMENT_RUN_NOT_FOUND' });
    if (run.mode === 'cash' && (!req.user || !req.user.canAccessCash)) {
      return res.status(403).json({ error: 'Access denied: You do not have permission to perform cash transactions.' });
    }
    const posted = await postPaymentRun(req.params.id, actorFrom(req));
    if (req.io) {
      req.io.emit('payment_run_updated', { type: 'posted', id: posted._id });
      req.io.emit('payment_updated', { type: 'payment_run_posted', id: posted._id });
    }
    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      action: 'PAYMENT_RUN_POSTED',
      description: `Paid payment run ${posted.runNo}: ${posted.paymentIds.length} payments, ₹${posted.totals.amount}${posted.totals.tds > 0 ? ` less ₹${posted.totals.tds} TDS` : ''}`,
      details: { id: posted._id },
      req,
    });
    res.json(posted);
  } catch (err) {
    failure(res, err, 'Unable to post the payment run', 'PAYMENT_RUN_POST_FAILED');
  }
});

// DELETE /api/payment-runs/:id — cancel a draft or an approved run, releasing its invoices.
router.delete('/:id', authorize('payment:create'), idempotency, validate(cancelRunSchema), async (req, res) => {
  try {
    const run = await cancelPaymentRun(req.params.id, actorFrom(req), req.body?.reason);
    if (req.io) req.io.emit('payment_run_updated', { type: 'cancelled', id: run._id });
    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      action: 'CANCEL_PAYMENT_RUN',
      description: `Cancelled payment run ${run.runNo}${run.cancelledReason ? `: ${run.cancelledReason}` : ''}`,
      details: { id: run._id },
      req,
    });
    res.json(run);
  } catch (err) {
    failure(res, err, 'Unable to cancel the payment run', 'PAYMENT_RUN_CANCEL_FAILED');
  }
});

module.exports = router;

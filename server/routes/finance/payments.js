const express = require('express');
const { z } = require('zod');
const mongoose = require('mongoose');
const Payment = require('../../models/Payment');
const Invoice = require('../../models/Invoice');
const CreditNote = require('../../models/CreditNote');
const Customer = require('../../models/Customer');
const Vendor = require('../../models/Vendor');
const { authorize } = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const { createPaymentAndAllocate, allocateExistingPayment, reversePayment } = require('../../services/paymentPostingService');
const idempotency = require('../../middleware/requiredIdempotency');
const { buildInvoiceAgingReport } = require('../../services/invoiceAgingService');
const { reconcilePaymentAllocations } = require('../../services/paymentAllocationReconciliation');
const { reconcilePartyBalances } = require('../../services/partyBalanceReconciliation');
const { sendInternalError } = require('../../utils/sendInternalError');
const logger = require('../../utils/logger');
const { safeMessage } = require('../../utils/httpErrors');

const paymentVoidSchemas = {
  void: z.object({
    reason: z.string().optional(),
  }).passthrough().default({}),
};

const router = express.Router();

router.get('/summary', authorize('payment:view'), async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    if (typeof startDate !== 'string' || typeof endDate !== 'string') {
      return res.status(400).json({ error: 'A valid startDate and endDate are required' });
    }
    const from = new Date(startDate);
    const to = new Date(endDate);
    if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from > to) {
      return res.status(400).json({ error: 'Invalid payment summary date range' });
    }

    const match = {
      status: { $ne: 'reversed' },
      date: { $gte: from, $lte: to },
    };
    if (!req.user || !req.user.canAccessCash) match.mode = 'regular';

    const totals = await Payment.aggregate([
      { $match: match },
      { $group: { _id: '$type', amount: { $sum: '$amount' } } },
    ]);
    const summary = { received: 0, made: 0 };
    totals.forEach((row) => {
      if (row._id === 'receive') summary.received = Number(row.amount || 0);
      if (row._id === 'make') summary.made = Number(row.amount || 0);
    });
    return res.json(summary);
  } catch (error) {
    return sendInternalError(error, req, res, { message: 'Unable to load payment summary' });
  }
});


// Read-only current customer/vendor balance reconciliation against all posted financial movements.
router.get('/reconciliation/party-balances', authorize('payment:view'), async (req, res) => {
  try {
    const [customers, vendors, invoices, payments, notes] = await Promise.all([
      Customer.find({}).select('_id regularBalance cashBalance').lean(),
      Vendor.find({}).select('_id regularBalance cashBalance').lean(),
      Invoice.find({ isFinalized: true, type: { $in: ['sale', 'purchase'] } })
        .select('_id type customerId vendorId amount mode isFinalized').lean(),
      Payment.find({ status: { $ne: 'reversed' } })
        .select('partyType partyId type amount mode status').lean(),
      CreditNote.find({ status: 'finalized' })
        .select('partyType partyId type totalAmount invoiceId status').lean(),
    ]);

    const result = reconcilePartyBalances({
      customers, vendors, invoices, payments, notes,
      includeCash: !!(req.user && req.user.canAccessCash),
    });
    return res.json({
      reconciled: result.reconciled,
      checkedPartyCount: result.checkedPartyCount,
      discrepancyCount: result.discrepancyCount,
      orphanReferenceCount: result.orphanReferenceCount,
      invalidAmountCount: result.invalidAmountCount,
      cashChecksSkipped: result.cashChecksSkipped,
      discrepancies: result.discrepancies.map(({ code }) => ({ code })),
    });
  } catch (error) {
    logger.error('Party balance reconciliation failed:', error);
    return sendInternalError(error, req, res, { message: 'Unable to reconcile customer/vendor balances' });
  }
});

// Read-only reconciliation of selected payment allocations against invoice-side evidence.
router.get('/reconciliation', authorize('payment:view'), async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    if (typeof startDate !== 'string' || typeof endDate !== 'string') {
      return res.status(400).json({ error: 'A valid startDate and endDate are required' });
    }
    const from = new Date(startDate);
    const to = new Date(endDate);
    if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from > to) {
      return res.status(400).json({ error: 'Invalid reconciliation date range' });
    }

    const match = { status: { $ne: 'reversed' }, date: { $gte: from, $lte: to } };
    if (!req.user || !req.user.canAccessCash) match.mode = 'regular';

    const payments = await Payment.find(match)
      .select('_id amount status unallocatedAmount allocations')
      .lean();
    const invoiceIds = [...new Set(payments.flatMap(payment =>
      (payment.allocations || []).map(allocation => String(allocation.invoiceId || '')).filter(Boolean)
    ))];
    const invoices = invoiceIds.length
      ? await require('../../models/Invoice').find({ _id: { $in: invoiceIds } }).select('_id payments').lean()
      : [];

    const result = reconcilePaymentAllocations(payments, invoices);
    return res.json({
      reconciled: result.reconciled,
      paymentCount: result.paymentCount,
      invoiceCount: result.invoiceCount,
      discrepancyCount: result.discrepancyCount,
      totals: result.totals,
      discrepancies: result.discrepancies.map(({ code }) => ({ code })),
    });
  } catch (error) {
    return sendInternalError(error, req, res, { message: 'Unable to reconcile payment allocations' });
  }
});

function escapeRegex(value) {
  return String(value || '').slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// GET /api/payments/ledger/:partyType/:partyId — read-only customer/vendor statement.
router.get('/ledger/:partyType/:partyId', authorize('payment:view'), async (req, res) => {
  try {
    const { partyType } = req.params;
    if (partyType !== 'Customer' && partyType !== 'Vendor') return res.status(400).json({ error: 'partyType must be Customer or Vendor', code: 'INVALID_PARTY_TYPE' });
    if (!mongoose.Types.ObjectId.isValid(req.params.partyId)) return res.status(400).json({ error: 'A valid party ID is required', code: 'INVALID_PARTY_ID' });
    const { from, to } = req.query;
    if ((from && !to) || (!from && to)) return res.status(400).json({ error: 'Both from and to dates are required', code: 'INVALID_DATE_RANGE' });
    const parseDate = value => {
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(value)) return null;
      const parsed = new Date(value);
      return Number.isFinite(parsed.getTime()) ? parsed : null;
    };
    const fromDate = from ? parseDate(from) : null;
    const toDate = to ? parseDate(to) : null;
    if ((from && !fromDate) || (to && !toDate) || (fromDate && toDate && fromDate > toDate)) return res.status(400).json({ error: 'A valid date range is required', code: 'INVALID_DATE_RANGE' });
    if (toDate && /^\d{4}-\d{2}-\d{2}$/.test(to)) toDate.setUTCHours(23, 59, 59, 999);
    const page = Number(req.query.page || 1), limit = Number(req.query.limit || 50);
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) return res.status(400).json({ error: 'Page must be positive and limit must be between 1 and 100', code: 'INVALID_PAGINATION' });
    const partyId = new mongoose.Types.ObjectId(req.params.partyId);
    const invoiceFilter = partyType === 'Customer' ? { customerId: partyId, type: 'sale' } : { vendorId: partyId, type: 'purchase' };
    const paymentFilter = { partyType, partyId, status: { $ne: 'reversed' } };
    if (!req.user || !req.user.canAccessCash) paymentFilter.mode = { $ne: 'cash' };
    const PartyModel = partyType === 'Customer' ? Customer : Vendor;
    const [party, invoices, payments, notes] = await Promise.all([
      PartyModel.findById(partyId).select('_id name company').lean(),
      Invoice.find({ ...invoiceFilter, isFinalized: true }).select('_id invoiceNo type date amount nettTotal mode status isFinalized').lean(),
      Payment.find(paymentFilter).select('_id type amount mode date status referenceNo').lean(),
      CreditNote.find({ partyType, partyId, status: 'finalized' }).select('_id type noteNo date totalAmount invoiceId status').lean(),
    ]);
    if (!party) return res.status(404).json({ error: partyType + ' not found', code: 'PARTY_NOT_FOUND' });
    const { buildPartyLedger } = require('../../services/partyLedgerService');
    const ledger = buildPartyLedger({ partyType, partyId, invoices, payments, notes, from: fromDate, to: toDate, page, limit, includeCash: !!(req.user && req.user.canAccessCash) });
    return res.json({ party: { id: String(party._id), name: party.company || party.name || '' }, ...ledger });
  } catch (error) {
    logger.error('Party ledger failed:', error);
    return sendInternalError(error, req, res, { message: 'Unable to load customer/vendor ledger' });
  }
});

// GET /api/payments — List payments with optional filters
router.get('/', authorize('payment:view'), async (req, res) => {
  try {
    const { search, type, partyType, partyId, mode, includeReversed } = req.query;
    if ([search, type, partyType, partyId, mode, includeReversed].some(value => value !== undefined && typeof value !== 'string')) {
      return res.status(400).json({ error: 'Invalid payment filter values' });
    }
    if (type !== undefined && type !== 'all' && type !== 'receive' && type !== 'make') {
      return res.status(400).json({ error: 'Invalid payment type filter' });
    }
    if (partyType !== undefined && partyType !== 'all' && partyType !== 'Customer' && partyType !== 'Vendor') {
      return res.status(400).json({ error: 'Invalid party type filter' });
    }
    if (mode !== undefined && mode !== 'all' && mode !== 'regular' && mode !== 'cash') {
      return res.status(400).json({ error: 'Invalid payment mode filter' });
    }
    if (includeReversed !== undefined && includeReversed !== 'true' && includeReversed !== 'false') {
      return res.status(400).json({ error: 'Invalid reversed-payment filter' });
    }
    const filter = {};
    const safeSearch = typeof search === 'string' ? search.trim().slice(0, 100) : '';
    if (safeSearch) {
      const pattern = escapeRegex(safeSearch);
      filter.$or = [
        { partyName: { $regex: pattern, $options: 'i' } },
        { referenceNo: { $regex: pattern, $options: 'i' } },
      ];
    }
    if (type === 'receive' || type === 'make') filter.type = type === 'receive' ? 'receive' : 'make';
    if (partyType === 'Customer' || partyType === 'Vendor') filter.partyType = partyType === 'Customer' ? 'Customer' : 'Vendor';
    if (includeReversed !== 'true') filter.status = { $ne: 'reversed' };
    if (typeof partyId === 'string' && partyId.trim()) {
      const safePartyId = partyId.trim().slice(0, 64);
      if (mongoose.Types.ObjectId.isValid(safePartyId)) {
        filter.partyId = new mongoose.Types.ObjectId(safePartyId);
      } else {
        filter.partyName = { $regex: escapeRegex(safePartyId), $options: 'i' };
      }
    }
    // Cash access gating — restrict non-cash users to regular payments only
    if (!req.user || !req.user.canAccessCash) {
      filter.mode = 'regular';
    } else if (mode === 'regular' || mode === 'cash') {
      filter.mode = mode === 'cash' ? 'cash' : 'regular';
    }
    const paginated = req.query.page !== undefined || req.query.limit !== undefined;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const query = Payment.find(filter).sort({ date: -1, createdAt: -1 });
    if (!paginated) return res.json(await query.lean());
    const [items, total, totals] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit).lean(),
      Payment.countDocuments(filter),
      Payment.aggregate([{ $match: filter }, { $group: { _id: '$type', amount: { $sum: '$amount' } } }]),
    ]);
    const summary = { receive: 0, make: 0 };
    totals.forEach(row => { if (row._id === 'receive' || row._id === 'make') summary[row._id] = Number(row.amount || 0); });
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit), summary });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/payments — Create a new payment and update balances atomically
router.post('/', authorize('payment:create'), validate(schemas.paymentSchema), idempotency, async (req, res) => {
  try {
    const { type, partyType, partyId, amount, mode, allocations = [] } = req.body;
    const needsParty = partyType !== 'Clearing';
    if (!type || !partyType || (needsParty && !partyId) || !(Number(amount) > 0)) {
      return res.status(400).json({ error: 'Missing or invalid required fields' });
    }
    if (mode === 'cash' && (!req.user || !req.user.canAccessCash)) {
      return res.status(403).json({ error: 'Access denied: You do not have permission to perform cash transactions.' });
    }
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!actorId || !actorName) return res.status(403).json({ error: 'Authenticated payment creator identity is required' });
    const { payment } = await createPaymentAndAllocate({
      paymentData: {
        ...req.body,
        createdByUserId: actorId,
        createdByName: actorName,
        approvedByUserId: actorId,
        approvedByName: actorName,
        approvedAt: new Date(),
      },
      allocations
    });
    if (req.io) {
      req.io.emit('payment_updated', { type: 'created', id: payment._id });
      if (payment.allocations?.length) req.io.emit('invoice_updated', { type: 'payment_allocated', paymentId: payment._id });
    }
    res.status(201).json(payment);
    const { logAction } = require('../../utils/auditLogger');
    await logAction({
      action: 'CREATE_PAYMENT',
      description: `${type === 'receive' ? 'Received' : 'Made'} payment of ₹${amount} for ${partyType} (Mode: ${(mode || 'regular').toUpperCase()})`,
      details: { id: payment._id }, req
    });
  } catch (err) {
    const status = ['PAYMENT_NOT_FOUND','CUSTOMER_NOT_FOUND','VENDOR_NOT_FOUND','INVOICE_NOT_FOUND'].includes(err.code) ? 404 : 400;
    res.status(status).json({ error: safeMessage(err, 'Unable to complete the payment operation'), code: err.code || 'PAYMENT_CREATE_FAILED' });
  }
});

// DELETE /api/payments/:id — controlled, reasoned, maker-checker payment reversal
router.delete('/:id', authorize('payment:create'), idempotency, validate(paymentVoidSchemas.void), async (req, res) => {
  try {
    const payment = await Payment.findById(req.params.id);
    if (!payment) return res.status(404).json({ error: 'Payment not found' });
    if (payment.mode === 'cash' && (!req.user || !req.user.canAccessCash)) {
      return res.status(403).json({ error: 'Access denied: You do not have permission to reverse cash transactions.' });
    }
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    const reason = String(req.body?.reason || '').trim();
    if (!actorId || !actorName) return res.status(403).json({ error: 'Authenticated payment reversal identity is required' });
    if (reason.length < 10) return res.status(400).json({ error: 'A substantive payment reversal reason of at least 10 characters is required', code: 'PAYMENT_REVERSAL_REASON_REQUIRED' });
    const reversed = await reversePayment(req.params.id, { id: actorId, name: actorName }, reason);
    if (req.io) {
      req.io.emit('payment_updated', { id: req.params.id, type: 'reversed' });
      if (reversed.allocations?.length) req.io.emit('invoice_updated', { type: 'payment_reversed', paymentId: req.params.id });
    }
    const { logAction } = require('../../utils/auditLogger');
    await logAction({ action: 'REVERSE_PAYMENT', description: `Reversed payment ${req.params.id}: ${reason}`, details: { id: req.params.id, reason }, req });
    res.json({ message: 'Payment reversed and balances restored' });
  } catch (err) {
    const status = err.code === 'PAYMENT_NOT_FOUND' ? 404 : err.code === 'PAYMENT_REVERSAL_MAKER_CHECKER_REQUIRED' ? 403 : 400;
    res.status(status).json({ error: safeMessage(err, 'Unable to complete the payment operation'), code: err.code || 'PAYMENT_REVERSAL_FAILED' });
  }
});

// GET /api/payments/ageing & GET /api/payments/receivables/ageing — customer receivables ageing.
router.get(['/ageing', '/receivables/ageing'], authorize('payment:view'), async (req, res) => {
  try {
    const { from, to } = req.query;
    if ((from && !to) || (!from && to)) {
      return res.status(400).json({ error: 'Both from and to dates are required', code: 'INVALID_DATE_RANGE' });
    }
    const dateFilter = {};
    if (from && to) {
      const fromDate = new Date(from);
      const toDate = new Date(to);
      if (!Number.isFinite(fromDate.getTime()) || !Number.isFinite(toDate.getTime()) || fromDate > toDate) {
        return res.status(400).json({ error: 'A valid invoice date range is required', code: 'INVALID_DATE_RANGE' });
      }
      dateFilter.date = { $gte: fromDate, $lte: toDate };
    }
    const paginated = req.query.page !== undefined || req.query.limit !== undefined;
    const page = paginated ? Number(req.query.page || 1) : null;
    const limit = Number(req.query.limit || 50);
    if (paginated && (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100)) {
      return res.status(400).json({ error: 'Page and limit must be positive integers; limit cannot exceed 100', code: 'INVALID_PAGINATION' });
    }
    const buckets = ['notDue', 'b0_30', 'b31_60', 'b61_90', 'b90_plus'];
    const bucket = req.query.bucket ? String(req.query.bucket) : null;
    if (bucket && !buckets.includes(bucket)) {
      return res.status(400).json({ error: 'Unknown ageing bracket', code: 'INVALID_AGEING_BUCKET', buckets });
    }
    const invoices = await Invoice.find({
      type: 'sale', isFinalized: true, status: { $nin: ['paid', 'cancelled', 'Cancelled'] }, ...dateFilter
    }).sort({ date: -1 }).lean();
    return res.json(buildInvoiceAgingReport(invoices, {
      partyType: 'Customer', now: new Date(), includeCash: !!(req.user && req.user.canAccessCash), page, limit, bucket
    }));
  } catch (err) {
    logger.error('Receivables ageing failed:', err);
    return sendInternalError(err, req, res, { message: 'Unable to calculate receivables ageing' });
  }
});

// GET /api/payments/payables/ageing — vendor payables ageing.
router.get('/payables/ageing', authorize('payment:view'), async (req, res) => {
  try {
    const { from, to } = req.query;
    if ((from && !to) || (!from && to)) {
      return res.status(400).json({ error: 'Both from and to dates are required', code: 'INVALID_DATE_RANGE' });
    }
    const dateFilter = {};
    if (from && to) {
      const fromDate = new Date(from);
      const toDate = new Date(to);
      if (!Number.isFinite(fromDate.getTime()) || !Number.isFinite(toDate.getTime()) || fromDate > toDate) {
        return res.status(400).json({ error: 'A valid invoice date range is required', code: 'INVALID_DATE_RANGE' });
      }
      dateFilter.date = { $gte: fromDate, $lte: toDate };
    }
    const paginated = req.query.page !== undefined || req.query.limit !== undefined;
    const page = paginated ? Number(req.query.page || 1) : null;
    const limit = Number(req.query.limit || 50);
    if (paginated && (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100)) {
      return res.status(400).json({ error: 'Page and limit must be positive integers; limit cannot exceed 100', code: 'INVALID_PAGINATION' });
    }
    const invoices = await Invoice.find({
      type: 'purchase', isFinalized: true, status: { $nin: ['paid', 'cancelled', 'Cancelled'] }, ...dateFilter
    }).sort({ date: -1 }).lean();
    return res.json(buildInvoiceAgingReport(invoices, {
      partyType: 'Vendor', now: new Date(), includeCash: !!(req.user && req.user.canAccessCash), page, limit
    }));
  } catch (err) {
    logger.error('Payables ageing failed:', err);
    return sendInternalError(err, req, res, { message: 'Unable to calculate payables ageing' });
  }
});

// POST /api/payments/allocate — Match an existing unallocated payment against owned finalized invoices
router.post('/allocate', authorize('payment:create'), validate(schemas.paymentAllocateSchema), idempotency, async (req, res) => {
  try {
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!actorId || !actorName) return res.status(403).json({ error: 'Authenticated payment allocation identity is required', code: 'PAYMENT_ALLOCATION_ACTOR_REQUIRED' });
    const payment = await allocateExistingPayment({ paymentId: req.body.paymentId, allocations: req.body.allocations || [], actor: { id: actorId, name: actorName } });
    if (req.io) {
      req.io.emit('payment_updated', { type: 'allocated', id: payment._id });
      req.io.emit('invoice_updated', { type: 'allocate', paymentId: payment._id });
    }
    const { logAction } = require('../../utils/auditLogger');
    await logAction({ action: 'ALLOCATE_PAYMENT', description: `Allocated payment ${req.body.paymentId} against invoices`, details: { id: req.body.paymentId }, req });
    res.json({ message: 'Payment successfully allocated bill-wise', payment });
  } catch (err) {
    const status = ['PAYMENT_NOT_FOUND','INVOICE_NOT_FOUND'].includes(err.code) ? 404 : 400;
    res.status(status).json({ error: safeMessage(err, 'Unable to complete the payment operation'), code: err.code || 'PAYMENT_ALLOCATION_FAILED' });
  }
});
// GET /api/payments/:id — exact, read-only payment drilldown for source-ledger navigation.
router.get('/:id', authorize('payment:view'), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'A valid payment ID is required', code: 'INVALID_PAYMENT_ID' });
    }
    const payment = await Payment.findById(req.params.id).lean();
    if (!payment) return res.status(404).json({ error: 'Payment not found', code: 'PAYMENT_NOT_FOUND' });
    if (payment.mode === 'cash' && (!req.user || !req.user.canAccessCash)) {
      return res.status(404).json({ error: 'Payment not found', code: 'PAYMENT_NOT_FOUND' });
    }
    return res.json(payment);
  } catch (error) {
    return sendInternalError(error, req, res, { message: 'Unable to load payment details' });
  }
});

module.exports = router;

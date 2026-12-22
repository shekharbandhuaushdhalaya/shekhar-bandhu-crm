const Invoice = require('../models/Invoice');
const PaymentRun = require('../models/PaymentRun');
const { withTransaction } = require('../utils/withTransaction');
const { BusinessError } = require('../utils/httpErrors');
const { generateAtomicDocumentNumber } = require('../utils/documentCounter');
const { createPaymentInSession } = require('./paymentPostingService');

const DAY_MS = 24 * 60 * 60 * 1000;
// A payment run is a day's work, not a migration. The cap is a bound on the read, and the
// refusal says which knob to turn rather than silently paying half of what is due.
const MAX_RUN_LINES = 2000;
// Open runs are few by nature; a scan that grew past this would mean nobody cancels drafts.
const OPEN_RUNS_SCANNED = 500;
const money = value => Number(Number(value || 0).toFixed(2));

function endOfDay(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new BusinessError('A valid payment date is required to build a run.', { code: 'PAYMENT_RUN_DATE_REQUIRED' });
  }
  date.setHours(23, 59, 59, 999);
  return date;
}

/**
 * Invoices already spoken for by an open run. A draft holds its lines so two people
 * cannot build the same run twice; cancelling the draft releases them. An invoice that
 * is claimed is skipped rather than refused, and the response says how many were.
 */
async function claimedInvoiceIds(session) {
  const query = PaymentRun.find({ status: { $in: ['draft', 'approved'] } })
    .select('lines.invoiceId')
    .sort({ createdAt: -1 })
    .limit(OPEN_RUNS_SCANNED)
    .lean();
  const runs = await (session ? query.session(session) : query);
  const claimed = new Set();
  for (const run of runs) {
    for (const line of run.lines || []) claimed.add(String(line.invoiceId));
  }
  return claimed;
}

async function selectDueInvoices({ dueOnOrBefore, asOfDate = new Date(), vendorIds = [], mode = 'regular' }) {
  const cutoff = endOfDay(dueOnOrBefore);
  const asOf = asOfDate instanceof Date ? asOfDate : new Date(asOfDate);
  const claimed = await claimedInvoiceIds();

  const query = {
    type: 'purchase',
    isFinalized: true,
    status: { $ne: 'cancelled' },
    mode: mode === 'cash' ? 'cash' : { $ne: 'cash' },
  };
  if (vendorIds.length) query.vendorId = { $in: vendorIds };

  const invoices = await Invoice.find(query)
    .select('invoiceNo vendorId supplierName date dueDate amount amountPaid')
    .sort({ dueDate: 1, _id: 1 })
    .limit(MAX_RUN_LINES + 1)
    .lean();

  if (invoices.length > MAX_RUN_LINES) {
    throw new BusinessError(
      `More than ${MAX_RUN_LINES} invoices are due on or before that date. Narrow the date or the vendor list; a run that large is a fortnight's work, not an afternoon's.`,
      { code: 'PAYMENT_RUN_TOO_LARGE' },
    );
  }

  const lines = [];
  let skippedClaimed = 0;
  for (const invoice of invoices) {
    const outstanding = money(Number(invoice.amount || 0) - Number(invoice.amountPaid || 0));
    if (!(outstanding > 0)) continue;
    const dueDate = invoice.dueDate || invoice.date;
    if (!dueDate || new Date(dueDate) > cutoff) continue;
    if (claimed.has(String(invoice._id))) {
      skippedClaimed += 1;
      continue;
    }
    lines.push({
      invoiceId: invoice._id,
      invoiceNo: invoice.invoiceNo || '',
      vendorId: invoice.vendorId || null,
      vendorName: invoice.supplierName || '',
      invoiceDate: invoice.date || null,
      dueDate,
      amount: outstanding,
      overdueDays: Math.max(0, Math.floor((asOf.getTime() - new Date(dueDate).getTime()) / DAY_MS)),
    });
  }

  lines.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
  return { lines, skippedClaimed };
}

function totalsFor(lines) {
  return {
    amount: money(lines.reduce((sum, line) => sum + Number(line.amount || 0), 0)),
    invoices: lines.length,
    vendors: new Set(lines.map(line => String(line.vendorId || line.vendorName))).size,
  };
}

async function createPaymentRun({ dueOnOrBefore, asOfDate, vendorIds = [], mode = 'regular', notes = '', actor = {} }) {
  const asOf = asOfDate ? new Date(asOfDate) : new Date();
  const { lines, skippedClaimed } = await selectDueInvoices({ dueOnOrBefore, asOfDate: asOf, vendorIds, mode });
  if (!lines.length) {
    throw new BusinessError(
      skippedClaimed > 0
        ? `No invoice is free to pay on or before that date — ${skippedClaimed} due invoice${skippedClaimed === 1 ? ' is' : 's are'} already held by another open run. Cancel that run to release them.`
        : 'No finalized purchase invoice is due on or before that date.',
      { code: 'PAYMENT_RUN_EMPTY' },
    );
  }

  const runNo = await generateAtomicDocumentNumber('paymentRunNo', 'PAYRUN-', 4);
  const run = await PaymentRun.create({
    runNo,
    asOfDate: asOf,
    dueOnOrBefore: endOfDay(dueOnOrBefore),
    mode,
    status: 'draft',
    lines,
    totals: totalsFor(lines),
    notes,
    createdByUserId: actor.id || null,
    createdByName: actor.name || '',
  });
  return { run, skippedClaimed };
}

async function approvePaymentRun(runId, actor = {}) {
  const run = await PaymentRun.findById(runId);
  if (!run) throw new BusinessError('Payment run not found.', { status: 404, code: 'PAYMENT_RUN_NOT_FOUND' });
  if (run.status === 'posted') throw new BusinessError(`Run ${run.runNo} has already been paid.`, { code: 'PAYMENT_RUN_ALREADY_POSTED' });
  if (run.status === 'cancelled') throw new BusinessError(`Run ${run.runNo} was cancelled.`, { code: 'PAYMENT_RUN_CANCELLED' });
  if (run.status !== 'draft') throw new BusinessError(`Run ${run.runNo} is already approved.`, { code: 'PAYMENT_RUN_ALREADY_APPROVED' });
  if (!actor.id || !actor.name) throw new BusinessError('An authenticated approver is required.', { code: 'PAYMENT_RUN_APPROVER_REQUIRED' });
  if (run.createdByUserId && String(run.createdByUserId) === String(actor.id)) {
    throw new BusinessError('The person who built a payment run cannot approve it. A second approver is required.', { code: 'PAYMENT_RUN_MAKER_CHECKER_REQUIRED' });
  }

  run.status = 'approved';
  run.approvedByUserId = actor.id;
  run.approvedByName = actor.name;
  run.approvedAt = new Date();
  await run.save();
  return run;
}

async function cancelPaymentRun(runId, actor = {}, reason = '') {
  const run = await PaymentRun.findById(runId);
  if (!run) throw new BusinessError('Payment run not found.', { status: 404, code: 'PAYMENT_RUN_NOT_FOUND' });
  if (run.status === 'posted') throw new BusinessError(`Run ${run.runNo} has already been paid and cannot be cancelled. Reverse the payments instead.`, { code: 'PAYMENT_RUN_ALREADY_POSTED' });
  if (run.status === 'cancelled') throw new BusinessError(`Run ${run.runNo} is already cancelled.`, { code: 'PAYMENT_RUN_ALREADY_CANCELLED' });

  run.status = 'cancelled';
  run.cancelledReason = String(reason || '').trim().slice(0, 500);
  run.cancelledByName = actor.name || '';
  await run.save();
  return run;
}

function groupByVendor(lines) {
  const groups = new Map();
  for (const line of lines) {
    const key = String(line.vendorId || line.vendorName);
    if (!groups.has(key)) {
      groups.set(key, { vendorId: line.vendorId, vendorName: line.vendorName, lines: [], amount: 0 });
    }
    const group = groups.get(key);
    group.lines.push(line);
    group.amount = money(group.amount + Number(line.amount || 0));
  }
  return [...groups.values()];
}

/**
 * One payment per vendor, all inside one transaction. A run that posts half its vendors
 * would be worse than one that fails, because the half it posted looks finished.
 */
async function postPaymentRun(runId, actor = {}) {
  return withTransaction(async session => {
    const run = await PaymentRun.findById(runId).session(session);
    if (!run) throw new BusinessError('Payment run not found.', { status: 404, code: 'PAYMENT_RUN_NOT_FOUND' });
    if (run.status === 'posted') throw new BusinessError(`Run ${run.runNo} has already been paid.`, { code: 'PAYMENT_RUN_ALREADY_POSTED' });
    if (run.status !== 'approved') {
      throw new BusinessError(`Run ${run.runNo} needs a second approver before it can be paid.`, { code: 'PAYMENT_RUN_NOT_APPROVED' });
    }
    if (!run.lines.length) throw new BusinessError(`Run ${run.runNo} has no lines.`, { code: 'PAYMENT_RUN_EMPTY' });

    const paymentIds = [];
    for (const group of groupByVendor(run.lines)) {
      const { payment } = await createPaymentInSession({
        paymentData: {
          type: 'make',
          partyType: 'Vendor',
          partyId: group.vendorId,
          partyName: group.vendorName,
          amount: group.amount,
          mode: run.mode,
          paymentMethod: 'Bank Transfer',
          referenceNo: run.runNo,
          date: run.asOfDate,
          notes: `Payment run ${run.runNo} — ${group.lines.length} invoice${group.lines.length === 1 ? '' : 's'}`,
          createdByUserId: run.approvedByUserId || actor.id || null,
          createdByName: run.approvedByName || actor.name || 'System',
          approvedByUserId: actor.id || null,
          approvedByName: actor.name || '',
          approvedAt: new Date(),
        },
        allocations: group.lines.map(line => ({ invoiceId: line.invoiceId, amountApplied: line.amount })),
        session,
      });
      paymentIds.push(payment._id);
    }

    run.status = 'posted';
    run.postedByUserId = actor.id || null;
    run.postedByName = actor.name || '';
    run.postedAt = new Date();
    run.paymentIds = paymentIds;
    await run.save({ session });
    return run;
  });
}

function buildAdvice(run) {
  const groups = groupByVendor(run.lines).map(group => ({
    vendorId: group.vendorId,
    vendorName: group.vendorName,
    amount: group.amount,
    lines: group.lines.map(line => ({
      invoiceNo: line.invoiceNo,
      invoiceDate: line.invoiceDate,
      dueDate: line.dueDate,
      amount: line.amount,
      overdueDays: line.overdueDays,
    })),
  }));
  return {
    runNo: run.runNo,
    status: run.status,
    asOfDate: run.asOfDate,
    dueOnOrBefore: run.dueOnOrBefore,
    mode: run.mode,
    totals: run.totals,
    approvedByName: run.approvedByName || '',
    approvedAt: run.approvedAt || null,
    vendors: groups,
  };
}

module.exports = {
  approvePaymentRun,
  buildAdvice,
  cancelPaymentRun,
  createPaymentRun,
  postPaymentRun,
  selectDueInvoices,
  totalsFor,
};

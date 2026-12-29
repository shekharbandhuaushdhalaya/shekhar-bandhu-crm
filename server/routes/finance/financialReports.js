const express = require('express');
const { readDateRange } = require('../../utils/queryParams');
const mongoose = require('mongoose');
const Invoice = require('../../models/Invoice');
const CreditNote = require('../../models/CreditNote');
const Dispatch = require('../../models/Dispatch');
const Challan = require('../../models/Challan');
const Payment = require('../../models/Payment');
const SalesReturn = require('../../models/SalesReturn');
const { authorize } = require('../../middleware/authorize');
const { sendInternalError } = require('../../utils/sendInternalError');
const { reconcileNetSales } = require('../../services/netSalesReconciliation');

const router = express.Router();

function parseDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

function buildDateFilter(startDate, endDate) {
  if (!startDate && !endDate) return {};
  const start = startDate ? parseDateOnly(startDate) : null;
  const end = endDate ? parseDateOnly(endDate) : null;
  if ((startDate && !start) || (endDate && !end) || (start && end && start > end)) return null;

  const filter = {};
  if (start) filter.$gte = start;
  if (end) {
    const exclusiveEnd = new Date(end);
    exclusiveEnd.setUTCDate(exclusiveEnd.getUTCDate() + 1);
    filter.$lt = exclusiveEnd;
  }
  return filter;
}

const NET_SALES_RECORD_LIMIT = 20000;

// GET /api/finance/reports/net-sales-reconciliation
// Currency-separated gross invoiced sales less finalized customer credit notes. A return that
// issued a credit note is counted once, through the credit note. Net is withheld (null) for any
// currency whose ledger cannot be fully reconciled; see services/netSalesReconciliation.js.
router.get('/net-sales-reconciliation', authorize('report:view'), async (req, res) => {
  try {
    const range = readDateRange(req.query);
    const dateFilter = buildDateFilter(range.from, range.to);
    if (dateFilter === null || !Object.keys(dateFilter).length) {
      return res.status(400).json({
        error: 'startDate and/or endDate must be valid YYYY-MM-DD dates and startDate cannot follow endDate',
        code: 'FINANCIAL_REPORT_DATE_RANGE_INVALID'
      });
    }
    const limit = NET_SALES_RECORD_LIMIT + 1;
    const [invoices, creditNotes, returns] = await Promise.all([
      Invoice.find({ type: 'sale', isFinalized: true, status: { $nin: ['Cancelled', 'cancelled'] }, date: dateFilter })
        .select('type isFinalized status currency amount').limit(limit).lean(),
      // unbounded-ok: $in over this page's invoice ids
      CreditNote.find({ type: 'credit_note', partyType: 'Customer', status: 'finalized', date: dateFilter })
        .select('type partyType status invoiceId totalAmount').limit(limit).lean(),
      SalesReturn.find({ status: 'posted', postedAt: dateFilter })
        .select('status resolution creditNoteId invoiceId totalAmount').limit(limit).lean()
    ]);
    if ([invoices, creditNotes, returns].some(list => list.length > NET_SALES_RECORD_LIMIT)) {
      return res.status(422).json({
        error: `The period contains more than ${NET_SALES_RECORD_LIMIT} records of one kind. Choose a shorter period.`,
        code: 'FINANCIAL_REPORT_RANGE_TOO_LARGE'
      });
    }

    const linkedIds = [...new Set([
      ...creditNotes.map(note => note.invoiceId).filter(Boolean).map(String),
      ...returns.map(item => item.invoiceId).filter(Boolean).map(String)
    ])];
    const returnNoteIds = [...new Set(returns.map(item => item.creditNoteId).filter(Boolean).map(String))];
    const [linkedInvoices, returnCreditNotes, cumulative] = await Promise.all([
      // unbounded-ok: $in over the invoice ids of the returns and notes in this report range.
      linkedIds.length ? Invoice.find({ _id: { $in: linkedIds } }).select('type isFinalized status currency amount').lean() : [],
      returnNoteIds.length ? CreditNote.find({ _id: { $in: returnNoteIds } }).select('type partyType status invoiceId totalAmount').lean() : [],
      linkedIds.length ? CreditNote.aggregate([
        { $match: { invoiceId: { $in: linkedIds.map(id => new mongoose.Types.ObjectId(id)) }, type: 'credit_note', status: 'finalized' } },
        { $group: { _id: '$invoiceId', total: { $sum: '$totalAmount' } } }
      ]) : []
    ]);
    const cumulativeCreditsByInvoice = Object.fromEntries(cumulative.map(row => [String(row._id), row.total]));

    const result = reconcileNetSales({ invoices, creditNotes, returns, linkedInvoices, returnCreditNotes, cumulativeCreditsByInvoice });
    return res.json({
      ...result,
      period: { startDate: range.from || null, endDate: range.to || null },
      notes: [
        'Amounts stay in their own currency and are never converted or summed across currencies.',
        'Net is null where the ledger could not be fully reconciled; see issues.',
        'Document totals are used as recorded. Finance must confirm Invoice.amount and CreditNote.totalAmount share the same tax and TCS basis before this is treated as a governed KPI.'
      ],
      generatedAt: new Date().toISOString()
    });
  } catch (error) {
    return sendInternalError(error, req, res, { message: 'Unable to reconcile net sales', code: 'NET_SALES_RECONCILIATION_FAILED' });
  }
});

// GET /api/finance/reports/sales-fulfillment-reconciliation
// Read-only operational reconciliation; it deliberately does not post stock,
// payment, credit-note or accounting adjustments.
router.get('/sales-fulfillment-reconciliation', authorize('report:view'), async (req, res) => {
  try {
    const range = readDateRange(req.query);
    const dateFilter = buildDateFilter(range.from, range.to);
    if (dateFilter === null) {
      return res.status(400).json({
        error: 'startDate and endDate must be valid YYYY-MM-DD dates and startDate cannot follow endDate',
        code: 'FINANCIAL_REPORT_DATE_RANGE_INVALID'
      });
    }
    const pageValue = req.query.page === undefined ? '1' : req.query.page;
    const limitValue = req.query.limit === undefined ? '25' : req.query.limit;
    if (typeof pageValue !== 'string' || !/^[1-9]\d*$/.test(pageValue) ||
        typeof limitValue !== 'string' || !/^[1-9]\d*$/.test(limitValue)) {
      return res.status(400).json({ error: 'page and limit must be positive integers', code: 'FINANCIAL_REPORT_PAGINATION_INVALID' });
    }
    const page = Number(pageValue);
    const limit = Number(limitValue);
    if (!Number.isSafeInteger(page) || !Number.isSafeInteger(limit) || limit > 100) {
      return res.status(400).json({ error: 'limit cannot exceed 100 and page must be safe', code: 'FINANCIAL_REPORT_PAGINATION_INVALID' });
    }

    const invoiceFilter = { type: 'sale', isFinalized: true };
    if (Object.keys(dateFilter).length) invoiceFilter.date = dateFilter;
    const [invoices, total] = await Promise.all([
      Invoice.find(invoiceFilter).sort({ date: -1, createdAt: -1 })
        .skip((page - 1) * limit).limit(limit).lean(),
      Invoice.countDocuments(invoiceFilter)
    ]);
    const invoiceIds = invoices.map(invoice => invoice._id);
    if (!invoiceIds.length) {
      return res.json({
        reportBasis: 'read_only_invoice_dispatch_collection_return_reconciliation',
        data: [], total, page, limit, totalPages: Math.ceil(total / limit)
      });
    }

    // unbounded-ok: $in over the invoice ids of this page
const challans = await Challan.find({ invoiceId: { $in: invoiceIds } }).select('_id invoiceId').lean();
    const invoiceByChallan = new Map(challans.map(challan => [String(challan._id), String(challan.invoiceId)]));
    const challanIds = challans.map(challan => challan._id);
    const linkedDocumentFilter = { $or: [{ invoiceId: { $in: invoiceIds } }, { challanId: { $in: challanIds } }] };
    const [dispatches, payments, returns, creditNotes] = await Promise.all([
      // unbounded-ok: $in over this page's invoice and challan ids
      Dispatch.find(linkedDocumentFilter).lean(),
      // unbounded-ok: $in over this page's invoice ids
      Payment.find({ type: 'receive', status: 'active', 'allocations.invoiceId': { $in: invoiceIds } }).lean(),
      // unbounded-ok: $in over this page's invoice and challan ids
      SalesReturn.find({ ...linkedDocumentFilter, status: 'posted' }).lean(),
      CreditNote.find({
        invoiceId: { $in: invoiceIds }, partyType: 'Customer',
        type: 'credit_note', status: 'finalized'
      }).lean()
    ]);

    const quantityValue = value => { const number = Number(value); return Number.isFinite(number) && number > 0 ? number : 0; };
    const groupByInvoice = records => records.reduce((map, record) => {
      const id = String(record.invoiceId || invoiceByChallan.get(String(record.challanId || '')) || '');
      if (!id) return map;
      if (!map.has(id)) map.set(id, []);
      map.get(id).push(record);
      return map;
    }, new Map());
    const dispatchByInvoice = groupByInvoice(dispatches);
    const returnsByInvoice = groupByInvoice(returns);
    const creditsByInvoice = groupByInvoice(creditNotes);
    const paymentsByInvoice = new Map();
    for (const payment of payments) {
      for (const allocation of payment.allocations || []) {
        const invoiceId = String(allocation.invoiceId || '');
        if (!invoiceIds.some(id => String(id) === invoiceId)) continue;
        const amount = Number(allocation.amountAllocated ?? allocation.amountApplied ?? 0);
        if (!Number.isFinite(amount) || amount < 0) continue;
        paymentsByInvoice.set(invoiceId, (paymentsByInvoice.get(invoiceId) || 0) + amount);
      }
    }

    const data = invoices.map(invoice => {
      const id = String(invoice._id);
      const invoiceDispatches = dispatchByInvoice.get(id) || [];
      const invoiceReturns = returnsByInvoice.get(id) || [];
      const invoiceCredits = creditsByInvoice.get(id) || [];
      const invoiceQuantity = (invoice.items || []).reduce((sum, item) => sum + quantityValue(item.qty) + quantityValue(item.freeQty), 0);
      const dispatchedQuantity = invoiceDispatches.reduce((sum, dispatch) =>
        sum + (dispatch.items || []).reduce((itemSum, item) => itemSum + quantityValue(item.qty), 0), 0);
      const deliveredQuantity = invoiceDispatches.filter(dispatch => dispatch.status === 'delivered').reduce((sum, dispatch) =>
        sum + (dispatch.items || []).reduce((itemSum, item) => itemSum + Math.max(0, Number(item.qty || 0)), 0), 0);
      const returnedQuantity = invoiceReturns.reduce((sum, saleReturn) =>
        sum + (saleReturn.items || []).reduce((itemSum, item) => itemSum + Math.max(0, Number(item.qty || 0)), 0), 0);
      const saleableReturnedQuantity = invoiceReturns.reduce((sum, saleReturn) =>
        sum + (saleReturn.items || []).filter(item => item.condition === 'saleable' && item.qcDisposition === 'approved')
          .reduce((itemSum, item) => itemSum + Math.max(0, Number(item.qty || 0)), 0), 0);
      const unapprovedReturnQuantity = Math.max(0, returnedQuantity - saleableReturnedQuantity);
      const creditAmount = invoiceCredits.reduce((sum, note) => sum + quantityValue(note.totalAmount), 0);
      const amount = Math.max(0, Number(invoice.amount || 0));
      const recordedPaid = Math.max(0, Number(invoice.amountPaid || 0));
      const allocatedPaid = Number((paymentsByInvoice.get(id) || 0).toFixed(2));
      const collectionComparable = (invoice.currency || 'INR') === 'INR';
      const collectionVariance = collectionComparable ? Number((recordedPaid - allocatedPaid).toFixed(2)) : null;
      const flags = [];
      if (!collectionComparable) flags.push('payment_currency_not_confirmed');
      else if (Math.abs(collectionVariance) > 0.01) flags.push('payment_allocation_mismatch');
      if (dispatchedQuantity + 1e-9 < invoiceQuantity) flags.push('invoice_quantity_not_fully_dispatched');
      if (deliveredQuantity + 1e-9 < dispatchedQuantity) flags.push('dispatch_not_fully_delivered');
      if (unapprovedReturnQuantity > 0) flags.push('returned_quantity_not_quality_approved');
      if (creditAmount > amount + 0.01) flags.push('credit_notes_exceed_invoice_amount');
      const missingBatchLines = invoiceDispatches.reduce((sum, dispatch) =>
        sum + (dispatch.items || []).filter(item => !String(item.batchNo || '').trim()).length, 0);
      if (missingBatchLines > 0) flags.push('dispatch_batch_reference_missing');

      return {
        invoiceId: id,
        invoiceNo: invoice.invoiceNo,
        customerId: invoice.customerId || null,
        customerName: invoice.customerName || '',
        invoiceDate: invoice.date,
        currency: invoice.currency || 'INR',
        invoiceAmount: Number(amount.toFixed(2)),
        invoiceQuantity: Number(invoiceQuantity.toFixed(4)),
        dispatchCount: invoiceDispatches.length,
        dispatchedQuantity: Number(dispatchedQuantity.toFixed(4)),
        deliveredQuantity: Number(deliveredQuantity.toFixed(4)),
        returnedQuantity: Number(returnedQuantity.toFixed(4)),
        qualityApprovedSaleableReturnQuantity: Number(saleableReturnedQuantity.toFixed(4)),
        returnAwaitingOrFailingQualityQuantity: Number(unapprovedReturnQuantity.toFixed(4)),
        finalizedCreditNoteAmount: Number(creditAmount.toFixed(2)),
        invoiceRecordedPaid: Number(recordedPaid.toFixed(2)),
        activePaymentAllocations: allocatedPaid,
        paymentAllocationVariance: collectionVariance,
        balanceAfterCreditsAndRecordedPayments: Number((amount - creditAmount - recordedPaid).toFixed(2)),
        missingDispatchBatchLineCount: missingBatchLines,
        flags
      };
    });

    res.json({
      reportBasis: 'read_only_invoice_dispatch_collection_return_reconciliation',
      period: { startDate: range.from || null, endDate: range.to || null },
      data, total, page, limit, totalPages: Math.ceil(total / limit),
      limitations: [
        'This report highlights differences; it does not post inventory, payment, refund, credit-note or general-ledger adjustments.',
        'Invoice quantities and dispatch quantities are compared using their recorded item quantities; pack/unit conversions must be verified where the source documents use different units.',
        'Payment allocation variance compares invoice.amountPaid with active payment allocations and must be reconciled before any accounting correction.',
        'A return is treated as saleable only when its condition is saleable and its QC disposition is approved.'
      ]
    });
  } catch (error) {
    sendInternalError(error, req, res, { message: 'Unable to build sales fulfillment reconciliation' });
  }
});

module.exports = router;

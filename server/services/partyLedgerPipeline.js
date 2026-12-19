const mongoose = require('mongoose');
const { getFirmId } = require('../utils/tenantContext');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const CreditNote = require('../models/CreditNote');

// The statement is a union of three collections sorted by (date, documentType,
// id). Reading them separately and sorting in Node was the unbounded read: a
// vendor with five years of purchases pulled every invoice, payment and note
// into the process to return one page. The pipeline below does the filtering,
// ordering and summing in the database and returns only the rows the page needs.
//
// The money rules are duplicated here and in partyLedgerService.js on purpose.
// That service stays the executable specification: it is pure, it is covered by
// __tests__/partyLedgerCharacterisation.test.js, and
// __tests__/partyLedgerPipelineParity.test.js runs both over the same documents
// and fails on any difference. When the pipeline is trusted, the JS rules can be
// deleted; until then the parity test is what keeps them honest.

const money = value => {
  const amount = Number(value);
  return Number.isFinite(amount) ? Number(amount.toFixed(2)) : 0;
};

const CANCELLED_INVOICE_STATUSES = ['cancelled', 'Cancelled'];
const NOTE_TYPES = ['credit_note', 'debit_note'];
const PAYMENT_TYPES = ['receive', 'make'];

// $unionWith runs a raw pipeline, so the tenant plugin that scopes the outer
// aggregate does not touch it. Every unioned collection has to be scoped here.
function unionStage(Model, stages) {
  const firmId = getFirmId();
  const scoped = firmId
    ? [{ $match: { firmId: new mongoose.Types.ObjectId(String(firmId)) } }, ...stages]
    : stages;
  return { $unionWith: { coll: Model.collection.name, pipeline: scoped } };
}

const textOr = (field, fallback) => ({
  $cond: [{ $gt: [{ $strLenCP: { $ifNull: [field, ''] } }, 0] }, field, fallback],
});

const signed = (amountExpression, sign) => ({ $multiply: [{ $ifNull: [amountExpression, 0] }, sign] });

function eventStages({ partyType, partyId, includeCash }) {
  const customer = partyType === 'Customer';
  const id = { $toString: '$_id' };

  const invoiceMatch = {
    [customer ? 'customerId' : 'vendorId']: partyId,
    type: customer ? 'sale' : 'purchase',
    isFinalized: true,
    status: { $nin: CANCELLED_INVOICE_STATUSES },
    ...(includeCash ? {} : { mode: { $ne: 'cash' } }),
  };

  // The JS specification resolves a note's invoice against the invoice list it
  // was given, which is filtered by party, type and finalisation only - not by
  // mode or status. Inheriting the mode filter here would hide a note that sits
  // on a cash invoice from the cash-exclusion rule, which is the rule's whole job.
  const linkedInvoiceMatch = {
    [customer ? 'customerId' : 'vendorId']: partyId,
    type: customer ? 'sale' : 'purchase',
    isFinalized: true,
  };
  const firmId = getFirmId();
  if (firmId) linkedInvoiceMatch.firmId = new mongoose.Types.ObjectId(String(firmId));

  const paymentMatch = {
    partyType,
    partyId,
    type: { $in: PAYMENT_TYPES },
    status: { $ne: 'reversed' },
    ...(includeCash ? {} : { mode: { $ne: 'cash' } }),
  };

  return [
    { $match: invoiceMatch },
    {
      $project: {
        _id: 0,
        id,
        date: 1,
        documentType: customer ? 'Sales Invoice' : 'Purchase Invoice',
        documentNo: { $ifNull: ['$invoiceNo', ''] },
        sourceType: 'invoice',
        linkedInvoiceNo: '',
        signedAmount: signed(customer ? '$amount' : { $ifNull: ['$nettTotal', '$amount'] }, 1),
      },
    },
    unionStage(Payment, [
      { $match: paymentMatch },
      {
        $project: {
          _id: 0,
          id,
          date: 1,
          documentType: 'Payment',
          documentNo: textOr('$referenceNo', id),
          sourceType: 'payment',
          linkedInvoiceNo: '',
          signedAmount: signed('$amount', customer ? { $cond: [{ $eq: ['$type', 'receive'] }, -1, 1] } : { $cond: [{ $eq: ['$type', 'make'] }, -1, 1] }),
        },
      },
    ]),
    unionStage(CreditNote, [
      { $match: { partyType, partyId, status: 'finalized', type: { $in: NOTE_TYPES } } },
      {
        $lookup: {
          from: Invoice.collection.name,
          localField: 'invoiceId',
          foreignField: '_id',
          as: 'linkedInvoice',
          pipeline: [{ $match: linkedInvoiceMatch }, { $project: { invoiceNo: 1, mode: 1 } }],
        },
      },
      { $unwind: { path: '$linkedInvoice', preserveNullAndEmptyArrays: true } },
      // A note against a cash invoice is hidden with the invoice when the caller
      // cannot see cash, exactly as the JS rule does.
      ...(includeCash || !customer
        ? []
        : [{ $match: { 'linkedInvoice.mode': { $ne: 'cash' } } }]),
      {
        $project: {
          _id: 0,
          id,
          date: 1,
          documentType: { $cond: [{ $eq: ['$type', 'credit_note'] }, 'Credit Note', 'Debit Note'] },
          documentNo: { $ifNull: ['$noteNo', ''] },
          sourceType: { $cond: [{ $eq: ['$type', 'credit_note'] }, 'credit-note', 'debit-note'] },
          linkedInvoiceNo: { $ifNull: ['$linkedInvoice.invoiceNo', ''] },
          signedAmount: signed('$totalAmount', { $cond: [{ $eq: ['$type', 'credit_note'] }, -1, 1] }),
        },
      },
    ]),
    { $match: { date: { $ne: null } } },
  ];
}

const SORT = { date: 1, documentType: 1, id: 1 };

function periodMatch(from, to) {
  const range = {};
  if (from) range.$gte = from;
  if (to) range.$lte = to;
  return Object.keys(range).length ? { date: range } : {};
}

async function loadPartyLedger({ partyType, partyId, from = null, to = null, page = 1, limit = 50, includeCash = true }) {
  const safePage = Math.max(1, Number.isInteger(page) ? page : 1);
  const safeLimit = Math.min(100, Math.max(1, Number.isInteger(limit) ? limit : 50));
  const base = eventStages({ partyType, partyId, includeCash });
  const id = new mongoose.Types.ObjectId(String(partyId));

  const summaryStages = [
    ...base,
    { $match: periodMatch(from, to) },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        debit: { $sum: { $cond: [{ $gt: ['$signedAmount', 0] }, '$signedAmount', 0] } },
        credit: { $sum: { $cond: [{ $lt: ['$signedAmount', 0] }, { $multiply: ['$signedAmount', -1] }, 0] } },
      },
    },
  ];

  // Everything before the page, still ordered by the statement's own key. Bounded
  // by page depth rather than by how long the party has been a customer.
  const pageStages = [
    ...base,
    { $match: periodMatch(from, to) },
    { $sort: SORT },
    { $limit: safePage * safeLimit },
  ];

  const openingStages = from
    ? [...base, { $match: { date: { $lt: from } } }, { $group: { _id: null, opening: { $sum: '$signedAmount' } } }]
    : null;

  const [summaryRows, pageRows, openingRows] = await Promise.all([
    Invoice.aggregate(summaryStages),
    Invoice.aggregate(pageStages),
    openingStages ? Invoice.aggregate(openingStages) : Promise.resolve([]),
  ]);

  const summary = summaryRows[0] || { total: 0, debit: 0, credit: 0 };
  const openingBalance = money(openingRows[0]?.opening || 0);
  let runningBalance = openingBalance;
  const entries = pageRows.map(row => {
    const debit = row.signedAmount > 0 ? money(row.signedAmount) : 0;
    const credit = row.signedAmount < 0 ? money(-row.signedAmount) : 0;
    runningBalance = money(runningBalance + money(row.signedAmount));
    return {
      id: row.id,
      date: row.date,
      documentType: row.documentType,
      documentNo: row.documentNo,
      sourceType: row.sourceType,
      linkedInvoiceNo: row.linkedInvoiceNo,
      debit,
      credit,
      balance: runningBalance,
    };
  });

  const periodDebit = money(summary.debit);
  const periodCredit = money(summary.credit);
  return {
    partyType,
    partyId: String(id),
    openingBalance,
    periodDebit,
    periodCredit,
    closingBalance: money(openingBalance + periodDebit - periodCredit),
    total: summary.total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.ceil(summary.total / safeLimit),
    entries: entries.slice((safePage - 1) * safeLimit, safePage * safeLimit),
  };
}

module.exports = { loadPartyLedger, eventStages };

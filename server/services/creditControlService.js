const Invoice = require('../models/Invoice');
const Decision = require('../models/Decision');
const { money, getSalesPolicy } = require('./salesPricingService');
const { creditControlMode } = require('../utils/featureFlags');
const { BusinessError } = require('../utils/httpErrors');

const DAY_MS = 24 * 60 * 60 * 1000;
const amountFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

/**
 * Why a dispatch was held. The code is what a screen branches on; the message is what a
 * person reads, in the words the shop uses rather than the words the schema uses.
 */
const REASONS = {
  CREDIT_LIMIT_EXCEEDED: 'CREDIT_LIMIT_EXCEEDED',
  LICENCE_EXPIRED: 'LICENCE_EXPIRED',
  PARTY_ON_HOLD: 'PARTY_ON_HOLD',
  OVERDUE_BEYOND_TERMS: 'OVERDUE_BEYOND_TERMS',
  ORDER_AWAITING_APPROVAL: 'ORDER_AWAITING_APPROVAL',
};

function rupees(value) {
  return `₹${amountFormat.format(money(value))}`;
}

function daysBetween(from, to) {
  return Math.max(0, Math.floor((to.getTime() - from.getTime()) / DAY_MS));
}

/**
 * One row per party, not one row per invoice: a party with years of invoices must not
 * turn a dispatch check into a full collection read.
 */
async function openBalance(customer, now) {
  const [summary] = await Invoice.aggregate([
    {
      $match: {
        type: 'sale',
        customerId: customer._id,
        isFinalized: true,
        status: { $nin: ['paid', 'cancelled', 'Cancelled'] },
      },
    },
    {
      $project: {
        open: { $subtract: [{ $ifNull: ['$amount', 0] }, { $ifNull: ['$amountPaid', 0] }] },
        dueDate: 1,
      },
    },
    { $match: { open: { $gt: 0 } } },
    {
      $group: {
        _id: null,
        outstanding: { $sum: '$open' },
        overdue: {
          $sum: {
            $cond: [{ $and: [{ $ne: ['$dueDate', null] }, { $lte: ['$dueDate', now] }] }, '$open', 0],
          },
        },
        oldestDue: {
          $min: {
            $cond: [{ $and: [{ $ne: ['$dueDate', null] }, { $lte: ['$dueDate', now] }] }, '$dueDate', null],
          },
        },
      },
    },
  ]);

  const outstanding = money(summary?.outstanding || 0);
  const overdue = money(summary?.overdue || 0);
  const oldestDue = summary?.oldestDue ? new Date(summary.oldestDue) : null;
  return { outstanding, overdue, oldestDue, overdueDays: oldestDue ? daysBetween(oldestDue, now) : 0 };
}

function licenceState(customer, now) {
  const expiryDate = customer.drugLicenseExpiry ? new Date(customer.drugLicenseExpiry) : null;
  if (!expiryDate) {
    return { number: customer.drugLicenseNo || '', expiryDate: null, expired: false, daysToExpiry: null };
  }
  return {
    number: customer.drugLicenseNo || '',
    expiryDate,
    expired: expiryDate <= now,
    daysToExpiry: Math.ceil((expiryDate.getTime() - now.getTime()) / DAY_MS),
  };
}

function holdState(customer) {
  return {
    onHold: customer.creditRiskStatus === 'on_hold' || customer.customerLifecycleStatus === 'blocked',
    creditRiskStatus: customer.creditRiskStatus || '',
    lifecycle: customer.customerLifecycleStatus || '',
  };
}

/**
 * Everything a party has to answer for before stock leaves the warehouse. Reads only;
 * the decision to hold a dispatch belongs to assessDispatch.
 */
async function evaluate({ customer, amount = 0, policy = null, now = new Date() }) {
  if (!customer) throw new Error('A customer is required to evaluate credit');
  const terms = policy || await getSalesPolicy();
  const balance = await openBalance(customer, now);
  const limit = money(Number(customer.creditLimit || 0));
  const requested = money(Number(amount) || 0);
  const projected = money(balance.outstanding + requested);
  const licence = licenceState(customer, now);
  const hold = holdState(customer);
  const overdueAllowedDays = Number(terms.blockOverdueDays || 0);
  const partyName = customer.company || customer.name || 'This party';

  const credit = {
    limit,
    outstanding: balance.outstanding,
    requested,
    projected,
    available: limit > 0 ? money(Math.max(0, limit - balance.outstanding)) : null,
    exceeded: limit > 0 && projected > limit,
  };

  const reasons = [];
  if (credit.exceeded) {
    reasons.push({
      code: REASONS.CREDIT_LIMIT_EXCEEDED,
      message: `${partyName} owes ${rupees(balance.outstanding)} of a ${rupees(limit)} limit. This dispatch of ${rupees(requested)} takes it to ${rupees(projected)}.`,
      detail: { limit, outstanding: balance.outstanding, requested, projected },
    });
  }
  if (licence.expired) {
    reasons.push({
      code: REASONS.LICENCE_EXPIRED,
      message: `The drug licence of ${partyName}${licence.number ? ` (${licence.number})` : ''} expired on ${licence.expiryDate.toISOString().slice(0, 10)}.`,
      detail: { licenceNo: licence.number, expiryDate: licence.expiryDate },
    });
  }
  if (hold.onHold) {
    reasons.push({
      code: REASONS.PARTY_ON_HOLD,
      message: `${partyName} is on hold.`,
      detail: { creditRiskStatus: hold.creditRiskStatus, lifecycle: hold.lifecycle },
    });
  }
  if (overdueAllowedDays > 0 && balance.overdue > 0 && balance.overdueDays > overdueAllowedDays) {
    reasons.push({
      code: REASONS.OVERDUE_BEYOND_TERMS,
      message: `${rupees(balance.overdue)} has been overdue for ${balance.overdueDays} days, more than the ${overdueAllowedDays} days allowed.`,
      detail: { overdue: balance.overdue, overdueDays: balance.overdueDays, allowedDays: overdueAllowedDays, oldestDue: balance.oldestDue },
    });
  }

  return {
    party: { id: String(customer._id), name: partyName },
    credit,
    licence,
    hold,
    balance,
    reasons,
    blocked: reasons.length > 0,
    evaluatedAt: now,
  };
}


/** The order-side reason, so a dispatch and a release request describe it the same way. */
function approvalReason(order) {
  if (!order || !['pending_approval', 'rejected'].includes(order.approvalStatus)) return null;
  const label = order.orderNo ? `Order ${order.orderNo}` : 'This order';
  const state = order.approvalStatus === 'rejected' ? 'was rejected' : 'is waiting for approval';
  return {
    code: REASONS.ORDER_AWAITING_APPROVAL,
    message: `${label} ${state}.`,
    detail: { orderId: String(order._id), approvalStatus: order.approvalStatus },
  };
}

/**
 * A release is an approved Decision of type credit_release raised against the order. It
 * names the amount it covers, so a bigger dispatch needs a new decision.
 */
async function findRelease({ orderId, amount = 0, now = new Date() }) {
  if (!orderId) return null;
  const decision = await Decision.findOne({
    type: 'credit_release',
    subjectModel: 'Order',
    subjectId: orderId,
    status: { $in: ['approved', 'auto_approved'] },
  }).sort({ decidedAt: -1 }).lean();
  if (!decision) return null;

  const expiresAt = decision.evidence?.expiresAt ? new Date(decision.evidence.expiresAt) : null;
  if (expiresAt && expiresAt <= now) return null;

  const coversAll = decision.evidence?.coversAll === true;
  if (!coversAll && money(decision.amount) < money(amount)) return null;
  return decision;
}

/**
 * The gate a Sale Challan passes before it is written. 'off' leaves today's behaviour
 * untouched, 'warn' records what the assessment found on the document, and 'block'
 * refuses the dispatch until a release exists.
 */
async function assessDispatch({ customer, order = null, amount = 0, policy = null, now = new Date() }) {
  const mode = creditControlMode();
  if (mode === 'off') return { mode, blocked: false, reasons: [], release: null, record: null };

  const evaluation = await evaluate({ customer, amount, policy, now });
  const reasons = [...evaluation.reasons];

  const orderReason = approvalReason(order);
  if (orderReason) reasons.unshift(orderReason);

  const release = reasons.length ? await findRelease({ orderId: order?._id, amount, now }) : null;
  const record = {
    mode,
    assessedAt: now,
    reasons,
    credit: evaluation.credit,
    licence: evaluation.licence,
    hold: evaluation.hold,
    balance: evaluation.balance,
    releasedByDecisionId: release ? release._id : null,
  };

  return {
    mode,
    blocked: mode === 'block' && reasons.length > 0 && !release,
    reasons,
    release,
    record,
  };
}

function blockedError(reasons) {
  return new BusinessError(reasons[0]?.message || 'This dispatch is on hold.', {
    status: 409,
    code: 'CREDIT_BLOCKED',
    extra: { reasons },
  });
}

/** Throws the 409 a route can pass straight to the client, or returns the assessment. */
async function assertDispatchAllowed(args) {
  const result = await assessDispatch(args);
  if (result.blocked) throw blockedError(result.reasons);
  return result;
}

module.exports = {
  REASONS,
  approvalReason,
  evaluate,
  findRelease,
  assessDispatch,
  assertDispatchAllowed,
  blockedError,
  rupees,
};

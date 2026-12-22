const { BusinessError } = require('../utils/httpErrors');
const { logAction } = require('../utils/auditLogger');
const logger = require('../utils/logger');
const { threeWayMatchMode } = require('../utils/featureFlags');

/**
 * The three-way match: what the supplier's invoice says was supplied, against what
 * the purchase order asked for and what the gate actually accepted.
 *
 * It runs only when the invoice names its receipt (`grnId` or `grnNo`). An invoice
 * that does not is left alone — plenty of purchases are billed straight from a
 * delivery note, and a control that fires on documents it cannot see is a control
 * people turn off.
 *
 * THREE_WAY_MATCH_MODE decides what a disagreement does: `block` refuses the bill (the
 * original behaviour), `warn` records the codes in the log and the audit trail and posts
 * the bill, and `off` does not read the receipt at all. See utils/featureFlags.js.
 *
 * Quantities are compared in the item's own unit. Unit conversion (kg against box)
 * is M1 work; until it lands, a line billed in a different unit from the receipt
 * will read as a mismatch, which is the safe direction.
 */

const DEFAULT_RATE_TOLERANCE_PCT = 2;

function rateTolerancePct() {
  const configured = Number(process.env.THREE_WAY_RATE_TOLERANCE_PCT);
  return Number.isFinite(configured) && configured >= 0 ? configured : DEFAULT_RATE_TOLERANCE_PCT;
}

function lineKey(line = {}) {
  if (line.rawMaterialId) return `rm:${String(line.rawMaterialId)}`;
  if (line.productId) return `pr:${String(line.productId)}`;
  return `name:${String(line.name || '').trim().toLowerCase()}`;
}

function money(value) {
  return Number(value || 0).toFixed(2);
}

/**
 * Pure. Returns the reasons the three documents disagree, in the order a person
 * reading the invoice would meet them.
 *
 * @param {object} input
 * @param {Array} input.items            invoice lines: `qty`, `rate`, an id or a name
 * @param {Array} input.grnItems         receipt lines: `qtyAccepted`
 * @param {Array} input.poItems          order lines: `unitPrice`
 * @param {object} input.invoicedQty     quantity already billed per line key
 * @param {number} input.tolerancePct    how far above the ordered rate a bill may go
 */
function matchLines({
  items = [],
  grnItems = [],
  poItems = [],
  invoicedQty = {},
  tolerancePct = DEFAULT_RATE_TOLERANCE_PCT,
} = {}) {
  const problems = [];

  const acceptedByKey = new Map();
  for (const grnItem of grnItems) {
    const key = lineKey(grnItem);
    acceptedByKey.set(key, (acceptedByKey.get(key) || 0) + Number(grnItem.qtyAccepted || 0));
  }

  const orderedRateByKey = new Map();
  for (const poItem of poItems) {
    const key = lineKey(poItem);
    if (!orderedRateByKey.has(key)) orderedRateByKey.set(key, Number(poItem.unitPrice || 0));
  }

  for (const item of items) {
    const key = lineKey(item);
    const name = item.name || 'this line';

    const accepted = acceptedByKey.get(key);
    if (accepted === undefined) {
      problems.push({
        code: 'THREE_WAY_MATCH_UNMATCHED_LINE',
        message: `"${name}" is not on the receipt this invoice names.`,
      });
      continue;
    }

    const billedBefore = Number(invoicedQty[key] || 0);
    const billedNow = Number(item.qty || 0);
    if (billedBefore + billedNow > accepted + 1e-9) {
      problems.push({
        code: 'THREE_WAY_MATCH_QTY_EXCEEDED',
        message: `"${name}": this invoice bills ${billedNow}, and ${billedBefore} of the ${accepted} accepted at the gate ${billedBefore === 0 ? 'is' : 'are'} already invoiced — ${billedBefore + billedNow} in total.`,
      });
    }

    const orderedRate = orderedRateByKey.get(key);
    if (orderedRate !== undefined && orderedRate > 0) {
      const ceiling = orderedRate * (1 + tolerancePct / 100);
      if (Number(item.rate || 0) > ceiling + 1e-9) {
        problems.push({
          code: 'THREE_WAY_MATCH_RATE_EXCEEDED',
          message: `"${name}" is billed at ₹${money(item.rate)} against ₹${money(orderedRate)} on the order, more than ${tolerancePct}% above it.`,
        });
      }
    }
  }

  return problems;
}

function summarise(problems) {
  const shown = problems.slice(0, 3).map(problem => problem.message);
  const rest = problems.length - shown.length;
  return rest > 0 ? `${shown.join(' ')} And ${rest} more line${rest === 1 ? '' : 's'}.` : shown.join(' ');
}

async function checkAgainstReceipt(invoice, session) {
  const grnNo = String(invoice.grnNo || '').trim();
  if (!invoice.grnId && !grnNo) return { grn: null };

  const GoodsReceivedNote = require('../models/GoodsReceivedNote');
  const PurchaseOrder = require('../models/PurchaseOrder');
  const Invoice = require('../models/Invoice');

  const grnQuery = invoice.grnId ? { _id: invoice.grnId } : { grnNo };
  const grn = await (session ? GoodsReceivedNote.findOne(grnQuery).session(session) : GoodsReceivedNote.findOne(grnQuery));
  if (!grn) {
    throw new BusinessError(
      `GRN "${grnNo || invoice.grnId}" was not found, so this invoice cannot be matched against a receipt.`,
      { code: 'GRN_NOT_FOUND' },
    );
  }

  if (grn.status !== 'verified') {
    throw new BusinessError(
      `GRN ${grn.grnNo} is ${String(grn.status || '').replace(/_/g, ' ')}, so the quantities it accepted are not final yet.`,
      { code: 'GRN_NOT_VERIFIED' },
    );
  }

  if (invoice.vendorId && String(grn.vendorId) !== String(invoice.vendorId)) {
    throw new BusinessError(
      `GRN ${grn.grnNo} was received from ${grn.vendorName}, not from this invoice's supplier.`,
      { code: 'GRN_VENDOR_MISMATCH' },
    );
  }

  if (invoice.poId && grn.poId && String(invoice.poId) !== String(grn.poId)) {
    throw new BusinessError(
      `This invoice names order ${invoice.poNo || invoice.poId}, but GRN ${grn.grnNo} was received against ${grn.poNo}.`,
      { code: 'GRN_ORDER_MISMATCH' },
    );
  }

  const po = grn.poId
    ? await (session ? PurchaseOrder.findById(grn.poId).session(session) : PurchaseOrder.findById(grn.poId))
    : null;

  const priorQuery = {
    type: 'purchase',
    isFinalized: true,
    _id: { $ne: invoice._id },
    $or: [{ grnId: grn._id }, ...(grnNo ? [{ grnNo }] : [])],
  };
  const priorInvoices = await (session ? Invoice.find(priorQuery).session(session) : Invoice.find(priorQuery))
    .select('items')
    .lean();

  const invoicedQty = {};
  for (const prior of priorInvoices) {
    for (const item of prior.items || []) {
      const key = lineKey(item);
      invoicedQty[key] = (invoicedQty[key] || 0) + Number(item.qty || 0);
    }
  }

  const problems = matchLines({
    items: invoice.items || [],
    grnItems: grn.items || [],
    poItems: po ? po.items || [] : [],
    invoicedQty,
    tolerancePct: rateTolerancePct(),
  });

  if (problems.length > 0) {
    const error = new BusinessError(
      `This invoice does not match GRN ${grn.grnNo}. ${summarise(problems)}`,
      { code: problems[0].code },
    );
    error.details = problems;
    throw error;
  }

  return { grn, po };
}

function problemsOf(error) {
  return Array.isArray(error.details) && error.details.length > 0
    ? error.details
    : [{ code: error.code, message: error.message }];
}

/**
 * The record warn mode leaves behind. Codes and document numbers only: the invoice text
 * can carry a supplier name, and a log line or an audit entry is not where that belongs.
 */
async function recordMismatch(invoice, error) {
  const codes = problemsOf(error).map(problem => problem.code).filter(Boolean);
  const reference = {
    invoiceId: invoice._id ? String(invoice._id) : null,
    invoiceNo: invoice.invoiceNo || null,
    grnNo: invoice.grnNo || (invoice.grnId ? String(invoice.grnId) : null),
    codes,
  };
  logger.warn('three-way match mismatch, invoice allowed through', reference);
  await logAction({
    action: 'THREE_WAY_MATCH_WARNED',
    description: `Purchase invoice ${reference.invoiceNo || reference.invoiceId} did not match its receipt: ${codes.join(', ')}`,
    details: reference,
  });
}

/**
 * Runs the check in the mode the deployment chose. Block is the original behaviour: the
 * first disagreement throws with the code the routes report. Warn records the same
 * disagreement and returns it, so the bill is posted. Off does not read the receipt at
 * all.
 */
async function assertPurchaseInvoiceMatchesGRN(invoice, session) {
  const mode = threeWayMatchMode();
  if (mode === 'off') return { grn: null, po: null, mode, problems: [] };

  try {
    return { ...(await checkAgainstReceipt(invoice, session)), mode, problems: [] };
  } catch (error) {
    if (mode !== 'warn' || !(error instanceof BusinessError)) throw error;
    await recordMismatch(invoice, error);
    return { grn: null, po: null, mode, problems: problemsOf(error) };
  }
}

module.exports = {
  DEFAULT_RATE_TOLERANCE_PCT,
  assertPurchaseInvoiceMatchesGRN,
  lineKey,
  matchLines,
  rateTolerancePct,
};

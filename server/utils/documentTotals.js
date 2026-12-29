/**
 * Shared utility for calculating line-item totals, GST breakdowns, and document grand total.
 */

function calculateItemTotals(items = [], isInterstate = false) {
  let totalBaseAmount = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;
  let totalPcs = 0;

  const processedItems = items.map((item) => {
    const qty = Number(item.qty || item.boxes || item.quantity || 0);
    const packing = Number(item.packing || 1);
    const rate = Number(item.rate || item.unitPrice || 0);
    const discount = Number(item.discount || 0);
    const gstRate = Number(item.gstRate || item.gstPercentage || 18);

    const pcs = qty * packing;
    const grossAmount = pcs * rate;
    const discountAmount = (grossAmount * discount) / 100;
    const taxableAmount = grossAmount - discountAmount;

    let cgstRate;
    let sgstRate;
    let igstRate;
    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;

    if (isInterstate) {
      igstRate = gstRate;
      igstAmount = (taxableAmount * igstRate) / 100;
    } else {
      cgstRate = gstRate / 2;
      sgstRate = gstRate / 2;
      cgstAmount = (taxableAmount * cgstRate) / 100;
      sgstAmount = (taxableAmount * sgstRate) / 100;
    }

    const itemTotal = taxableAmount + cgstAmount + sgstAmount + igstAmount;

    totalBaseAmount += taxableAmount;
    totalCgst += cgstAmount;
    totalSgst += sgstAmount;
    totalIgst += igstAmount;
    totalPcs += pcs;

    return {
      ...item,
      qty,
      packing,
      pcs,
      rate,
      discount,
      gstRate,
      taxableAmount: Number(taxableAmount.toFixed(2)),
      cgstAmount: Number(cgstAmount.toFixed(2)),
      sgstAmount: Number(sgstAmount.toFixed(2)),
      igstAmount: Number(igstAmount.toFixed(2)),
      totalAmount: Number(itemTotal.toFixed(2))
    };
  });

  const rawGrandTotal = totalBaseAmount + totalCgst + totalSgst + totalIgst;
  const roundedGrandTotal = Math.round(rawGrandTotal);
  const roundOff = Number((roundedGrandTotal - rawGrandTotal).toFixed(2));

  return {
    items: processedItems,
    totalPcs,
    baseAmount: Number(totalBaseAmount.toFixed(2)),
    cgst: Number(totalCgst.toFixed(2)),
    sgst: Number(totalSgst.toFixed(2)),
    igst: Number(totalIgst.toFixed(2)),
    roundOff,
    grandTotal: roundedGrandTotal
  };
}


/**
 * The document totals engine.
 *
 * Two calculators decide what a document is worth today: the one above, which splits
 * CGST/SGST per line, and `services/invoiceService.calculateInvoiceTotals`, which sums the
 * tax first and splits the document total once. They disagree in the paisa on some baskets,
 * and nothing in the repository says which is right - that is decision D-A in
 * docs/TOTALS_DESIGN.md.
 *
 * So this engine reproduces both, side by side, and picks neither:
 *
 *   mode: 'line'      each line's tax is computed and the halves accumulated per line
 *   mode: 'document'  the tax is summed across the document, then split once
 *
 * With the same inputs, 'line' returns the numbers the utility above returns and 'document'
 * returns the numbers the invoice service returns; documentTotalsGolden.test.js holds both
 * to that. Nothing calls the engine yet - H3b wires it in shadow.
 */

const SUPPLY_INTRA = 'intra';
const SUPPLY_INTER = 'inter';
const MODE_LINE = 'line';
const MODE_DOCUMENT = 'document';

// Each flavour keeps its own rounding on purpose: this engine is here to reproduce what the
// two calculators write today, so that the difference the accountant is asked about is the
// only difference. Imposing one rounding is what D-A decides, not what this task does.
const { documentTotalsMode } = require('./featureFlags');

const roundPaise = value => Number(Number(value).toFixed(2));

function numberOr(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function calculateDocumentTotals({
  items = [],
  supplyType = SUPPLY_INTRA,
  mode = MODE_LINE,
  applyLineDiscount = true,
  defaultGstRate = 18,
} = {}) {
  const interstate = String(supplyType).toLowerCase() === SUPPLY_INTER;
  if (mode !== MODE_LINE && mode !== MODE_DOCUMENT) {
    throw Object.assign(new Error(`Unknown totals mode: ${mode}`), { code: 'TOTALS_MODE_INVALID' });
  }

  let base = 0;
  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  let tax = 0;
  let pcs = 0;

  const lines = items.map(item => {
    const qty = numberOr(item.qty ?? item.boxes ?? item.quantity, 0);
    const packing = numberOr(item.packing, 1) || 1;
    const rate = numberOr(item.rate ?? item.unitPrice, 0);
    const discount = applyLineDiscount ? numberOr(item.discount, 0) : 0;
    const gstRate = numberOr(item.gstRate ?? item.gstPercentage, defaultGstRate);

    const linePcs = qty * packing;
    const gross = linePcs * rate;
    const taxable = gross - (gross * discount) / 100;
    const lineTax = (taxable * gstRate) / 100;

    pcs += linePcs;
    base += taxable;
    tax += lineTax;

    if (mode === MODE_LINE) {
      if (interstate) igst += lineTax;
      else { cgst += lineTax / 2; sgst += lineTax / 2; }
    }

    const half = roundPaise(lineTax / 2);
    return {
      ...item,
      qty,
      boxes: qty,
      packing,
      pcs: linePcs,
      rate,
      discount,
      gstRate,
      taxableAmount: roundPaise(taxable),
      cgstAmount: interstate ? 0 : half,
      sgstAmount: interstate ? 0 : half,
      igstAmount: interstate ? roundPaise(lineTax) : 0,
      totalAmount: roundPaise(taxable + lineTax),
      amount: roundPaise(taxable + lineTax),
    };
  });

  const baseAmount = roundPaise(base);
  let documentCgst;
  let documentSgst;
  let documentIgst;

  if (mode === MODE_LINE) {
    documentCgst = roundPaise(cgst);
    documentSgst = roundPaise(sgst);
    documentIgst = roundPaise(igst);
  } else {
    documentCgst = interstate ? 0 : roundPaise(tax / 2);
    documentSgst = interstate ? 0 : roundPaise(tax / 2);
    documentIgst = interstate ? roundPaise(tax) : 0;
  }

  // The two calculators also disagree about what the grand total is built from: the utility
  // adds the unrounded accumulation, the invoice service adds its already-rounded halves.
  const rawTotal = mode === MODE_LINE
    ? base + cgst + sgst + igst
    : base + documentCgst + documentSgst + documentIgst;
  const grandTotal = Math.round(rawTotal);
  const roundOff = roundPaise(grandTotal - rawTotal);

  return {
    items: lines,
    totalPcs: pcs,
    baseAmount,
    cgst: documentCgst,
    sgst: documentSgst,
    igst: documentIgst,
    roundOff,
    grandTotal,
    nettTotal: grandTotal,
  };
}

/**
 * D-A, answered: the engine runs in `shadow`. A route computes its numbers as it always did, the
 * engine computes its own beside them, and a disagreement is written as one structured line plus a
 * counter. Nothing a customer sees changes; what changes is that the disagreement stops being
 * invisible.
 *
 * In staging (`NODE_ENV=staging`) a disagreement is thrown instead, where the difference is cheap to
 * see; in production it is a log line, because a sale must not fail over a paisa. `DOCUMENT_TOTALS_MODE=enforce`
 * (decision D-A's second half, not taken here) would write the engine's numbers instead.
 */
const COMPARED_FIELDS = ['baseAmount', 'cgst', 'sgst', 'igst', 'grandTotal', 'roundOff'];
const shadow = { comparisons: 0, mismatches: 0, bySite: {} };

function resetShadowCounters() {
  shadow.comparisons = 0;
  shadow.mismatches = 0;
  shadow.bySite = {};
}

function shadowCounters() {
  return { ...shadow, bySite: { ...shadow.bySite } };
}

// Staging is where a difference is cheap to see; production is where a sale must not fail over a
// paisa. `NODE_ENV` is the switch, because it is already documented and already set in both.
function totalsShadowStrict() {
  return String(process.env.NODE_ENV || '').trim().toLowerCase() === 'staging';
}

function observeDocumentTotals({
  site,
  documentId = null,
  items = [],
  supplyType = SUPPLY_INTRA,
  mode = MODE_DOCUMENT,
  actual = {},
  logger = console,
} = {}) {
  let engine;
  try {
    engine = calculateDocumentTotals({ items, supplyType, mode });
  } catch (err) {
    // An observer that fails a sale is worse than an observation that never happened.
    logger.warn(`[document-totals] engine could not read ${site}: ${err.message}`);
    return actual;
  }

  shadow.comparisons += 1;
  const differing = COMPARED_FIELDS.filter(field => actual[field] !== undefined
    && Math.abs(Number(actual[field]) - Number(engine[field])) > 0.005);

  if (differing.length) {
    shadow.mismatches += 1;
    shadow.bySite[site] = (shadow.bySite[site] || 0) + 1;
    const detail = differing.map(field => `${field} route=${actual[field]} engine=${engine[field]}`).join('; ');
    if (totalsShadowStrict()) {
      throw Object.assign(new Error(`Document totals disagree at ${site}: ${detail}`), {
        code: 'TOTALS_SHADOW_MISMATCH',
      });
    }
    logger.warn(`[document-totals] mismatch site=${site} document=${documentId || 'new'} ${detail}`);
  }

  if (documentTotalsMode() !== 'enforce') return actual;
  return {
    ...actual,
    ...Object.fromEntries(COMPARED_FIELDS.filter(field => engine[field] !== undefined).map(field => [field, engine[field]])),
  };
}

module.exports = {
  observeDocumentTotals,
  shadowCounters,
  resetShadowCounters,
  totalsShadowStrict,
  COMPARED_FIELDS,
  calculateItemTotals,
  calculateDocumentTotals,
  SUPPLY_INTRA,
  SUPPLY_INTER,
  MODE_LINE,
  MODE_DOCUMENT
};

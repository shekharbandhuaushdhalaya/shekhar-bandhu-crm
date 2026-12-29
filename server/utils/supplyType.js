/**
 * Inside the state or across a border: where the answer comes from.
 *
 * The seller is the firm, so the seller's state is the firm's state or the state in its GSTIN.
 * The buyer's state is the state in the buyer's GSTIN, or the place of supply the document names.
 * When either side cannot be resolved the answer is "unknown" - not the home state, and not a
 * default written into a route.
 *
 * What the caller does with "unknown" is the one choice this file leaves open, because it is a
 * tax position: `isIntraStateType(resolution, { strict })` keeps today's behaviour by default and
 * turns an unknown into an inter-state supply (IGST) when SUPPLY_TYPE_STRICT is on.
 * See docs/SUPPLY_TYPE.md.
 */
const { stateCode } = require('../constants/indianStates');

const SUPPLY_TYPE = {
  INTRA: 'intra',
  INTER: 'inter',
  UNKNOWN: 'unknown',
};

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;

/** The state code inside a GSTIN, or null when the GSTIN is not one. */
function gstinStateCode(gstin) {
  const text = String(gstin || '').trim().toUpperCase();
  if (!GSTIN_PATTERN.test(text)) return null;
  return stateCode(text.slice(0, 2));
}

/**
 * Resolve the two sides and compare them.
 *
 * Returns { type, sellerCode, buyerCode, reason }. `reason` names the fact that decided it, so
 * an operator reading a log knows whether the states were compared or one of them was missing.
 */
function resolveSupplyType({
  sellerGstin,
  sellerState,
  buyerGstin,
  buyerState,
  placeOfSupply,
} = {}) {
  const sellerCode = gstinStateCode(sellerGstin) || stateCode(sellerState);
  const buyerCode =
    gstinStateCode(buyerGstin) || stateCode(placeOfSupply) || stateCode(buyerState);

  if (!sellerCode) {
    return { type: SUPPLY_TYPE.UNKNOWN, sellerCode: null, buyerCode, reason: 'seller_state_unknown' };
  }
  if (!buyerCode) {
    return { type: SUPPLY_TYPE.UNKNOWN, sellerCode, buyerCode: null, reason: 'buyer_state_unknown' };
  }
  return {
    type: sellerCode === buyerCode ? SUPPLY_TYPE.INTRA : SUPPLY_TYPE.INTER,
    sellerCode,
    buyerCode,
    reason: 'states_compared',
  };
}

/**
 * The boolean the posting code wants.
 *
 * `strict` decides only what happens when a state is missing: false keeps the pre-existing
 * behaviour (charged as an intra-state supply), true treats it as inter-state, which is the
 * position that cannot under-collect tax. Anything that is not "unknown" is answered as itself.
 */
function isIntraStateType(resolution, { strict = false } = {}) {
  if (resolution?.type === SUPPLY_TYPE.INTRA) return true;
  if (resolution?.type === SUPPLY_TYPE.INTER) return false;
  return strict ? false : true;
}

module.exports = {
  SUPPLY_TYPE,
  gstinStateCode,
  resolveSupplyType,
  isIntraStateType,
};

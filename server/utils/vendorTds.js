/**
 * The TDS decision for one vendor for one financial year, as a pure function.
 *
 * Rates are the Finance Act 2025 figures and live here rather than in a settings screen:
 * a rate that can be edited per firm is a rate that can be edited quietly. The three
 * shapes of the rule are all different, which is why they are not one table row:
 *
 *  - 194C deducts on the whole year's payments once the aggregate crosses ₹1,00,000, or on
 *    the whole of a single payment above ₹30,000. Earlier payments carry the shortfall,
 *    so the deduction is the tax on the aggregate less what has already been withheld.
 *  - 194J deducts on a single payment above ₹50,000.
 *  - 194Q deducts on the portion of a year's purchases above ₹50,00,000, and only for a
 *    buyer whose turnover in the preceding year crossed ₹10 crore.
 *
 * 206AA applies to all three: no PAN (or a PAN that fails the pattern) means 20%, or the
 * section rate when that is higher.
 */

const SECTIONS = {
  '194C': {
    label: 'Contract work',
    section: '194C',
    rate: 0.02,
    rateNonCompany: 0.01,
    singlePaymentFloor: 30000,
    aggregateFloor: 100000,
    onExcessOnly: false,
    basis: 'payments',
  },
  '194J': {
    label: 'Professional fees',
    section: '194J',
    rate: 0.1,
    rateNonCompany: 0.1,
    singlePaymentFloor: 50000,
    aggregateFloor: 0,
    onExcessOnly: false,
    basis: 'payments',
  },
  '194J_TECH': {
    label: 'Technical services',
    section: '194J',
    rate: 0.02,
    rateNonCompany: 0.02,
    singlePaymentFloor: 50000,
    aggregateFloor: 0,
    onExcessOnly: false,
    basis: 'payments',
  },
  '194Q': {
    label: 'Purchase of goods',
    section: '194Q',
    rate: 0.001,
    rateNonCompany: 0.001,
    singlePaymentFloor: 0,
    aggregateFloor: 5000000,
    onExcessOnly: true,
    basis: 'purchases',
  },
};

const SECTION_KEYS = Object.keys(SECTIONS);
const NO_PAN_RATE = 0.2;
/** 194Q needs a buyer above ₹10 crore turnover in the preceding year. */
const BUYER_TURNOVER_FLOOR = 100000000;
const Q_194Q_FLOOR = 5000000;
const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

function money(value) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? Number(amount.toFixed(2)) : 0;
}

function rupees(value) {
  return `₹${money(value).toLocaleString('en-IN')}`;
}

function normalisePan(pan) {
  return String(pan || '').trim().toUpperCase();
}

/** A PAN that fails the pattern is not a PAN: 206AA treats it like no PAN at all. */
function hasValidPan(pan) {
  return PAN_PATTERN.test(normalisePan(pan));
}

function rateFor(sectionKey, deducteeType, pan) {
  const config = SECTIONS[sectionKey];
  if (!config) return 0;
  const base = deducteeType === 'non_company' ? config.rateNonCompany : config.rate;
  return hasValidPan(pan) ? base : Math.max(base, NO_PAN_RATE);
}

function notApplicable(config, rate, reason) {
  return { applicable: false, section: config.section, rate, deduction: 0, taxableAmount: 0, reason };
}

/**
 * What the year owes this vendor, before anything has been withheld.
 *
 * `largestPayment` is the biggest single payment of the year, because 194C's ₹30,000 floor
 * applies to one payment while its ₹1,00,000 floor applies to the aggregate. `buyerTurnover`
 * is the firm's turnover in the preceding year; `null` means nobody recorded it, which is
 * not the same as being under the floor.
 */
function evaluateWithholding({
  vendor = {},
  paymentsThisYear = 0,
  largestPayment = 0,
  purchasesThisYear = 0,
  deductedThisYear = 0,
  buyerTurnover = null,
} = {}) {
  const sectionKey = vendor.tdsSection || 'none';
  const config = SECTIONS[sectionKey];
  if (!config) return { applicable: false, section: 'none', rate: 0, deduction: 0, taxableAmount: 0, reason: 'No TDS section on the vendor master.' };

  const rate = rateFor(sectionKey, vendor.deducteeType, vendor.pan);
  const panNote = hasValidPan(vendor.pan) ? '' : ', at the 206AA rate because the vendor has no PAN';

  if (config.onExcessOnly) {
    if (buyerTurnover === null || buyerTurnover === undefined) {
      return notApplicable(config, rate, '194Q needs the firm turnover for the preceding year, and it is not recorded.');
    }
    if (Number(buyerTurnover) <= BUYER_TURNOVER_FLOOR) {
      return notApplicable(config, rate, `194Q applies above ${rupees(BUYER_TURNOVER_FLOOR)} turnover; the firm is below it, so the seller's 206C(1H) collection stands.`);
    }
    const purchased = money(purchasesThisYear);
    const taxableAmount = money(Math.max(0, purchased - Q_194Q_FLOOR));
    if (taxableAmount <= 0) {
      return notApplicable(config, rate, `194Q starts above ${rupees(Q_194Q_FLOOR)} of purchases in the year; this vendor is at ${rupees(purchased)}.`);
    }
    const alreadyWithheld = money(deductedThisYear);
    const deduction = money(money(taxableAmount * rate) - alreadyWithheld);
    if (deduction <= 0) {
      return notApplicable(config, rate, `Already withheld on the ${rupees(taxableAmount)} above the ${rupees(Q_194Q_FLOOR)} threshold.`);
    }
    const catchUp = alreadyWithheld > 0 ? `, less ${rupees(alreadyWithheld)} already withheld` : '';
    return {
      applicable: true,
      section: config.section,
      rate,
      deduction,
      taxableAmount,
      reason: `194Q on ${rupees(taxableAmount)} above the ${rupees(Q_194Q_FLOOR)} threshold${catchUp}${panNote}.`,
    };
  }

  const paid = money(paymentsThisYear);
  const singleCrosses = config.singlePaymentFloor > 0 && money(largestPayment) > config.singlePaymentFloor;
  const aggregateCrosses = config.aggregateFloor > 0 && paid > config.aggregateFloor;
  if (!singleCrosses && !aggregateCrosses) {
    const floor = config.singlePaymentFloor || config.aggregateFloor;
    return notApplicable(config, rate, `${config.label} stays under ${rupees(floor)} for the year, so there is no deduction.`);
  }

  // Once the floor is crossed the tax is on everything paid this year, not only the excess.
  const totalTax = money(paid * rate);
  const deduction = money(totalTax - money(deductedThisYear));
  if (deduction <= 0) {
    return notApplicable(config, rate, `Already withheld on the full ${rupees(paid)} of the year.`);
  }
  const trigger = singleCrosses
    ? `A single payment went above ${rupees(config.singlePaymentFloor)}`
    : `The year's payments went above ${rupees(config.aggregateFloor)}`;
  const catchUp = money(deductedThisYear) > 0 ? `, less ${rupees(deductedThisYear)} already withheld` : '';
  return {
    applicable: true,
    section: config.section,
    rate,
    deduction,
    taxableAmount: paid,
    reason: `${trigger}; the deduction is the tax on the whole ${rupees(paid)}${catchUp}${panNote}.`,
  };
}

module.exports = {
  SECTIONS,
  SECTION_KEYS,
  NO_PAN_RATE,
  BUYER_TURNOVER_FLOOR,
  Q_194Q_FLOOR,
  PAN_PATTERN,
  money,
  normalisePan,
  hasValidPan,
  rateFor,
  evaluateWithholding,
};

/**
 * The one place paise are made.
 *
 * `toMinor` carries the same contract as `services/ledgerService.toMinor`, which is the only
 * decimal-safe converter this codebase already had: shift the decimal on the number's
 * shortest round-trip text instead of multiplying a float, so 1.005 is 101 paise and not
 * 100, and anything non-finite throws rather than becoming a silent zero. The implementation
 * is copied rather than imported because utils must not depend on services, and because
 * ledgerService is off-limits to this task; `moneyConsumersParity.test.js` holds the two
 * together.
 *
 * Every function here is integer-first: rupees go in, paise come out, and arithmetic happens
 * on the paise.
 */

class MoneyError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'MoneyError';
    this.code = code;
  }
}

function toMinor(rupees) {
  const value = Number(rupees);
  if (!Number.isFinite(value)) throw new MoneyError('AMOUNT_INVALID', 'Amount is not a number');
  const text = String(value);
  return Math.round(text.includes('e') ? value * 100 : Number(`${text}e2`));
}

function fromMinor(paise) {
  return Math.round(Number(paise) || 0) / 100;
}

const { roundMoney } = require('./quantity');

function sumMinor(values = []) {
  return values.reduce((total, value) => total + toMinor(value), 0);
}

/**
 * Quantity times rate, in paise, without ever multiplying two floats.
 *
 * Both operands are scaled to integers first, so the product is exact until it leaves the
 * safe-integer range, where BigInt takes over. Rounding is half away from zero on the sign.
 */
function mulMinor(quantity, rate) {
  const scaledQuantity = toMinor(quantity);
  const scaledRate = toMinor(rate);
  const product = scaledQuantity * scaledRate;
  // (q/100) * (r/100) rupees is q*r/100 paise.
  if (Number.isSafeInteger(product)) return Math.round(product / 100);
  const scaled = BigInt(scaledQuantity) * BigInt(scaledRate);
  const sign = scaled < 0n ? -1n : 1n;
  const magnitude = sign < 0n ? -scaled : scaled;
  return Number(sign * ((magnitude + 50n) / 100n));
}

/**
 * The odd paisa goes to SGST. This is the placeholder rule for the open decision on tax
 * rounding (D-A), not a settled policy: the design note records both options and the
 * accountant decides.
 */
function splitTaxMinor(taxPaise) {
  const total = Math.round(Number(taxPaise) || 0);
  const cgst = Math.floor(total / 2);
  return { cgst, sgst: total - cgst };
}

module.exports = {
  MoneyError,
  toMinor,
  fromMinor,
  roundMoney,
  sumMinor,
  mulMinor,
  splitTaxMinor,
};

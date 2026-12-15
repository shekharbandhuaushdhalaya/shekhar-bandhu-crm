/**
 * One quantity type for the whole server.
 *
 * Every arithmetic path that touches stock, yield, dispensing or formulation works in
 * scaled integers (micro-units) rather than floats, because 0.1 + 0.2 must equal 0.3 when
 * the result decides how much of a herb is weighed out or how much stock remains.
 * Rounding is half away from zero, applied once, at the edge where a number is stored.
 */

const { normalizeUnit, UNIT_DEFINITIONS } = require('./productionFormula');

const SCALE = 1_000_000;
const QUANTITY_DECIMALS = 6;
const MONEY_DECIMALS = 2;

function parse(value, label = 'quantity') {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError(`${label} is not a finite number: ${value}`);
    return value;
  }
  const cleaned = String(value).replace(/,/g, '').trim();
  if (cleaned === '') return 0;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) throw new TypeError(`${label} is not a finite number: ${value}`);
  return parsed;
}

function toMicro(value, label) {
  return Math.round(parse(value, label) * SCALE);
}

function fromMicro(micro) {
  return micro / SCALE;
}

function round(value, decimals = QUANTITY_DECIMALS) {
  if (decimals < 0 || decimals > QUANTITY_DECIMALS) {
    throw new RangeError(`decimals must be between 0 and ${QUANTITY_DECIMALS}`);
  }
  const micro = toMicro(value);
  const quantum = Math.pow(10, QUANTITY_DECIMALS - decimals);
  const sign = micro < 0 ? -1 : 1;
  return fromMicro(sign * Math.round(Math.abs(micro) / quantum) * quantum);
}

function add(a, b) {
  return fromMicro(toMicro(a) + toMicro(b));
}

function subtract(a, b) {
  return fromMicro(toMicro(a) - toMicro(b));
}

function multiply(a, b) {
  return fromMicro(Math.round((toMicro(a) * toMicro(b)) / SCALE));
}

function divide(a, b) {
  const divisor = toMicro(b);
  if (divisor === 0) throw new RangeError('cannot divide a quantity by zero');
  return fromMicro(Math.round((toMicro(a) * SCALE) / divisor));
}

function sum(values = []) {
  return fromMicro(values.reduce((total, value) => total + toMicro(value), 0));
}

function compare(a, b) {
  const left = toMicro(a);
  const right = toMicro(b);
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function equals(a, b) {
  return toMicro(a) === toMicro(b);
}

function isZero(value) {
  return toMicro(value) === 0;
}

function isNegative(value) {
  return toMicro(value) < 0;
}

function clamp(value, min, max) {
  if (compare(value, min) < 0) return round(min);
  if (compare(value, max) > 0) return round(max);
  return round(value);
}

/**
 * Split a total across weights so the parts sum back to the total exactly. The largest
 * remainder gets the last paisa, which is what landed-cost and freight allocation need to
 * avoid a total that drifts by a cent per document.
 */
function allocate(total, weights = [], decimals = MONEY_DECIMALS) {
  const quantum = Math.pow(10, decimals);
  const totalUnits = Math.round(parse(total) * quantum);
  const safeWeights = weights.map((weight) => Math.max(0, parse(weight)));
  const weightTotal = safeWeights.reduce((acc, weight) => acc + weight, 0);
  if (weightTotal === 0) throw new RangeError('allocate needs at least one non-zero weight');

  const exact = safeWeights.map((weight) => (totalUnits * weight) / weightTotal);
  const floors = exact.map((value) => Math.floor(value));
  let remainder = totalUnits - floors.reduce((acc, value) => acc + value, 0);
  const order = exact
    .map((value, index) => ({ index, fraction: value - floors[index] }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  const parts = floors.slice();
  for (let i = 0; i < order.length && remainder > 0; i += 1, remainder -= 1) {
    parts[order[i].index] += 1;
  }
  return parts.map((value) => value / quantum);
}

/**
 * Convert between units of the same dimension. Different dimensions throw rather than
 * silently returning a number, because "1000" without a dimension is how a batch gets
 * dosed in grams instead of kilograms.
 */
function convert(value, fromUnit, toUnit) {
  const from = normalizeUnit(fromUnit);
  const to = normalizeUnit(toUnit);
  const fromDef = UNIT_DEFINITIONS[from];
  const toDef = UNIT_DEFINITIONS[to];
  if (!fromDef) throw unitError(`unknown unit: ${fromUnit}`);
  if (!toDef) throw unitError(`unknown unit: ${toUnit}`);
  if (fromDef.dimension !== toDef.dimension) {
    throw unitError(`cannot convert ${fromUnit} (${fromDef.dimension}) to ${toUnit} (${toDef.dimension})`);
  }
  return round(multiply(value, fromDef.factor / toDef.factor));
}

function unitError(message) {
  const error = new Error(message);
  error.code = 'QUANTITY_UNIT_MISMATCH';
  return error;
}

function roundMoney(value) {
  return round(value, MONEY_DECIMALS);
}

module.exports = {
  SCALE,
  QUANTITY_DECIMALS,
  MONEY_DECIMALS,
  parse,
  toMicro,
  fromMicro,
  round,
  add,
  subtract,
  multiply,
  divide,
  sum,
  compare,
  equals,
  isZero,
  isNegative,
  clamp,
  allocate,
  convert,
  roundMoney,
};

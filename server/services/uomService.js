const quantity = require('../utils/quantity');
const { normalizeUnit, UNIT_DEFINITIONS } = require('../utils/productionFormula');

/**
 * Converts quantities using the firm's own units when they exist and the built-in table
 * otherwise, so a call works before the seed migration has run and after a firm adds a
 * unit of its own.
 */

let cache = { loadedAt: 0, units: new Map() };
const CACHE_MS = 60_000;

function resetCache() {
  cache = { loadedAt: 0, units: new Map() };
}

async function loadUnits(Uom) {
  if (Date.now() - cache.loadedAt < CACHE_MS && cache.units.size) return cache.units;
  const rows = await Uom.find({ isActive: true }).limit(500).lean();
  const units = new Map();
  for (const row of rows) units.set(row.code, { dimension: row.dimension, factor: row.factor, decimals: row.decimals });
  cache = { loadedAt: Date.now(), units };
  return units;
}

function builtIn(code) {
  const key = normalizeUnit(code);
  const definition = UNIT_DEFINITIONS[key];
  return definition ? { ...definition, decimals: 3 } : null;
}

async function definitionOf(code, Uom) {
  const units = Uom ? await loadUnits(Uom) : new Map();
  return units.get(normalizeUnit(code)) || builtIn(code);
}

async function convert(value, fromCode, toCode, Uom) {
  const from = await definitionOf(fromCode, Uom);
  const to = await definitionOf(toCode, Uom);
  if (!from) throw unitError(`unknown unit: ${fromCode}`);
  if (!to) throw unitError(`unknown unit: ${toCode}`);
  if (from.dimension !== to.dimension) {
    throw unitError(`cannot convert ${fromCode} (${from.dimension}) to ${toCode} (${to.dimension})`);
  }
  const converted = quantity.multiply(value, from.factor / to.factor);
  return quantity.round(converted, Math.min(from.decimals, to.decimals));
}

/**
 * Cross-dimension conversion needs a density (g per ml) or an item-specific pack size.
 * It is a separate call so nobody gets a silent 1:1.
 */
function convertWithDensity(value, densityGramsPerMl, fromDimension, toDimension) {
  if (fromDimension === toDimension) return quantity.round(value);
  const density = quantity.parse(densityGramsPerMl, 'density');
  if (!density) throw unitError('a density is required to convert between mass and volume');
  if (fromDimension === 'volume' && toDimension === 'mass') return quantity.round(quantity.multiply(value, density));
  if (fromDimension === 'mass' && toDimension === 'volume') return quantity.round(quantity.divide(value, density));
  throw unitError(`no conversion from ${fromDimension} to ${toDimension}`);
}

function unitError(message) {
  const error = new Error(message);
  error.code = 'QUANTITY_UNIT_MISMATCH';
  return error;
}

module.exports = { convert, convertWithDensity, definitionOf, resetCache, loadUnits };

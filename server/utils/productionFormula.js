const UNIT_DEFINITIONS = {
  ml: { dimension: 'volume', factor: 1 },
  l: { dimension: 'volume', factor: 1000 },
  g: { dimension: 'mass', factor: 1 },
  kg: { dimension: 'mass', factor: 1000 },
  pc: { dimension: 'count', factor: 1 },
  pcs: { dimension: 'count', factor: 1 }
};

function conversionError(message) {
  const error = new Error(message);
  error.code = 'INVALID_FORMULATION_CONVERSION';
  return error;
}

function normalizeUnit(unit) {
  const value = String(unit || '').trim().toLowerCase().replace(/\./g, '');
  const aliases = {
    milliliter: 'ml', milliliters: 'ml', millilitre: 'ml', millilitres: 'ml',
    litre: 'l', litres: 'l', liter: 'l', liters: 'l',
    gram: 'g', grams: 'g', gm: 'g', gms: 'g',
    kilogram: 'kg', kilograms: 'kg', kilo: 'kg', kilos: 'kg',
    piece: 'pc', pieces: 'pc', unit: 'pc', units: 'pc', each: 'pc', eaches: 'pc',
    no: 'pc', nos: 'pc', tablet: 'pc', tablets: 'pc', tab: 'pc', tabs: 'pc',
    capsule: 'pc', capsules: 'pc', cap: 'pc', caps: 'pc', vati: 'pc', pills: 'pc'
  };
  return aliases[value] || value;
}

function parseProductSize(size) {
  const match = String(size || '').trim().toLowerCase().match(/^([0-9]+(?:\.[0-9]+)?)\s*([a-z.]+)$/i);
  if (!match) return null;
  const unit = normalizeUnit(match[2]);
  const definition = UNIT_DEFINITIONS[unit];
  const value = Number(match[1]);
  if (!definition || !Number.isFinite(value) || value <= 0) return null;
  return { value, unit, dimension: definition.dimension, baseValue: value * definition.factor };
}

/**
 * Converts the planned finished-product quantity into the BOM's formulation
 * basis unit. Packaging is intentionally excluded: it remains per finished unit.
 */
function calculateFormulationOutput({ plannedQty, formulationBasis, formulationBasisUnit, productSize, yields }) {
  const quantity = Number(plannedQty);
  const basis = Number(formulationBasis);
  const basisUnit = normalizeUnit(formulationBasisUnit || 'ml');
  const basisDefinition = UNIT_DEFINITIONS[basisUnit];
  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(basis) || basis <= 0 || !basisDefinition) {
    throw conversionError('The BOM formulation basis or planned production quantity is invalid');
  }

  let outputBaseValue;
  if (basisDefinition.dimension === 'count') {
    // A planned unit is one finished piece; size labels such as "500 mg"
    // describe strength/weight and must not be mistaken for output mass.
    outputBaseValue = quantity;
  } else if (Array.isArray(yields) && yields.length > 0) {
    outputBaseValue = 0;
    for (const item of yields) {
      const yieldQty = Number(item.plannedQty);
      const parsed = parseProductSize(item.size);
      if (!Number.isFinite(yieldQty) || yieldQty <= 0 || !parsed || parsed.dimension !== basisDefinition.dimension) {
        throw conversionError('Every selected product size must have a valid unit compatible with the BOM formulation basis (' + basisUnit + ')');
      }
      outputBaseValue += parsed.baseValue * yieldQty;
    }
  } else {
    const parsed = parseProductSize(productSize);
    if (!parsed || parsed.dimension !== basisDefinition.dimension) {
      throw conversionError('Product size must specify a valid ' + basisDefinition.dimension + ' unit compatible with the BOM formulation basis (' + basisUnit + ') before starting this batch');
    }
    outputBaseValue = parsed.baseValue * quantity;
  }

  const outputQty = outputBaseValue / basisDefinition.factor;
  const scale = outputBaseValue / (basis * basisDefinition.factor);
  if (!Number.isFinite(outputQty) || !Number.isFinite(scale) || scale <= 0) {
    throw conversionError('Could not convert the planned production output into the BOM formulation basis');
  }
  return {
    outputQty: Number(outputQty.toFixed(6)),
    outputUnit: basisUnit,
    scale: Number(scale.toFixed(10))
  };
}

function calculateBatchIngredientRequirement({ qtyRequired, isPackaging, plannedQty, formulationScale }) {
  const quantity = Number(qtyRequired);
  const scale = Number(isPackaging ? plannedQty : formulationScale);
  if (!Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(scale) || scale <= 0) {
    throw conversionError('A BOM ingredient quantity or batch scaling factor is invalid');
  }
  const required = Number((quantity * scale).toFixed(2));
  if (!Number.isFinite(required) || required < 0) {
    throw conversionError('Could not calculate the required batch ingredient quantity');
  }
  return required;
}

module.exports = {
  UNIT_DEFINITIONS,
  normalizeUnit,
  parseProductSize,
  calculateFormulationOutput,
  calculateBatchIngredientRequirement
};

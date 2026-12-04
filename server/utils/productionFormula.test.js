const fs = require('node:fs');
const path = require('node:path');
const {
  normalizeUnit,
  parseProductSize,
  calculateFormulationOutput,
  calculateBatchIngredientRequirement,
} = require('./productionFormula');

const productionPlanRoute = fs.readFileSync(
  path.join(__dirname, '../routes/manufacturing/productionPlans.js'),
  'utf8'
);
const batchProductionRoute = fs.readFileSync(
  path.join(__dirname, '../routes/manufacturing/batchProductions.js'),
  'utf8'
);

describe('production formula unit conversion', () => {
  test('normalizes common volume, mass and count unit aliases', () => {
    expect(normalizeUnit('Litres')).toBe('l');
    expect(normalizeUnit('K.G.')).toBe('kg');
    expect(normalizeUnit('tablets')).toBe('pc');
  });

  test('parses supported product sizes into a common base unit', () => {
    expect(parseProductSize('500 ml')).toEqual({
      value: 500,
      unit: 'ml',
      dimension: 'volume',
      baseValue: 500,
    });
    expect(parseProductSize('1.5 L')).toEqual({
      value: 1.5,
      unit: 'l',
      dimension: 'volume',
      baseValue: 1500,
    });
    expect(parseProductSize('250 mg')).toBeNull();
  });

  test('calculates the same volume scale for a planned syrup batch', () => {
    expect(calculateFormulationOutput({
      plannedQty: 200,
      formulationBasis: 100,
      formulationBasisUnit: 'ml',
      productSize: '500 ml',
    })).toEqual({
      outputQty: 100000,
      outputUnit: 'ml',
      scale: 1000,
    });
  });

  test('converts mass output when the BOM basis is in kilograms', () => {
    expect(calculateFormulationOutput({
      plannedQty: 100,
      formulationBasis: 1,
      formulationBasisUnit: 'kg',
      productSize: '500 g',
    })).toEqual({
      outputQty: 50,
      outputUnit: 'kg',
      scale: 50,
    });
  });

  test('uses finished-piece count for tablets instead of treating strength as output mass', () => {
    expect(calculateFormulationOutput({
      plannedQty: 250,
      formulationBasis: 10,
      formulationBasisUnit: 'tablets',
      productSize: '500 mg',
    })).toEqual({
      outputQty: 250,
      outputUnit: 'pc',
      scale: 25,
    });
  });

  test('sums multiple planned size variants in the BOM output unit', () => {
    expect(calculateFormulationOutput({
      plannedQty: 30,
      formulationBasis: 100,
      formulationBasisUnit: 'ml',
      yields: [
        { plannedQty: 20, size: '500 ml' },
        { plannedQty: 10, size: '1 L' },
      ],
    })).toEqual({
      outputQty: 20000,
      outputUnit: 'ml',
      scale: 200,
    });
  });

  test('rejects incompatible product size and formulation units', () => {
    expect(() => calculateFormulationOutput({
      plannedQty: 100,
      formulationBasis: 100,
      formulationBasisUnit: 'ml',
      productSize: '500 g',
    })).toThrow(expect.objectContaining({ code: 'INVALID_FORMULATION_CONVERSION' }));
  });

  test('rejects invalid planned quantity and formulation basis', () => {
    for (const input of [
      { plannedQty: 0, formulationBasis: 100, formulationBasisUnit: 'ml', productSize: '500 ml' },
      { plannedQty: 100, formulationBasis: 0, formulationBasisUnit: 'ml', productSize: '500 ml' },
      { plannedQty: 100, formulationBasis: 100, formulationBasisUnit: 'unknown', productSize: '500 ml' },
    ]) {
      expect(() => calculateFormulationOutput(input))
        .toThrow(expect.objectContaining({ code: 'INVALID_FORMULATION_CONVERSION' }));
    }
  });
});

describe('shared BOM-to-batch ingredient scaling', () => {
  test('scales formulation ingredients by the converted output basis', () => {
    expect(calculateBatchIngredientRequirement({
      qtyRequired: 0.75,
      isPackaging: false,
      plannedQty: 10,
      formulationScale: 12.5,
    })).toBe(9.38);
  });

  test('scales packaging ingredients per finished unit, not per formulation basis', () => {
    expect(calculateBatchIngredientRequirement({
      qtyRequired: 2.5,
      isPackaging: true,
      plannedQty: 10,
      formulationScale: 12.5,
    })).toBe(25);
  });

  test('rejects invalid ingredient quantities and scaling factors', () => {
    expect(() => calculateBatchIngredientRequirement({
      qtyRequired: -1,
      isPackaging: false,
      plannedQty: 10,
      formulationScale: 2,
    })).toThrow(expect.objectContaining({ code: 'INVALID_FORMULATION_CONVERSION' }));
    expect(() => calculateBatchIngredientRequirement({
      qtyRequired: 1,
      isPackaging: false,
      plannedQty: 10,
      formulationScale: 0,
    })).toThrow(expect.objectContaining({ code: 'INVALID_FORMULATION_CONVERSION' }));
  });

  test('production planning and batch start use the same ingredient-scaling helper', () => {
    expect(productionPlanRoute).toMatch(/calculateBatchIngredientRequirement\(\{/);
    expect(batchProductionRoute).toMatch(/calculateBatchIngredientRequirement\(\{/);
    expect(batchProductionRoute).toMatch(/const snapshot = linkedPlannedBatch\.bomSnapshot/);
    expect(batchProductionRoute).toMatch(/ingredients: ingredientSnapshots/);
  });
});

const fs = require('node:fs');
const path = require('node:path');
const {
  normalizeUnit,
  calculateFormulationOutput,
  calculateBatchIngredientRequirement
} = require('../utils/productionFormula');

const productionPlanRoute = fs.readFileSync(
  path.join(__dirname, '../routes/manufacturing/productionPlans.js'),
  'utf8'
);
const batchProductionDir = path.join(__dirname, '../routes/manufacturing/batchProductions');
const batchProductionRoute = [
  fs.readFileSync(path.join(__dirname, '../routes/manufacturing/batchProductions.js'), 'utf8'),
  ...fs.readdirSync(batchProductionDir)
    .filter(file => file.endsWith('.js'))
    .map(file => fs.readFileSync(path.join(batchProductionDir, file), 'utf8')),
].join('\n');
const reservationServiceSource = fs.readFileSync(
  path.join(__dirname, '../services/productionPlanReservationService.js'),
  'utf8'
);

function expectInvalidFormulation(action) {
  let error;
  try {
    action();
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeDefined();
  expect(error.code).toBe('INVALID_FORMULATION_CONVERSION');
}

describe('BOM formulation output unit conversion', () => {
  test('converts finished liquid pack sizes into the BOM basis unit', () => {
    expect(calculateFormulationOutput({
      plannedQty: 100, formulationBasis: 100, formulationBasisUnit: 'ml', productSize: '100 ml'
    })).toMatchObject({ outputQty: 10000, outputUnit: 'ml', scale: 100 });
  });

  test('converts litres to a litre-based BOM without mixing unit scales', () => {
    expect(calculateFormulationOutput({
      plannedQty: 100, formulationBasis: 10, formulationBasisUnit: 'L', productSize: '1 litre'
    })).toMatchObject({ outputQty: 100, outputUnit: 'l', scale: 10 });
  });

  test('converts grams into a kilogram-based formulation basis', () => {
    expect(calculateFormulationOutput({
      plannedQty: 20, formulationBasis: 10, formulationBasisUnit: 'kg', productSize: '500 g'
    })).toMatchObject({ outputQty: 10, outputUnit: 'kg', scale: 1 });
  });

  test('uses finished-piece count for count-based tablet and capsule formulas', () => {
    expect(calculateFormulationOutput({
      plannedQty: 250, formulationBasis: 100, formulationBasisUnit: 'tablets', productSize: '500 mg'
    })).toMatchObject({ outputQty: 250, outputUnit: 'pc', scale: 2.5 });
    expect(normalizeUnit('capsules')).toBe('pc');
  });

  test('aggregates mixed product sizes using their physical output quantities', () => {
    expect(calculateFormulationOutput({
      plannedQty: 120,
      formulationBasis: 1,
      formulationBasisUnit: 'L',
      yields: [{ plannedQty: 100, size: '500 ml' }, { plannedQty: 20, size: '1 L' }]
    })).toMatchObject({ outputQty: 70, outputUnit: 'l', scale: 70 });
  });

  test('rejects invalid planned quantity, formulation basis and unsupported units', () => {
    for (const input of [
      { plannedQty: 0, formulationBasis: 100, formulationBasisUnit: 'ml', productSize: '500 ml' },
      { plannedQty: 100, formulationBasis: 0, formulationBasisUnit: 'ml', productSize: '500 ml' },
      { plannedQty: 100, formulationBasis: 100, formulationBasisUnit: 'unknown', productSize: '500 ml' }
    ]) {
      expectInvalidFormulation(() => calculateFormulationOutput(input));
    }
  });

  test('rejects missing or dimensionally incompatible product size for mass/volume formulas', () => {
    expect(() => calculateFormulationOutput({
      plannedQty: 100, formulationBasis: 100, formulationBasisUnit: 'ml', productSize: ''
    })).toThrow(/Product size must specify/);
    expect(() => calculateFormulationOutput({
      plannedQty: 100, formulationBasis: 100, formulationBasisUnit: 'g', productSize: '100 ml'
    })).toThrow(/compatible with the BOM formulation basis/);
  });
});


describe('shared BOM-to-batch ingredient scaling', () => {
  test('scales formulation ingredients by converted output and packaging per finished unit', () => {
    expect(calculateBatchIngredientRequirement({
      qtyRequired: 0.75,
      isPackaging: false,
      plannedQty: 10,
      formulationScale: 12.5
    })).toBe(9.38);
    expect(calculateBatchIngredientRequirement({
      qtyRequired: 2.5,
      isPackaging: true,
      plannedQty: 10,
      formulationScale: 12.5
    })).toBe(25);
  });

  test('rejects invalid ingredient quantities and scaling factors', () => {
    expectInvalidFormulation(() => calculateBatchIngredientRequirement({
      qtyRequired: -1,
      isPackaging: false,
      plannedQty: 10,
      formulationScale: 2
    }));
    expectInvalidFormulation(() => calculateBatchIngredientRequirement({
      qtyRequired: 1,
      isPackaging: false,
      plannedQty: 10,
      formulationScale: 0
    }));
  });

  test('production planning, batch preview, batch start and reservation handoff share one helper', () => {
    expect(productionPlanRoute).toContain('calculateBatchIngredientRequirement({');
    expect(batchProductionRoute.split('calculateBatchIngredientRequirement({').length - 1).toBe(2);
    expect(batchProductionRoute).toContain('const snapshot = linkedPlannedBatch.bomSnapshot');
    expect(reservationServiceSource).toContain('calculateBatchIngredientRequirement({');
  });
});

const {
  normalizeUnit,
  parseProductSize,
  calculateFormulationOutput
} = require('../utils/productionFormula');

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

  test('rejects missing or dimensionally incompatible product size for mass/volume formulas', () => {
    expect(() => calculateFormulationOutput({
      plannedQty: 100, formulationBasis: 100, formulationBasisUnit: 'ml', productSize: ''
    })).toThrow(/Product size must specify/);
    expect(() => calculateFormulationOutput({
      plannedQty: 100, formulationBasis: 100, formulationBasisUnit: 'g', productSize: '100 ml'
    })).toThrow(/compatible with the BOM formulation basis/);
  });
});

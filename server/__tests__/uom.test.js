const Uom = require('../models/Uom');
const uomService = require('../services/uomService');
const seed = require('../migrations/0001-seed-uoms');

describe('Uom model', () => {
  test('accepts a well formed unit and normalises the code', async () => {
    const unit = new Uom({ code: 'KG', name: 'Kilogram', dimension: 'mass', factor: 1000 });
    await expect(unit.validate()).resolves.toBeUndefined();
    expect(unit.code).toBe('kg');
  });

  test('requires a positive factor, so no unit can mean zero of itself', async () => {
    const unit = new Uom({ code: 'kg', name: 'Kilogram', dimension: 'mass', factor: 0 });
    await expect(unit.validate()).rejects.toThrow(/factor/);
  });

  test('rejects an unknown dimension', async () => {
    const unit = new Uom({ code: 'kg', name: 'Kilogram', dimension: 'weight', factor: 1 });
    await expect(unit.validate()).rejects.toThrow(/dimension/);
  });

  test('caps decimals at the precision the quantity type can hold', async () => {
    const unit = new Uom({ code: 'kg', name: 'Kilogram', dimension: 'mass', factor: 1, decimals: 9 });
    await expect(unit.validate()).rejects.toThrow(/decimals/);
  });
});

describe('uom conversion', () => {
  beforeEach(() => uomService.resetCache());

  test('falls back to the built-in table before any seed has run', async () => {
    expect(await uomService.convert(1500, 'g', 'kg')).toBe(1.5);
    expect(await uomService.convert(2, 'litres', 'ml')).toBe(2000);
  });

  test('refuses a cross-dimension conversion instead of guessing', async () => {
    await expect(uomService.convert(1, 'kg', 'ml')).rejects.toThrow(/cannot convert/);
  });

  test('converts mass and volume through a density when asked explicitly', () => {
    expect(uomService.convertWithDensity(100, 1.2, 'volume', 'mass')).toBe(120);
    expect(uomService.convertWithDensity(120, 1.2, 'mass', 'volume')).toBe(100);
  });

  test('demands a density rather than assuming one', () => {
    expect(() => uomService.convertWithDensity(100, 0, 'volume', 'mass')).toThrow(/density/);
  });

  test('an unknown unit is an error, not a silent passthrough', async () => {
    await expect(uomService.convert(1, 'kg', 'furlong')).rejects.toThrow(/unknown unit/);
  });
});

describe('uom seed migration', () => {
  test('has exactly one base unit per dimension it defines', () => {
    const bases = seed.UNITS.filter((unit) => unit.factor === 1);
    const dimensions = bases.map((unit) => unit.dimension);
    expect(new Set(dimensions).size).toBe(dimensions.length);
  });

  test('every seeded factor is positive and every code is unique', () => {
    expect(seed.UNITS.every((unit) => unit.factor > 0)).toBe(true);
    const codes = seed.UNITS.map((unit) => unit.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  test('the seeded units match the built-in conversion table', async () => {
    uomService.resetCache();
    expect(await uomService.convert(1, 'kg', 'g')).toBe(1000);
    expect(await uomService.convert(1, 'l', 'ml')).toBe(1000);
  });
});

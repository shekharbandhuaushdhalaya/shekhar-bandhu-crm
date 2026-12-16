const qty = require('../utils/quantity');

describe('quantity arithmetic', () => {
  test('adds decimals without binary drift', () => {
    expect(qty.add(0.1, 0.2)).toBe(0.3);
    expect(qty.subtract(1.1, 1.0)).toBe(0.1);
    expect(qty.sum([0.1, 0.2, 0.3])).toBe(0.6);
  });

  test('multiplies and divides at micro precision', () => {
    expect(qty.multiply(2.5, 4)).toBe(10);
    expect(qty.multiply(0.001, 3)).toBe(0.003);
    expect(qty.divide(10, 4)).toBe(2.5);
  });

  test('refuses division by zero rather than returning Infinity', () => {
    expect(() => qty.divide(1, 0)).toThrow(/divide/);
  });

  test('rounds half away from zero', () => {
    expect(qty.round(2.345, 2)).toBe(2.35);
    expect(qty.round(-2.345, 2)).toBe(-2.35);
    expect(qty.round(1.0000004, 2)).toBe(1);
  });

  test('compares and equals on scaled integers', () => {
    expect(qty.compare(0.1 + 0.2, 0.3)).toBe(0);
    expect(qty.equals(1, 1.001)).toBe(false);
    expect(qty.isZero(0.0001)).toBe(false);
    expect(qty.isNegative(-0.5)).toBe(true);
  });

  test('clamps into a range', () => {
    expect(qty.clamp(5, 0, 3)).toBe(3);
    expect(qty.clamp(-1, 0, 3)).toBe(0);
    expect(qty.clamp(2, 0, 3)).toBe(2);
  });
});

describe('quantity allocation', () => {
  test('parts sum back to the total to the paisa', () => {
    const parts = qty.allocate(100, [1, 1, 1]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(100);
    expect(parts.sort()).toEqual([33.33, 33.33, 33.34]);
  });

  test('allocates by weight and keeps the total exact', () => {
    const parts = qty.allocate(1000, [50, 30, 20]);
    expect(parts).toEqual([500, 300, 200]);
  });

  test('handles a zero weight without inflating the total', () => {
    const parts = qty.allocate(10, [1, 0, 1]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(10);
    expect(parts[1]).toBe(0);
  });

  test('refuses an allocation with no weight', () => {
    expect(() => qty.allocate(10, [0, 0])).toThrow(/non-zero weight/);
  });
});

describe('quantity conversion', () => {
  test('converts within a dimension', () => {
    expect(qty.convert(500, 'ml', 'l')).toBe(0.5);
    expect(qty.convert(1.5, 'kg', 'g')).toBe(1500);
    expect(qty.convert(2, 'litres', 'ml')).toBe(2000);
  });

  test('refuses to convert across dimensions', () => {
    expect(() => qty.convert(1, 'kg', 'ml')).toThrow(/cannot convert/);
  });

  test('refuses an unknown unit', () => {
    expect(() => qty.convert(1, 'kg', 'furlong')).toThrow(/unknown unit/);
  });

  test('round-trips without drift', () => {
    const grams = qty.convert(2.345, 'kg', 'g');
    expect(qty.convert(grams, 'g', 'kg')).toBe(2.345);
  });
});

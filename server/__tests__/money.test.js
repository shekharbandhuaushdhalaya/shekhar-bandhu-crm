const {
  MoneyError,
  toMinor,
  fromMinor,
  roundMoney,
  sumMinor,
  mulMinor,
  splitTaxMinor,
} = require('../utils/money');
const ledger = require('../services/ledgerService');
const quantity = require('../utils/quantity');

// The values where a float multiply and a decimal shift disagree.
const EDGE_VALUES = [1.005, 0.285, 1.255, 10.075, 1.015, 0.145, 8.345];

describe('money.toMinor', () => {
  test('agrees with ledgerService.toMinor on the edge values', () => {
    for (const value of EDGE_VALUES) {
      expect(toMinor(value)).toBe(ledger.toMinor(value));
    }
  });

  test.each([
    [1.005, 101],
    [0.285, 29],
    [1.255, 126],
    [10.075, 1008],
    [1.015, 102],
    [0.145, 15],
    [8.345, 835],
    [0, 0],
    [0.01, 1],
    [99999999.995, 10000000000],
    [-1.005, -100],
    [-0.285, -28],
  ])('%p rupees is %p paise', (rupees, paise) => {
    expect(toMinor(rupees)).toBe(paise);
  });

  test('accepts a numeric string, the way the ledger does', () => {
    expect(toMinor('12.30')).toBe(1230);
    expect(toMinor('0.285')).toBe(29);
  });

  test('refuses what is not a number, with the ledger code', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, undefined, '1,234.50', 'twelve']) {
      expect(() => toMinor(bad)).toThrow(MoneyError);
      try {
        toMinor(bad);
      } catch (error) {
        expect(error.code).toBe('AMOUNT_INVALID');
      }
    }
  });

  test('reads null as zero, because Number(null) is not NaN', () => {
    expect(toMinor(null)).toBe(ledger.toMinor(null));
    expect(toMinor(null)).toBe(0);
  });
});

describe('money.fromMinor', () => {
  test('returns rupees with two decimals', () => {
    expect(fromMinor(101)).toBe(1.01);
    expect(fromMinor(0)).toBe(0);
    expect(fromMinor(1234)).toBe(12.34);
  });

  test('survives the round trip for a thousand amounts', () => {
    for (let index = 0; index < 1000; index += 1) {
      const paise = Math.floor(Math.random() * 1000000000);
      expect(toMinor(fromMinor(paise))).toBe(paise);
    }
  });
});

describe('money.splitTaxMinor', () => {
  test('the two halves add up to the whole', () => {
    for (let paise = 0; paise < 500; paise += 1) {
      const split = splitTaxMinor(paise);
      expect(split.cgst + split.sgst).toBe(paise);
      expect(split.cgst).toBe(Math.floor(paise / 2));
    }
  });

  test('an odd paisa lands on SGST', () => {
    expect(splitTaxMinor(101)).toEqual({ cgst: 50, sgst: 51 });
  });

  test('holds for a thousand random amounts', () => {
    for (let index = 0; index < 1000; index += 1) {
      const paise = Math.floor(Math.random() * 10000000);
      const split = splitTaxMinor(paise);
      expect(split.cgst + split.sgst).toBe(paise);
    }
  });
});

describe('money.mulMinor', () => {
  test.each([
    [2, 3, 600],
    [0.1, 0.2, 2],
    [1.005, 1, 101],
    [3.333, 7.77, 2587],
    [0, 999, 0],
  ])('%p at %p is %p paise', (quantityValue, rate, paise) => {
    expect(mulMinor(quantityValue, rate)).toBe(paise);
  });

  test('stays exact beyond the safe-integer range', () => {
    const paise = mulMinor(1e12, 1e12);
    expect(Number.isFinite(paise)).toBe(true);
    expect(paise).toBe(1e26); // 1e12 rupees at 1e12 rupees a unit is 1e24 rupees, so 1e26 paise
  });
});

describe('money.sumMinor', () => {
  test('adds the edge values without losing a paisa', () => {
    expect(sumMinor([1.005, 0.285])).toBe(130);
    expect(sumMinor([])).toBe(0);
  });
});

describe('money.roundMoney', () => {
  test('is the quantity helper, not a second implementation', () => {
    expect(roundMoney).toBe(quantity.roundMoney);
    expect(roundMoney(1.005)).toBe(quantity.roundMoney(1.005));
  });
});

'use strict';

const { parsePagination, DEFAULT_LIMIT, MAX_LIMIT, ERROR_CODE } = require('../utils/pagination');

describe('parsePagination', () => {
  test('uses safe defaults when no parameters are supplied', () => {
    expect(parsePagination()).toEqual({
      limit: DEFAULT_LIMIT,
      skip: 0,
      page: 1
    });
  });

  test('calculates skip and preserves validated page and limit', () => {
    expect(parsePagination({ page: '3', limit: '25' })).toEqual({
      limit: 25,
      skip: 50,
      page: 3
    });
  });

  test('supports explicit route-specific bounds', () => {
    expect(parsePagination({ page: 2, limit: 10 }, { defaultLimit: 20, maxLimit: 100 })).toEqual({
      limit: 10,
      skip: 10,
      page: 2
    });
  });

  test('rejects malformed, fractional, duplicated and non-positive values with a stable 400 error', () => {
    for (const query of [
      { page: '1.5' },
      { page: '-1' },
      { page: '0' },
      { limit: 'abc' },
      { limit: '' },
      { limit: ['10', '20'] },
      { page: '1e3' }
    ]) {
      try {
        parsePagination(query);
        throw new Error('Expected invalid pagination to throw');
      } catch (error) {
        expect(error.status).toBe(400);
        expect(error.statusCode).toBe(400);
        expect(error.code).toBe(ERROR_CODE);
        expect(typeof error.field).toBe('string');
      }
    }
  });

  test('rejects a limit beyond the configured hard maximum instead of silently clamping it', () => {
    expect(() => parsePagination({ limit: String(MAX_LIMIT + 1) })).toThrow(
      expect.objectContaining({ status: 400, code: ERROR_CODE, field: 'limit' })
    );
  });

  test('rejects a page whose skip would exceed JavaScript safe integer precision', () => {
    expect(() => parsePagination({ page: String(Number.MAX_SAFE_INTEGER), limit: '1000' })).toThrow(
      expect.objectContaining({ status: 400, code: ERROR_CODE, field: 'page' })
    );
  });

  test('rejects invalid route configuration rather than returning an unsafe default', () => {
    expect(() => parsePagination({}, { defaultLimit: 100, maxLimit: 50 })).toThrow(TypeError);
    expect(() => parsePagination({}, { defaultLimit: 0 })).toThrow(TypeError);
  });
});

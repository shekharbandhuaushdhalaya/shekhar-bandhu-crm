const { normalizeInvoicePagination } = require('../utils/invoicePagination');

describe('invoice list pagination', () => {
  test('keeps legacy unpaginated behavior when page is omitted', () => {
    expect(normalizeInvoicePagination(undefined, undefined)).toEqual({
      isPaginated: false,
      pageNum: null,
      limitNum: 50
    });
  });

  test('accepts positive integer pages and the default page size', () => {
    expect(normalizeInvoicePagination('3', undefined)).toEqual({
      isPaginated: true,
      pageNum: 3,
      limitNum: 50
    });
  });

  test('caps requested page size at 100 records', () => {
    expect(normalizeInvoicePagination('1', '10000').limitNum).toBe(100);
  });

  test('clamps zero page size to one record', () => {
    expect(normalizeInvoicePagination('1', '0').limitNum).toBe(1);
  });

  test('uses the default page size for malformed or non-string limits', () => {
    expect(normalizeInvoicePagination('1', '25items').limitNum).toBe(50);
    expect(normalizeInvoicePagination('1', ['25']).limitNum).toBe(50);
  });

  test('does not enable pagination for malformed or unsafe page values', () => {
    expect(normalizeInvoicePagination('1abc', '25').isPaginated).toBe(false);
    expect(normalizeInvoicePagination('9007199254740992', '25').isPaginated).toBe(false);
    expect(normalizeInvoicePagination(['1'], '25').isPaginated).toBe(false);
  });
});

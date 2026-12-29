const fs = require('fs');
const path = require('path');
const {
  firstQueryValue,
  readDateRange,
  readSearch,
  hasPagination,
  readPagination,
} = require('../utils/queryParams');

describe('firstQueryValue', () => {
  test('takes the first name that carries a value', () => {
    expect(firstQueryValue({ from: '2026-01-01', startDate: '2025-01-01' }, ['from', 'startDate'])).toBe('2026-01-01');
  });

  test('falls through a name that is absent or empty', () => {
    expect(firstQueryValue({ from: '', startDate: '2025-01-01' }, ['from', 'startDate'])).toBe('2025-01-01');
    expect(firstQueryValue({ from: '   ', startDate: 'x' }, ['from', 'startDate'])).toBe('x');
  });

  test('answers undefined when nobody supplied anything', () => {
    expect(firstQueryValue({}, ['from'])).toBe(undefined);
    expect(firstQueryValue(undefined, ['from'])).toBe(undefined);
  });
});

describe('readDateRange', () => {
  test('the canonical names', () => {
    expect(readDateRange({ from: '2026-04-01', to: '2026-04-30' })).toEqual({ from: '2026-04-01', to: '2026-04-30' });
  });

  test('the older names still work', () => {
    expect(readDateRange({ startDate: '2026-04-01', endDate: '2026-04-30' })).toEqual({
      from: '2026-04-01',
      to: '2026-04-30',
    });
    expect(readDateRange({ dateFrom: '2026-04-01', dateTo: '2026-04-30' })).toEqual({
      from: '2026-04-01',
      to: '2026-04-30',
    });
  });

  test('the canonical name wins when both are sent', () => {
    expect(readDateRange({ from: 'canonical', startDate: 'old', to: 'canonical', endDate: 'old' })).toEqual({
      from: 'canonical',
      to: 'canonical',
    });
  });

  test('one end may stand alone, which is the route\'s business to accept or refuse', () => {
    expect(readDateRange({ from: '2026-04-01' })).toEqual({ from: '2026-04-01', to: undefined });
  });
});

describe('readSearch', () => {
  test.each([
    [{ search: 'paracetamol' }, 'paracetamol'],
    [{ q: 'paracetamol' }, 'paracetamol'],
    [{ query: 'paracetamol' }, 'paracetamol'],
    [{ name: 'paracetamol' }, 'paracetamol'],
    [{}, undefined],
  ])('%p reads as %p', (query, expected) => {
    expect(readSearch(query)).toBe(expected);
  });

  test('search is preferred over the names it replaces', () => {
    expect(readSearch({ search: 'wanted', q: 'ignored' })).toBe('wanted');
  });
});

describe('pagination', () => {
  test('absent means page one at the default size', () => {
    expect(readPagination({})).toEqual({ page: 1, limit: 50, skip: 0, paginated: false });
  });

  test('a requested page is honoured', () => {
    expect(readPagination({ page: '3', limit: '10' })).toEqual({ page: 3, limit: 10, skip: 20, paginated: true });
  });

  test('nonsense and extremes are bounded rather than passed through', () => {
    expect(readPagination({ page: '-2', limit: '0' })).toMatchObject({ page: 1, limit: 50 });
    expect(readPagination({ page: 'abc', limit: 'abc' })).toMatchObject({ page: 1, limit: 50 });
    expect(readPagination({ limit: '1000' })).toMatchObject({ limit: 100 });
    expect(readPagination({}, { defaultLimit: 24, maxLimit: 60 })).toMatchObject({ limit: 24 });
  });

  test('hasPagination notices either name', () => {
    expect(hasPagination({})).toBe(false);
    expect(hasPagination({ page: '1' })).toBe(true);
    expect(hasPagination({ limit: '10' })).toBe(true);
  });
});

describe('the routes the brief named', () => {
  const serverDir = path.join(__dirname, '..');
  const routes = [
    'routes/analytics/analytics.js',
    'routes/finance/creditNotes.js',
    'routes/finance/financialReports.js',
    'routes/finance/generalExpenses.js',
    'routes/finance/payments.js',
    'routes/finance/tally.js',
    'routes/inventory/inventory-entries.js',
    'routes/manufacturing/batchProductions/readViews.js',
    'routes/manufacturing/pharmacopoeia.js',
    'routes/manufacturing/rawMaterials.js',
    'routes/operations/stockMovements.js',
    'routes/portal/portal.js',
    'routes/sales/salesFlex.js',
    'routes/system/system.js',
  ];

  test.each(routes)('%s reads the shared query names', file => {
    const source = fs.readFileSync(path.join(serverDir, file), 'utf8');
    expect(source).toMatch(/utils\/queryParams/);
  });

  test.each(routes)('%s no longer reads a date or search alias on its own', file => {
    const source = fs.readFileSync(path.join(serverDir, file), 'utf8');
    const bareAlias = /req\.query\.(startDate|endDate|dateFrom|dateTo|q|query|name)\b/;
    expect(source).not.toMatch(bareAlias);
  });
});

const { applyInvoiceModeFilter } = require('../utils/invoiceModeFilter');

describe('sale invoice mode filter', () => {
  test('all mode leaves the query unfiltered so dashboard totals include every sale mode', () => {
    expect(applyInvoiceModeFilter({ type: 'sale' }, 'all')).toEqual({ type: 'sale' });
  });

  test('a specific mode remains available to filtered invoice workspaces', () => {
    expect(applyInvoiceModeFilter({ type: 'sale' }, 'regular')).toEqual({ type: 'sale', mode: { $eq: 'regular' } });
    expect(applyInvoiceModeFilter({ type: 'sale' }, 'cash')).toEqual({ type: 'sale', mode: { $eq: 'cash' } });
  });

  test('missing mode preserves all-mode behavior', () => {
    expect(applyInvoiceModeFilter({ type: 'sale' }, undefined)).toEqual({ type: 'sale' });
  });
});

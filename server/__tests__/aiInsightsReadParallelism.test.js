const fs = require('fs');
const path = require('path');

describe('AI insights read parallelism', () => {
  test('starts permitted inventory, manufacturing and customer signal reads in one Promise.all', () => {
    const source = fs.readFileSync(
      path.join(__dirname, '../routes/analytics/analytics.js'),
      'utf8'
    );
    const start = source.indexOf('const [lowStockRows, recentBatches, pastOrders] = await Promise.all([');
    expect(start).toBeGreaterThanOrEqual(0);

    const end = source.indexOf(']);', start);
    expect(end).toBeGreaterThan(start);
    const parallelReads = source.slice(start, end);

    // The inventory read is the canonical low-stock query; it must still start here, in parallel.
    expect(parallelReads).toContain('lowStockProducts()');
    expect(parallelReads).toContain('BatchProduction.find({');
    expect(parallelReads).toContain('loadCustomerOrderFrequency({');
    expect(parallelReads).toContain('canViewInventory');
    expect(parallelReads).toContain('canViewManufacturing');
    expect(parallelReads).toContain('canViewCustomers');
  });
});

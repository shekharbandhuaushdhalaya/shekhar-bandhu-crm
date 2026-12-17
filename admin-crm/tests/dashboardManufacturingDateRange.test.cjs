const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

// Source-level on purpose: the dashboard is a React Native component and the client test
// runner has no renderer. `contains` keeps the expectation readable without escaping braces.
const contains = (haystack, needle) => assert.ok(haystack.includes(needle), `missing: ${needle}`);

// The dashboard is a route plus the sections under features/dashboard, so the source under
// test is the route and every file in that tree joined together.
const readTree = (relative) => {
  const dir = path.join(__dirname, '..', relative);
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return [readTree(path.join(relative, entry.name))];
    return /\.tsx?$/.test(entry.name) ? [fs.readFileSync(full, 'utf8')] : [];
  }).join('\n');
};
const dashboardSource = [
  fs.readFileSync(path.join(__dirname, '../app/index.tsx'), 'utf8'),
  readTree('features/dashboard'),
].join('\n');
const apiSource = fs.readFileSync(path.join(__dirname, '../utils/api/domains/manufacturing.ts'), 'utf8');

test('Manufacturing dashboard date-range controls', () => {
  test('exposes accessible month and quarter batch-start window choices', () => {
    contains(dashboardSource, 'Batch start window:');
    contains(dashboardSource, "{ id: 'thisMonth', label: 'This Month' }");
    contains(dashboardSource, "{ id: 'lastMonth', label: 'Last Month' }");
    contains(dashboardSource, "{ id: 'thisQuarter', label: 'This Quarter' }");
    contains(dashboardSource, 'accessibilityLabel={`${option.label} manufacturing batch start window`}');
    contains(dashboardSource, 'selected={dateRange === option.id}');
  });
  test('requests the selected date bounds and reloads manufacturing analytics when they change', () => {
    contains(dashboardSource, 'getDashboardDateBounds(mfgDateRange)');
    contains(dashboardSource, 'api.getManufacturingAnalytics(from, to, mfgStockSnapshotDate || undefined)');
    contains(dashboardSource, '[activeTab, canViewManufacturingAnalytics, mfgDateRange, mfgStockSnapshotDate]');
    contains(apiSource, 'async function getManufacturingAnalytics(this: ApiClient, from?: string, to?: string, snapshotDate?: string)');
    contains(apiSource, "params.set('from', from)");
    contains(apiSource, "params.set('to', to)");
    contains(apiSource, "params.set('snapshotDate', snapshotDate)");
    contains(apiSource, 'async function getProductionMaterialConsumptionReconciliation(this: ApiClient, from?: string, to?: string, limit = 500)');
    contains(dashboardSource, 'Production material reconciliation');
    contains(dashboardSource, 'getProductionMaterialConsumptionReconciliation(from, to)');
    contains(dashboardSource, 'reconciliationSummary?.discrepancyBatches');
    contains(dashboardSource, 'Stock valuation history');
    contains(dashboardSource, 'Show current stock valuation');
    contains(dashboardSource, 'mfgStockSnapshotDate');
    contains(dashboardSource, 'Show stock valuation snapshot for');
    contains(dashboardSource, 'no historical stock is backfilled');
  });
  test('explains that stock valuation is current-state rather than period-filtered', () => {
    contains(dashboardSource, 'Historical values exist only for days when manufacturing analytics captured a snapshot; no historical stock is backfilled.');
    contains(dashboardSource, 'title="Batch activity"');
    contains(dashboardSource, 'title="Recent batches"');
    contains(dashboardSource, 'accessibilityLabel={`Open manufacturing workspace for batch ${run.batchNo}, ${run.productName}, status ${run.status}`}');
    contains(dashboardSource, 'mfgAnalytics?.yieldStats?.totalWaste');
    contains(dashboardSource, 'title="Quality control status"');
    contains(dashboardSource, 'title="Product production summary"');
    contains(dashboardSource, 'title="Facility / team summary"');
    contains(dashboardSource, 'mfgAnalytics?.productSummary');
    contains(dashboardSource, 'mfgAnalytics?.teamSummary');
    contains(dashboardSource, 'mfgAnalytics?.qcSummary?.pendingQaReview');
  contains(fs.readFileSync(path.join(__dirname, '../components/FilterChip.tsx'), 'utf8'), 'minHeight: 44');
    contains(dashboardSource, 'accessibilityLabel={`Open products for ${item.productName}, ${item.batchCount} batches in selected period`}');
    contains(dashboardSource, 'accessibilityLabel={`Open manufacturing for ${item.manufacturingUnitName}, ${item.batchCount} batches in selected period`}');
  });
});

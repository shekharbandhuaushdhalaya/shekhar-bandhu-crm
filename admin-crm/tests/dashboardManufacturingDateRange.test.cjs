const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

// The dashboard's sections live under features/dashboard, so a screen's source is the
// route file plus that tree. Reading only the route missed every widget it renders.
const readTree = (relativeDir) => {
  const base = path.join(__dirname, '..', relativeDir);
  const out = [];
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.tsx?$/.test(entry.name)) out.push(fs.readFileSync(full, 'utf8'));
  });
  walk(base);
  return out.join('\n');
};

const dashboardSource = [
  fs.readFileSync(path.join(__dirname, '../app/index.tsx'), 'utf8'),
  readTree('features/dashboard'),
].join('\n');
const apiSource = fs.readFileSync(path.join(__dirname, '../utils/api/domains/manufacturing.ts'), 'utf8');

test('exposes accessible month and quarter batch-start window choices', () => {
  assert.ok(dashboardSource.includes('Facility valuation & batch activity'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes("{ id: 'thisMonth', label: 'This month' }"), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes("{ id: 'lastMonth', label: 'Last month' }"), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes("{ id: 'thisQuarter', label: 'This quarter' }"), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('accessibilityLabel={`${option.label} manufacturing batch start window`}'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('selected={dateRange === option.id}'), 'missing in ' + 'dashboardSource');
  });

test('requests the selected date bounds and reloads manufacturing analytics when they change', () => {
  assert.ok(dashboardSource.includes('getDashboardDateBounds(mfgDateRange)'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('api.getManufacturingAnalytics(from, to, mfgStockSnapshotDate || undefined)'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('canViewManufacturingAnalytics, mfgDateRange, mfgStockSnapshotDate'), 'missing in ' + 'dashboardSource');
  assert.ok(apiSource.includes('getManufacturingAnalytics(from?: string, to?: string, snapshotDate?: string)'), 'missing in ' + 'apiSource');
  assert.ok(apiSource.includes("params.set('from', from)"), 'missing in ' + 'apiSource');
  assert.ok(apiSource.includes("params.set('to', to)"), 'missing in ' + 'apiSource');
  assert.ok(apiSource.includes("params.set('snapshotDate', snapshotDate)"), 'missing in ' + 'apiSource');
  assert.ok(apiSource.includes('from?: string, to?: string, limit = 500'), 'missing in ' + 'apiSource');
  assert.ok(dashboardSource.includes('Production material reconciliation'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('getProductionMaterialConsumptionReconciliation(from, to)'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('reconciliationSummary?.discrepancyBatches'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('Stock valuation history'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('Show current stock valuation'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('mfgStockSnapshotDate'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('Show stock valuation snapshot for'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('no historical stock is backfilled'), 'missing in ' + 'dashboardSource');
  });

test('explains that stock valuation is current-state rather than period-filtered', () => {
  assert.ok(dashboardSource.includes('Historical values exist only for days when manufacturing analytics captured a snapshot; no historical stock is backfilled.'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('title="Batch activity"'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('title="Recent batches"'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('accessibilityLabel={`Open manufacturing workspace for batch ${run.batchNo}, ${run.productName}, status ${run.status}`}'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('mfgAnalytics?.yieldStats?.totalWaste'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('title="Quality control status"'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('title="Product production summary"'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('title="Facility / team summary"'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('mfgAnalytics?.productSummary'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('mfgAnalytics?.teamSummary'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('mfgAnalytics?.qcSummary?.pendingQaReview'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('accessibilityLabel={`Open products for ${item.productName}, ${item.batchCount} batches in selected period`}'), 'missing in ' + 'dashboardSource');
  assert.ok(dashboardSource.includes('accessibilityLabel={`Open manufacturing for ${item.manufacturingUnitName}, ${item.batchCount} batches in selected period`}'), 'missing in ' + 'dashboardSource');
  });

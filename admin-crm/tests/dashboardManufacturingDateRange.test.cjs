const fs = require('fs');
const path = require('path');

const dashboardSource = fs.readFileSync(path.join(__dirname, '../app/index.tsx'), 'utf8');
const apiSource = fs.readFileSync(path.join(__dirname, '../utils/api/domains/manufacturing.ts'), 'utf8');

describe('Manufacturing dashboard date-range controls', () => {
  it('exposes accessible month and quarter batch-start window choices', () => {
    expect(dashboardSource).toContain('Batch start window:');
    expect(dashboardSource).toContain("{ id: 'thisMonth', label: 'This Month' }");
    expect(dashboardSource).toContain("{ id: 'lastMonth', label: 'Last Month' }");
    expect(dashboardSource).toContain("{ id: 'thisQuarter', label: 'This Quarter' }");
    expect(dashboardSource).toContain('accessibilityLabel={`${option.label} manufacturing batch start window`}');
    expect(dashboardSource).toContain('accessibilityState={{ selected: dateRange === option.id }}');
  });

  it('requests the selected date bounds and reloads manufacturing analytics when they change', () => {
    expect(dashboardSource).toContain('getDashboardDateBounds(mfgDateRange)');
    expect(dashboardSource).toContain('api.getManufacturingAnalytics(from, to, mfgStockSnapshotDate || undefined)');
    expect(dashboardSource).toContain('expiryAlertDays, mfgDateRange');
    expect(apiSource).toContain('async getManufacturingAnalytics(from?: string, to?: string, snapshotDate?: string)');
    expect(apiSource).toContain("params.set('from', from)");
    expect(apiSource).toContain("params.set('to', to)");
    expect(apiSource).toContain("params.set('snapshotDate', snapshotDate)");
    expect(apiSource).toContain('getProductionMaterialConsumptionReconciliation(from?: string, to?: string, limit = 500)');
    expect(dashboardSource).toContain('Production material reconciliation');
    expect(dashboardSource).toContain('getProductionMaterialConsumptionReconciliation(from, to)');
    expect(dashboardSource).toContain('materialConsumptionReconciliation?.discrepancyBatches');
    expect(dashboardSource).toContain('Stock valuation history');
    expect(dashboardSource).toContain('Show current stock valuation');
    expect(dashboardSource).toContain('mfgStockSnapshotDate');
    expect(dashboardSource).toContain('Show stock valuation snapshot for');
    expect(dashboardSource).toContain('no historical stock is backfilled');
  });

  it('explains that stock valuation is current-state rather than period-filtered', () => {
    expect(dashboardSource).toContain('Historical values exist only for days when manufacturing analytics captured a snapshot; no historical stock is backfilled.');
    expect(dashboardSource).toContain('title="Batch activity"');
    expect(dashboardSource).toContain('title="Recent batches"');
    expect(dashboardSource).toContain('accessibilityLabel={`Open manufacturing workspace for batch ${run.batchNo}, ${run.productName}, status ${run.status}`}');
    expect(dashboardSource).toContain('mfgAnalytics?.yieldStats?.totalWaste');
    expect(dashboardSource).toContain('title="Quality control status"');
    expect(dashboardSource).toContain('title="Product production summary"');
    expect(dashboardSource).toContain('title="Facility / team summary"');
    expect(dashboardSource).toContain('mfgAnalytics?.productSummary');
    expect(dashboardSource).toContain('mfgAnalytics?.teamSummary');
    expect(dashboardSource).toContain('mfgAnalytics?.qcSummary?.pendingQaReview');
    expect(dashboardSource).toContain('flexDirection: isDesktop ? \'row\' : \'column\'');
    expect(dashboardSource).toContain('minHeight: 44, minWidth: 44, justifyContent: \'center\', paddingHorizontal: 12, borderRadius: Radius.sm, backgroundColor: salesDateRange === option.id');
    expect(dashboardSource).toContain('accessibilityLabel={`Open products for ${item.productName}, ${item.batchCount} batches in selected period`}');
    expect(dashboardSource).toContain('accessibilityLabel={`Open manufacturing for ${item.manufacturingUnitName}, ${item.batchCount} batches in selected period`}');
  });
});

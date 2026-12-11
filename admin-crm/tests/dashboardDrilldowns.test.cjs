const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dashboardSections = fs.readdirSync(path.join(__dirname, '../app/dashboard'))
  .filter(file => /\.tsx?$/.test(file))
  .map(file => fs.readFileSync(path.join(__dirname, '../app/dashboard', file), 'utf8'));
const source = [fs.readFileSync(path.join(__dirname, '../app/index.tsx'), 'utf8'), ...dashboardSections].join('\n');
const pulseMetric = fs.readFileSync(path.join(__dirname, '../components/dashboard/DashboardPulseMetric.tsx'), 'utf8');
const overviewWidgets = fs.readFileSync(path.join(__dirname, '../components/dashboard/DashboardOverviewWidgets.tsx'), 'utf8');
const financialWidgets = fs.readFileSync(path.join(__dirname, '../components/dashboard/DashboardFinancialWidgets.tsx'), 'utf8');

test('dashboard pulse metrics expose accessible drilldowns for permitted destinations', () => {
  assert.match(pulseMetric, /function DashboardPulseMetric/);
  assert.match(pulseMetric, /accessibilityRole="button"/);
  assert.match(source, /onPress=\{canViewOrders \? \(\) => router\.push\('\/orders'\) : undefined\}/);
  assert.match(source, /onPress=\{canViewContacts \? \(\) => router\.push\('\/salescrm'\) : undefined\}/);
  assert.match(source, /onPress=\{canViewInventory \? \(\) => router\.push\('\/inventories'\) : undefined\}/);
  assert.match(source, /onPress=\{\(\) => router\.push\('\/reports'\)\}/);
});

test('MR analytics date-window controls announce their selected state', () => {
  assert.match(source, /accessibilityLabel=\{\`\$\{d\.label\} performance window\`\}/);
  assert.match(source, /accessibilityState=\{\{ selected: dateRange === d\.id \}\}/);
});

test('monthly sales financial-year selector exposes expanded and selected accessibility state', () => {
  assert.match(financialWidgets, /accessibilityLabel=\{\`Financial year: \$\{activeFY\}\`\}/);
  assert.match(financialWidgets, /accessibilityState=\{\{ expanded: isDropdownOpen \}\}/);
  assert.match(financialWidgets, /accessibilityLabel=\{\`Select \$\{fy\}\`\}/);
  assert.match(financialWidgets, /accessibilityState=\{\{ selected: activeFY === fy \}\}/);
});

test('dashboard COGS uses date-effective finalized purchase rates for each sale', () => {
  assert.match(source, /getFinalizedSalesCostEstimate\(sales, purchs\)/);
  assert.match(source, /dashboardCostEstimate/);
  assert.doesNotMatch(source, /getLatestPurchaseRates\(purchs\)/);
});

test('overview sales revenue and margin filters expose selected period state', () => {
  assert.match(source, /const \[salesDateRange, setSalesDateRange\] = useState<DashboardDateRange>\('thisMonth'\)/);
  assert.match(source, /getDashboardFinancialSummary\(allSales, allPurchases, allCreditNotes, salesDateRange\)/);
  assert.match(source, /accessibilityLabel=\{\`\$\{option\.label\} sales performance window\`\}/);
  assert.match(source, /accessibilityState=\{\{ selected: salesDateRange === option\.id \}\}/);
  assert.match(source, /helper=\{\`Finalized sales invoices · \$\{salesPeriodLabel\}\`\}/);
});

test('dashboard labels gross profit as an estimate when COGS uses invoice-derived rates', () => {
  assert.match(source, /label="Estimated invoice margin"/);
  assert.match(source, /accessibilityLabel=\{\`Estimated invoice margin/);
});

test('overlapping dashboard refreshes cannot overwrite newer results', () => {
  assert.match(source, /const dashboardLoadSequence = useRef\(0\)/);
  assert.match(source, /const requestId = \+\+dashboardLoadSequence\.current/);
  assert.match(source, /if \(requestId !== dashboardLoadSequence\.current\) return/);
  assert.match(source, /dashboardLoadSequence\.current \+= 1/);
});

test('dashboard revenue and COGS use the period-scoped financial summary while stock value remains disclosed as an estimate', () => {
  assert.match(source, /getDashboardFinancialSummary\(allSales, allPurchases, allCreditNotes, salesDateRange\)/);
  assert.match(source, /getFinalizedSalesCostEstimate\(sales, purchs\)/);
  assert.match(source, /label="Net purchase-cost estimate"/);
  assert.match(source, /All-time purchase invoices less estimated sold-product cost; excludes stock-ledger adjustments and production consumption/);
});

test('dashboard receivables and payables use maintained regular and cash ledger fields', () => {
  assert.match(source, /const recInvoiceSum = sumPartyBalances\(custs\)/);
  assert.match(source, /const payInvoiceSum = sumPartyBalances\(vends\)/);
  assert.doesNotMatch(source, /\.pakkaBalance/);
});

test('invoice-derived dashboard estimates are hidden when invoice permission is absent', () => {
  assert.equal((source.match(/perm\.can\('report:view'\) && canViewInvoices \? <>/g) || []).length, 2);
});

test('dashboard financial estimates display their calculation limitations', () => {
  assert.match(source, /Taxable sales less date-effective invoice-derived purchase-rate cost/);
  assert.match(source, /helper="Purchase invoices less estimated sold-product cost; excludes stock-ledger adjustments and production consumption"/);
});

test('period summary applies finalized taxable-base credit/debit note adjustments', () => {
  const summary = fs.readFileSync(path.join(__dirname, '../utils/dashboardFinancialSummary.ts'), 'utf8');
  assert.match(summary, /sumFinalizedNoteAdjustments\(periodNotes, 'Customer', 'credit_note'\)/);
  assert.match(summary, /sumFinalizedNoteAdjustments\(periodNotes, 'Customer', 'debit_note'\)/);
  assert.match(summary, /sumFinalizedNoteAdjustments\(periodNotes, 'Vendor', 'credit_note'\)/);
  assert.match(summary, /sumFinalizedNoteAdjustments\(periodNotes, 'Vendor', 'debit_note'\)/);
});

test('dashboard collections and vendor payments use the selected period and payment permission', () => {
  assert.match(source, /setPaymentSummary\(null\);\s*setPaymentSummaryError\(null\);\s*const \{ from, to \} = getDashboardDateBounds\(salesDateRange\)/);
  assert.match(source, /api\.getPaymentSummary\(from!, to!\)/);
  assert.match(source, /canViewReports && canViewPayments \? <MetricTile label="Collections"/);
  assert.match(source, /canViewReports && canViewPayments \? <MetricTile label="Vendor payments"/);
  assert.match(source, /Financial period \(sales & payments\):/);
});

test('dashboard distinguishes current party balances from period-scoped sales and payments', () => {
  assert.match(source, /Current outstanding customer balances/);
  assert.match(source, /Current outstanding vendor balances/);
  assert.match(source, /canViewReports && canViewVendors && canViewPayments \? <MetricTile label="Payables"/);
  assert.match(source, /router\.push\('\/parties\/vendors'\)/);
  assert.match(source, /Financial period \(sales & payments\):/);
});


test('finished-goods expiry alerts support 30, 60 and 90 day windows with accessible selected state', () => {
  assert.match(source, /const \[expiryAlertDays, setExpiryAlertDays\] = useState<30 \| 60 \| 90>\(60\)/);
  assert.match(source, /api\.getFinishedGoodsExpiryAlerts\(expiryAlertDays\)/);
  assert.match(source, /\(\[30, 60, 90\] as const\)\.map\(\(days\) =>/);
  assert.match(source, /accessibilityLabel=\{\`Show expiry alerts for the next \$\{days\} days\`\}/);
  assert.match(source, /accessibilityState=\{\{ selected: expiryAlertDays === days \}\}/);
  assert.match(source, /retryDeferredLoad\('expiry'\)/);
});


test('dashboard overview widgets remain isolated from the route module', () => {
  const widgets = overviewWidgets;
  for (const component of ['PipelineChart', 'ActivityFeed', 'LowStockAlerts', 'ExpiryAlerts']) {
    assert.match(widgets, new RegExp('export function ' + component + '\\b'));
    assert.match(source, new RegExp(component));
  }
  assert.doesNotMatch(source, /function (?:PipelineChart|ActivityFeed|LowStockAlerts|ExpiryAlerts)\s*\(/);
});


test('dashboard financial charts are isolated in their own component module', () => {
  const financialWidgets = fs.readFileSync(path.join(__dirname, '../components/dashboard/DashboardFinancialWidgets.tsx'), 'utf8');
  for (const component of ['MonthlySalesWidget', 'RadialOverviewChart']) {
    assert.match(financialWidgets, new RegExp('export function ' + component + '\\b'));
    assert.match(source, new RegExp(component));
    assert.doesNotMatch(source, new RegExp('function ' + component + '\\s*\\('));
  }
});


test('non-overview dashboard analytics tabs are loaded as separate on-demand chunks', () => {
  const dashboard = fs.readFileSync(path.join(__dirname, '../app/index.tsx'), 'utf8');
  for (const moduleName of ['FullMrAnalyticsTab', 'FullManufacturingAnalyticsTab', 'DashboardMarketingAnalyticsTab']) {
    assert.match(dashboard, new RegExp('const ' + moduleName + ' = lazy\\(\\(\\) => import\\('));
    assert.doesNotMatch(dashboard, new RegExp('import ' + moduleName + ' from'));
  }
  assert.match(dashboard, /<Suspense fallback=\\{<WorkspaceLoading title="Loading dashboard view/);
  assert.match(dashboard, /activeTab === 'mr_analytics'/);
  assert.match(dashboard, /activeTab === 'manufacturing_analytics'/);
});

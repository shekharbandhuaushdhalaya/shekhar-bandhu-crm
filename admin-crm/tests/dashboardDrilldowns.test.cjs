const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const filterChipSource = fs.readFileSync(
  path.join(__dirname, '..', 'components', 'FilterChip.tsx'),
  'utf8',
);
const filterDropdownSource = fs.readFileSync(
  path.join(__dirname, '..', 'components', 'FilterDropdown.tsx'),
  'utf8',
);

const readSection = dir => {
  const abs = path.join(__dirname, dir);
  if (!fs.existsSync(abs)) return [];
  return fs.readdirSync(abs)
    .filter(file => /\.tsx?$/.test(file))
    .map(file => fs.readFileSync(path.join(abs, file), 'utf8'));
};
const dashboardSections = [...readSection('../app/dashboard'), ...readSection('../features/dashboard')];
const source = [fs.readFileSync(path.join(__dirname, '../app/index.tsx'), 'utf8'), ...dashboardSections].join('\n');
const metricTile = fs.readFileSync(path.join(__dirname, '../components/WorkspacePrimitives.tsx'), 'utf8');
const overviewWidgets = fs.readFileSync(path.join(__dirname, '../components/dashboard/DashboardOverviewWidgets.tsx'), 'utf8');
const financialWidgets = fs.readFileSync(path.join(__dirname, '../components/dashboard/DashboardFinancialWidgets.tsx'), 'utf8');

test('dashboard pulse metrics expose accessible drilldowns for permitted destinations', () => {
  assert.match(metricTile, /export function MetricTile/);
  assert.match(metricTile, /accessibilityRole="button"/);
  assert.match(metricTile, /accessibilityLabel=\{labelText\}/, 'a drilldown tile is named by its label and value');
  assert.match(source, /onPress=\{canViewOrders \? \(\) => router\.push\('\/orders'\) : undefined\}/);
  assert.match(source, /onPress=\{canViewContacts \? \(\) => router\.push\('\/salescrm'\) : undefined\}/);
  assert.match(source, /onPress=\{canViewInventory \? \(\) => router\.push\('\/inventories'\) : undefined\}/);
  assert.match(source, /onPress=\{\(\) => router\.push\('\/invoices\/sale'\)\}/);
});

test('MR analytics date-window controls announce their selected state', () => {
  const chip = fs.readFileSync(path.join(__dirname, '../components/FilterChip.tsx'), 'utf8');
  assert.match(source, /accessibilityLabel=\{\`\$\{d\.label\} performance window\`\}/);
  assert.match(source, /<FilterChip[\s\S]{0,200}selected=\{dateRange === d\.id\}/);
  assert.match(chip, /accessibilityState=\{\{ selected, disabled: Boolean\(disabled\) \}\}/);
});

test('monthly sales financial-year selector exposes expanded and selected accessibility state', () => {
  // The trigger and the option rows are FilterDropdown's, so the widget only supplies the year.
  // The server answers the year, so the trigger shows its label and the id is the start year.
  assert.match(financialWidgets, /<FilterDropdown[\s\S]{0,400}?label=\{activeFY\}[\s\S]{0,400}?selectedId=\{String\(fy\)\}/);
  assert.match(financialWidgets, /accessibilityLabel=\{\`Financial year: \$\{activeFY\}\`\}/);
  assert.match(filterDropdownSource, /accessibilityState=\{\{ expanded: open \}\}/);
  assert.match(filterDropdownSource, /accessibilityState=\{\{ selected: isSelected \}\}/);
});

test('the invoice-derived cost estimate survives only on the stock-value figure, computed server-side', () => {
  const service = fs.readFileSync(
    path.join(__dirname, '../../server/services/dashboardFinancialsService.js'),
    'utf8',
  );
  assert.match(source, /const assetValue = financials\?\.netPurchaseCostEstimate \?\? 0/);
  assert.match(service, /netPurchaseCostEstimate: round2\(Math\.max\(0, purchaseInvoicesValue - salesCostEstimate\)\)/);
  // The books never reach the browser: only the estimate does.
  assert.doesNotMatch(source, /getFinalizedSalesCostEstimate|purchaseInvoiceSum/);
  assert.doesNotMatch(source, /getPurchaseInvoices\('', 'all'\)/);
});

test('overview sales revenue filter exposes selected period state', () => {
  assert.match(source, /const \[salesDateRange, setSalesDateRange\] = useState<DashboardDateRange>\('thisMonth'\)/);
  assert.match(source, /api\.getDashboardFinancials\(salesDateRange, chartFy\)/);
  assert.match(source, /accessibilityLabel=\{\`\$\{option\.label\} sales performance window\`\}/);
  assert.match(source, /selected=\{salesDateRange === option\.id\}/);
  assert.match(filterChipSource, /accessibilityState=\{\{ selected, disabled: Boolean\(disabled\) \}\}/);
  assert.match(source, /helper=\{\`Finalized sales invoices · \$\{salesPeriodLabel\}\`\}/);
});

test('the dashboard publishes no profit figure of its own', () => {
  assert.doesNotMatch(source, /Estimated invoice margin/);
  assert.doesNotMatch(source, /grossProfit|grossMargin/);
  const accounting = fs.readFileSync(
    path.join(__dirname, '../screens/integrated/RouteScreen_accounting.tsx'),
    'utf8',
  );
  assert.match(accounting, /ProfitAndLossView/);
});

test('overlapping dashboard refreshes cannot overwrite newer results', () => {
  const retained = fs.readFileSync(path.join(__dirname, '../utils/useRetainedQuery.ts'), 'utf8');
  assert.match(source, /useRetainedQuery\(/);
  assert.match(retained, /const requestRef = useRef\(0\)/);
  assert.match(retained, /const requestId = \+\+requestRef\.current/);
  assert.match(retained, /if \(requestId !== requestRef\.current\) return/);
});

test('dashboard revenue is period-scoped while stock value remains disclosed as an estimate', () => {
  assert.match(source, /api\.getDashboardFinancials\(salesDateRange, chartFy\)/);
  assert.match(source, /netPurchaseCostEstimate/);
  assert.match(source, /label="Net purchase-cost estimate"/);
  assert.match(source, /All-time purchase invoices less estimated sold-product cost; excludes stock-ledger adjustments and production consumption/);
});

test('dashboard receivables and payables use maintained regular and cash ledger fields', () => {
  // The sum moved into GET /dashboard/summary so the screen stops reading both party
  // masters; the fields it adds are still the maintained pair, never the retired one.
  const route = fs.readFileSync(path.join(__dirname, '../../server/routes/analytics/dashboard.js'), 'utf8');
  assert.match(route, /\$ifNull: \['\$regularBalance', 0\]/);
  assert.match(route, /\$ifNull: \['\$cashBalance', 0\]/);
  assert.doesNotMatch(route, /pakkaBalance/);
  assert.match(source, /api\.getDashboardSummary\(\)/);
  assert.doesNotMatch(source, /\.pakkaBalance/);
});

test('the invoice-derived stock-value estimate is hidden when invoice permission is absent', () => {
  assert.equal((source.match(/perm\.can\('report:view'\) && canViewInvoices \? <MetricTile/g) || []).length, 1);
});

test('the remaining dashboard estimate displays its calculation limitations', () => {
  assert.doesNotMatch(source, /date-effective invoice-derived purchase-rate cost/);
  assert.match(source, /helper="Purchase invoices less estimated sold-product cost; excludes stock-ledger adjustments and production consumption"/);
});

test('period revenue applies finalized customer note adjustments only', () => {
  const service = fs.readFileSync(
    path.join(__dirname, '../../server/services/dashboardFinancialsService.js'),
    'utf8',
  );
  assert.match(service, /status: 'finalized', partyType: 'Customer', type: 'credit_note'/);
  assert.match(service, /status: 'finalized', partyType: 'Customer', type: 'debit_note'/);
  // Vendor notes adjusted the retired cost estimate, not revenue.
  assert.doesNotMatch(service, /partyType: 'Vendor'.*totalAmount/);
});

test('dashboard collections and vendor payments use the selected period and payment permission', () => {
  assert.match(source, /`dashboard:payments:\$\{salesDateRange\}`/);
  assert.match(source, /const \{ from, to \} = getDashboardDateBounds\(salesDateRange\)/);
  assert.match(source, /api\.getPaymentSummary\(from!, to!\)/);
  assert.match(source, /canViewReports && canViewPayments \? <MetricTile label="Collections"/);
  assert.match(source, /canViewReports && canViewPayments \? <MetricTile label="Vendor payments"/);
  assert.match(source, /Sales & payments this period/);
});

test('dashboard distinguishes current party balances from period-scoped sales and payments', () => {
  assert.match(source, /Current outstanding customer balances/);
  assert.match(source, /Current outstanding vendor balances/);
  assert.match(source, /canViewReports && canViewVendors && canViewPayments \? <MetricTile label="Payables"/);
  assert.match(source, /router\.push\('\/parties\/vendors'\)/);
  assert.match(source, /Sales & payments this period/);
});


test('finished-goods expiry alerts support 30, 60 and 90 day windows with accessible selected state', () => {
  assert.match(source, /const \[expiryAlertDays, setExpiryAlertDays\] = useState<30 \| 60 \| 90>\(60\)/);
  assert.match(source, /api\.getFinishedGoodsExpiryAlerts\(expiryAlertDays\)/);
  assert.match(source, /\(\[30, 60, 90\] as const\)\.map\(\(days\) =>/);
  assert.match(source, /accessibilityLabel=\{\`Show expiry alerts for the next \$\{days\} days\`\}/);
  assert.match(source, /selected=\{expiryAlertDays === days\}/);
  assert.match(filterChipSource, /accessibilityState=\{\{ selected, disabled: Boolean\(disabled\) \}\}/);
  assert.match(source, /onRetry=\{reloadExpiryAlerts\}/);
});


test('dashboard overview widgets remain isolated from the route module', () => {
  const widgets = overviewWidgets;
  for (const component of ['LowStockAlerts', 'ExpiryAlerts']) {
    assert.match(widgets, new RegExp('export function ' + component + '\\b'));
  }
  assert.match(source, /LowStockAlerts/);
  assert.match(source, /ExpiryAlerts/);
  assert.doesNotMatch(source, /function (?:PipelineChart|ActivityFeed|LowStockAlerts|ExpiryAlerts)\s*\(/);
  assert.doesNotMatch(widgets, /export function (?:PipelineChart|ActivityFeed)\b/);
});


test('dashboard financial charts are isolated in their own component module', () => {
  const financialWidgets = fs.readFileSync(path.join(__dirname, '../components/dashboard/DashboardFinancialWidgets.tsx'), 'utf8');
  assert.match(financialWidgets, /export function MonthlySalesWidget\b/);
  assert.doesNotMatch(source, /function MonthlySalesWidget\s*\(/);
  assert.match(source, /MonthlySalesWidget/);
  assert.doesNotMatch(financialWidgets, /export function RadialOverviewChart\b/);
});


test('non-overview dashboard analytics tabs are loaded as separate on-demand chunks', () => {
  const dashboard = fs.readFileSync(path.join(__dirname, '../app/index.tsx'), 'utf8');
  for (const moduleName of ['FullMrAnalyticsTab', 'FullManufacturingAnalyticsTab', 'DashboardMarketingAnalyticsTab']) {
    assert.match(dashboard, new RegExp('const ' + moduleName + ' = lazy\\(\\(\\) => import\\('));
    assert.doesNotMatch(dashboard, new RegExp('import ' + moduleName + ' from'));
  }
  assert.match(dashboard, /<Suspense fallback=\{<WorkspaceLoading title="Loading dashboard view/);
  assert.match(dashboard, /activeTab === 'mr_analytics'/);
  assert.match(dashboard, /activeTab === 'manufacturing_analytics'/);
});

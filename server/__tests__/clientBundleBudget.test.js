const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..', '..');
const read = (relative) => fs.readFileSync(path.join(REPO, relative), 'utf8');
const readJson = (relative) => JSON.parse(read(relative));

describe('client bundle budget', () => {
  const budget = readJson('performance-budget.json');
  const clientPackage = readJson('admin-crm/package.json');
  const metricsScript = read('admin-crm/scripts/performance-bundle-metrics.cjs');

  test('the entry ceiling is 720 KiB and the check runs in CI', () => {
    expect(budget.budgets.initialJavaScriptGzipBytes).toBe(720 * 1024);
    expect(budget.enforceInCi).toBe(true);
  });

  test('the total export ceiling is still 6 MiB', () => {
    expect(budget.budgets.totalExportBytes).toBe(6 * 1024 * 1024);
  });

  test('the client exposes the two commands the check needs', () => {
    expect(clientPackage.scripts.bundle).toBe('node scripts/performance-bundle-metrics.cjs');
    expect(clientPackage.scripts.budget).toBe('node scripts/performance-bundle-metrics.cjs --check');
  });

  test('the metrics script reads this budget and fails on an overflow', () => {
    expect(metricsScript).toContain("path.join(ROOT, '..', 'performance-budget.json')");
    expect(metricsScript).toContain('initialJavaScriptGzipBytes');
    expect(metricsScript).toContain('totalExportBytes');
    expect(metricsScript).toContain('BUDGET_FAIL');
    expect(metricsScript).toContain('process.exitCode = 1');
  });

  test('the recorded measurement sits under the ceiling', () => {
    expect(budget.measured.entryJavaScriptGzipBytes).toBeLessThanOrEqual(budget.budgets.initialJavaScriptGzipBytes);
    expect(budget.measured.totalExportBytes).toBeLessThanOrEqual(budget.budgets.totalExportBytes);
  });

  test('the customer 360 dialog is loaded on first open, not in the shell', () => {
    const screen = read('admin-crm/app/parties/customers.tsx');
    expect(screen).toContain("React.lazy(() => import('../../features/parties/customers/modals/CustomerDetailModal'))");
    expect(screen).not.toContain("import CustomerDetailModal from '../../features/parties/customers/modals/CustomerDetailModal'");
  });
});

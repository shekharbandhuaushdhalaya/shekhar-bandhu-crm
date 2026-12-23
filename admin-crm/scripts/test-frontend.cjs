const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const outputDir = path.join(root, '.test-dist');
const compiler = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  return result.status === null ? 1 : result.status;
}

let exitCode = 1;
try {
  const compileStatus = run(process.execPath, [
    compiler,
    '--target', 'ES2020',
    '--module', 'commonjs',
    '--moduleResolution', 'node',
    '--jsx', 'react',
    '--esModuleInterop',
    '--strict',
    '--skipLibCheck',
    '--outDir', outputDir,
    'utils/gst.ts',
    'utils/string.ts',
    'utils/printHtmlSecurity.ts',
    'utils/printTheme.ts',
    'utils/webPrint.ts',
    'utils/ayurvedicHerbs.ts',
    'utils/status.ts',
    'utils/dashboardDateRanges.ts',
    'utils/dashboardValuation.ts',
    'utils/dashboardFinancials.ts',
    'utils/dashboardCostEstimate.ts',
    'utils/dashboardFinancialSummary.ts',
    'utils/avatar.ts',
    'utils/api.ts',
    'utils/invoiceMath.ts',
    'utils/invoiceLineModel.ts',
    'utils/listEnvelope.ts',
    'utils/socket.ts',
    'utils/format.ts',
    'utils/lookup.ts',
    'utils/approvalDecision.ts',
    'utils/creditBlock.ts',
    'constants/creditControl.ts',
    'constants/licences.ts',
    'utils/globalSearch.ts',
    'utils/workspaceProfile.ts',
    'utils/workspaceRoutePills.ts',
    'utils/appEventNames.ts',
    'utils/offlineQueue.ts',
    'utils/crashReporter.ts',
    'utils/retainedQuery.ts',
    'features/products/productFormPayload.ts',
    'features/manufacturing/coaResults.ts',
    'features/accounting/accountingRange.ts',
    'features/payments/runs/paymentRunView.ts',
    'constants/manufacturingTabs.ts',
    'constants/routes.ts',
    'components/ErrorBoundary.tsx'
  ]);

  if (compileStatus !== 0) {
    exitCode = compileStatus;
  } else {
    // Discovered, not listed: a hand-maintained list silently skips any test file a later
    // change adds, and the README's "N test files" then describes files that never run.
    const testFiles = fs
      .readdirSync(path.join(root, 'tests'))
      .filter(name => name.endsWith('.test.cjs'))
      .sort()
      .map(name => path.join('tests', name));
    exitCode = run(process.execPath, ['--test', ...testFiles]);
  }
} finally {
  fs.rmSync(outputDir, { recursive: true, force: true });
}

process.exitCode = exitCode;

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
    'utils/appEventNames.ts',
    'utils/offlineQueue.ts',
    'utils/retainedQuery.ts',
    'features/products/productFormPayload.ts',
    'features/manufacturing/coaResults.ts',
    'features/accounting/accountingRange.ts',
    'constants/manufacturingTabs.ts',
    'constants/routes.ts',
    'components/ErrorBoundary.tsx'
  ]);

  if (compileStatus !== 0) {
    exitCode = compileStatus;
  } else {
    exitCode = run(process.execPath, [
      '--test',
      'tests/gst.test.cjs',
      'tests/approvalDecision.test.cjs',
      'tests/creditBlock.test.cjs',
      'tests/licences.test.cjs',
      'tests/globalSearch.test.cjs',
      'tests/uiConformance.test.cjs',
      'tests/layoutShell.test.cjs',
      'tests/string.test.cjs',
      'tests/printHtmlSecurity.test.cjs',
      'tests/printLazyLoad.test.cjs',
      'tests/vectorIconResolver.test.cjs',
      'tests/ayurvedicHerbs.test.cjs',
      'tests/productFormPayload.test.cjs',
      'tests/coaResults.test.cjs',
      'tests/status.test.cjs',
      'tests/dashboardDateRanges.test.cjs',
      'tests/dashboardValuation.test.cjs',
      'tests/dashboardFinancials.test.cjs',
      'tests/dashboardCostEstimate.test.cjs',
      'tests/dashboardFinancialSummary.test.cjs',
      'tests/dashboardDrilldowns.test.cjs',
      'tests/routes.test.cjs',
      'tests/workspaceAccessibility.test.cjs',
      'tests/workspaceRouteLazyLoad.test.cjs',
      'tests/themeContrast.test.cjs',
      'tests/avatar.test.cjs',
      'tests/storageSecurity.test.cjs',
      'tests/format.test.cjs',
      'tests/manufacturingTabs.test.cjs',
      'tests/loaderOverlay.test.cjs',
      'tests/inventoryReconciliation.test.cjs',
      'tests/errorBoundary.test.cjs',
      'tests/deploymentSecurityHeaders.test.cjs',
      'tests/bmrPrintSecurity.test.cjs',
      'tests/pageHeader.test.cjs',
      'tests/apiCache.test.cjs',
      'tests/apiErrors.test.cjs',
      'tests/apiBaseUrl.test.cjs',
      'tests/socketUrl.test.cjs',
      'tests/lookup.test.cjs',
      'tests/workspaceProfile.test.cjs',
      'tests/appEvents.test.cjs',
      'tests/offlineQueue.test.cjs',
      'tests/retainedQuery.test.cjs',
      'tests/apiRegistry.test.cjs',
      'tests/invoiceMath.test.cjs',
      'tests/invoiceLineModel.test.cjs',
      'tests/listEnvelope.test.cjs',
      'tests/permissionUsage.test.cjs',
      'tests/apiTypingRatchet.test.cjs',
      'tests/workspaceWritePaths.test.cjs',
      'tests/accountsCockpit.test.cjs',
      'tests/lintGate.test.cjs',
      'tests/relativeImportResolution.test.cjs',
      'tests/permissionKeys.test.cjs',
      'tests/anyRatchet.test.cjs',
      'tests/tableDensity.test.cjs',
      'tests/accountingRange.test.cjs',
      'tests/rowActionMenu.test.cjs'
    ]);
  }
} finally {
  fs.rmSync(outputDir, { recursive: true, force: true });
}

process.exitCode = exitCode;

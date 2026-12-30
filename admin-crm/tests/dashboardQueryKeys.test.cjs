/**
 * The dashboard asks two questions whose answers depend on permissions that arrive after
 * the first paint. A retained query only re-runs when its key changes, so a literal key
 * froze the first, permissionless answer: the revenue tile read ₹0 until the screen was
 * left and re-entered. The key carries the permission status.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const keysSource = fs.readFileSync(path.join(__dirname, '..', 'utils', 'dashboardQueryKeys.ts'), 'utf8');
const screen = fs.readFileSync(path.join(__dirname, '..', 'app', 'index.tsx'), 'utf8');

test('the dashboard query keys are a function of the permission status', () => {
  assert.match(keysSource, /export function dashboardQueryKeys\(\s*status: PermissionStatus/);
  assert.match(keysSource, /overview: `dashboard:overview:\$\{status\}`/);
  // The money summaries are one question per period and chart year, so the key names both.
  assert.match(keysSource, /financials: \(range, fy\) => `dashboard:financials:\$\{status\}:\$\{range\}:\$\{fy \?\? 'current'\}`/);
});

test('the dashboard passes those keys to both retained queries', () => {
  assert.match(screen, /const queryKeys = dashboardQueryKeys\(perm\.status\)/);
  assert.match(screen, /useRetainedQuery\(\s*queryKeys\.overview,/);
  assert.match(screen, /useRetainedQuery\(\s*queryKeys\.financials\(salesDateRange, chartFy\),/);
  assert.doesNotMatch(screen, /useRetainedQuery\(\s*'dashboard:/);
});

test('the loaders read the same permissions the key names', () => {
  assert.match(screen, /const canQueryAnalytics = perm\.can\('analytics:query'\)/);
  assert.match(screen, /const canViewInvoices = perm\.can\('invoice:view'\)/);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (relativePath) => fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');

// Screens keep the route in app/ and their sections, hooks and modals in the mirrored
// features/ tree, so a screen's source is the route file plus every file under that tree.
const readScreen = (relativePath, extraDirs = []) => {
  const sections = [read(relativePath)];
  const base = path.join(__dirname, '..', relativePath.replace(/\.tsx?$/, ''));
  const mirrored = base.replace(`${path.sep}app${path.sep}`, `${path.sep}features${path.sep}`);
  const walk = current => fs.readdirSync(current, { withFileTypes: true }).forEach(entry => {
    const entryPath = path.join(current, entry.name);
    if (entry.isDirectory()) walk(entryPath);
    else if (/\.tsx?$/.test(entry.name)) sections.push(fs.readFileSync(entryPath, 'utf8'));
  });
  const extra = extraDirs.map(d => path.join(__dirname, '..', d));
  for (const dir of new Set([base, mirrored, path.dirname(base), path.dirname(mirrored), ...extra])) {
    if (dir !== base && fs.existsSync(dir)) walk(dir);
  }
  return sections.join('\n');
};

test('dashboard overview widgets are extracted and remain in the dashboard component layer', () => {
  const route = read('app/index.tsx');
  const widgets = read('components/dashboard/DashboardOverviewWidgets.tsx');
  for (const name of ['LowStockAlerts', 'ExpiryAlerts']) {
    assert.match(widgets, new RegExp('export function ' + name + '\\b'));
    assert.doesNotMatch(route, new RegExp('function ' + name + '\\s*\\('));
  }
  assert.match(route, /LowStockAlerts/);
  assert.match(route, /ExpiryAlerts/);
  // The pipeline chart and activity feed were exported but never rendered, and
  // the route still fetched activities for them. Neither may come back unused.
  assert.doesNotMatch(widgets, /export function (?:PipelineChart|ActivityFeed)\b/);
  assert.doesNotMatch(route, /getActivities/);
});

// These four screens used to hand-roll a request counter per load. That rule now lives in
// useRetainedQuery/useRetainedList, so the screens are checked for delegating to it instead
// of re-growing a private copy, and the hook is checked for the rule itself.
test('the retained-query hook is the one place that decides which response may paint', () => {
  const hook = read('utils/useRetainedQuery.ts');
  assert.match(hook, /const requestId = \+\+requestRef\.current/);
  assert.match(hook, /if \(requestId !== requestRef\.current\) return/);
  assert.match(hook, /current\.key === key/);
});

test('compliance loads through the retained-query hook and offers an actual retry action', () => {
  const source = read('screens/integrated/RouteScreen_compliance.tsx');
  assert.match(source, /useRetainedQuery\(/);
  assert.doesNotMatch(source, /RequestRef = useRef\(0\)/);
  assert.match(source, /Retry compliance records/);
  assert.match(source, /onPress=\{\(\) => void load\(\)\}/);
});

test('medical representative loads go through the retained hooks', () => {
  const source = readScreen('app/medicalreps/index.tsx');
  assert.match(source, /useRetainedList</);
  assert.doesNotMatch(source, /mrRequestRef/);
});

test('campaign list and social-account requests are invalidated when their effects clean up', () => {
  const source = readScreen('screens/integrated/RouteScreen_campaigns.tsx', ['features/campaigns']);
  assert.match(source, /useRetainedList</);
  assert.match(source, /return \(\) => \{ socialAccountsRequestRef\.current \+= 1; \}/);
  assert.match(source, /requestId === socialAccountsRequestRef\.current/);
});

test('GRN and incoming-QC pending list/detail requests are invalidated on unmount', () => {
  const grn = read('screens/integrated/RouteScreen_grn.tsx');
  const qc = read('screens/integrated/RouteScreen_incoming-qc.tsx');
  assert.match(grn, /useRetainedList</);
  assert.match(grn, /detailRequestSequence\.current \+= 1/);
  assert.match(qc, /useRetainedList</);
  assert.match(qc, /useRetainedQuery\(/);
});

test('MR removal confirmation accurately describes history-preserving deactivation', () => {
  const source = readScreen('app/medicalreps/index.tsx');
  assert.match(source, /Deactivate Medical Representative/);
  assert.match(source, /revokes the representative’s access and ends active assignments/);
  assert.match(source, /MR deactivated; operational history retained/);
  assert.doesNotMatch(source, /permanently delete this representative/);
});

test('MR dashboard distinguishes order enquiries from invoiced sales and does not invent ROI', () => {
  const source = readScreen('app/medicalreps/index.tsx');
  assert.match(source, /Order enquiries/);
  assert.match(source, /Net invoiced sales/);
  assert.match(source, /ROI unavailable — cost policy incomplete/);
  assert.match(source, /Not configured/);
  assert.doesNotMatch(source, /const roi = m\.expenses > 0/);
});

test('desktop sidebar keeps one row per workspace and filters by permission', () => {
  const source = read('components/Sidebar.tsx');
  // One navigation surface: workspaces only, no child rows and no expand chevron.
  assert.match(source, /!item\.permission \|\| perm\.can\(item\.permission\)/);
  assert.match(source, /accessibilityState=\{\{ selected: isActive \}\}/);
  assert.doesNotMatch(source, /accessibilityState=\{\{ expanded \}\}/);
  assert.doesNotMatch(source, /visibleItems\.map\(item =>/);
});

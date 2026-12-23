const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('promoted rows are real routes, and they keep the registry gate', () => {
  const sidebar = read('components/Sidebar.tsx');
  const routes = read('constants/routes.ts');
  const listed = sidebar.match(/const PROMOTED_PATHS = \[([\s\S]*?)\];/)[1];
  const paths = [...listed.matchAll(/'([^']+)'/g)].map(m => m[1]);

  assert.ok(paths.length >= 2, 'the column promotes at least a couple of pages');
  for (const route of paths) {
    assert.match(routes, new RegExp(`path: '${route.replace(/[/]/g, '\\/')}'`), `${route} must exist in the registry`);
  }
  // A lifted row is gated exactly like the group it came from, or it offers a page the
  // role cannot read.
  assert.match(sidebar, /if \(!isRouteAllowedForProfile\(profile, path\)\) return null;/);
  assert.match(sidebar, /if \(route\.permission && !perm\.can\(route\.permission\)\) return null;/);
});

test('the group gives up its highlight while a promoted page is open', () => {
  const sidebar = read('components/Sidebar.tsx');
  assert.match(sidebar, /const promotedActive = promoted\.filter\(\(entry\) => entry\.active\)/);
  assert.match(sidebar, /isActive\(item\.route, item\.params\) && !promotedActive\.includes/);
});

test('rail rows pin their own alignment', () => {
  const sidebar = read('components/Sidebar.tsx');
  const row = sidebar.match(/\n    row: \{([\s\S]*?)\n    \},/)[1];
  // PressableOpacity ships `justifyContent: 'center'` as a base style, so a row that
  // stays silent about it renders centred no matter what padding it sets.
  assert.match(row, /justifyContent: 'flex-start'/);
});

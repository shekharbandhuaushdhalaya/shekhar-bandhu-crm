const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MANUFACTURING_TABS,
  DEFAULT_MANUFACTURING_TAB,
  parseManufacturingTab,
} = require('../.test-dist/constants/manufacturingTabs.js');
const { APP_ROUTES, APP_NAV_GROUPS, getRouteTitle } = require('../.test-dist/constants/routes.js');

test('parseManufacturingTab accepts every known tab', () => {
  for (const tab of MANUFACTURING_TABS) assert.equal(parseManufacturingTab(tab.id), tab.id);
});

test('parseManufacturingTab falls back to the default for missing or unknown values', () => {
  for (const value of [undefined, null, '', 'unknown', 42, {}]) {
    assert.equal(parseManufacturingTab(value), DEFAULT_MANUFACTURING_TAB);
  }
});

test('parseManufacturingTab uses the first value of a repeated URL parameter', () => {
  assert.equal(parseManufacturingTab(['batches', 'units']), 'batches');
  assert.equal(parseManufacturingTab(['nope', 'units']), DEFAULT_MANUFACTURING_TAB);
});

test('tab ids and labels are unique', () => {
  assert.equal(new Set(MANUFACTURING_TABS.map(t => t.id)).size, MANUFACTURING_TABS.length);
  assert.equal(new Set(MANUFACTURING_TABS.map(t => t.label)).size, MANUFACTURING_TABS.length);
});

test('manufacturing tabs stay available as deep links with one canonical sidebar entry', () => {
  const group = APP_NAV_GROUPS.find(g => g.key === 'inventory');
  const sidebarEntries = group.items.filter(r => r.path === '/manufacturing');
  assert.equal(sidebarEntries.length, 1);
  assert.equal(sidebarEntries[0].title, 'Manufacturing & BMR');
  assert.equal(sidebarEntries[0].params, undefined);

  const deepLinks = APP_ROUTES.filter(r => r.path === '/manufacturing' && r.params?.tab);
  assert.deepEqual(deepLinks.map(r => r.params.tab).sort(), MANUFACTURING_TABS.map(t => t.id).sort());
  for (const entry of deepLinks) assert.equal(entry.permission, 'manufacturing:view');
});

test('the canonical manufacturing page entry belongs to Stock & Production and keeps the page title', () => {
  const canonical = APP_ROUTES.filter(r => r.path === '/manufacturing' && !r.params);
  assert.equal(canonical.length, 1);
  assert.equal(canonical[0].navigationGroup, 'inventory');
  assert.equal(getRouteTitle('/manufacturing'), 'Manufacturing & BMR');
});

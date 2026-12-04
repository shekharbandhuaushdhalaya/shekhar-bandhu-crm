const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { APP_ROUTES, NAVIGATION_GROUPS, APP_NAV_GROUPS } = require('../.test-dist/constants/routes.js');

test('product navigation and global-search destination require product view permission', () => {
  const productRoute = APP_ROUTES.find((route) => route.path === '/products');
  assert.ok(productRoute, 'products route should exist');
  assert.equal(productRoute.permission, 'product:view');
  const inventoryGroup = APP_NAV_GROUPS.find((group) => group.key === 'inventory');
  assert.ok(inventoryGroup);
  assert.ok(inventoryGroup.items.some((route) => route.path === '/products' && route.permission === 'product:view'));
});

test('every declared navigation group path resolves to a registered route', () => {
  for (const group of NAVIGATION_GROUPS) {
    for (const routePath of group.routePaths) {
      assert.ok(APP_ROUTES.some((route) => route.path === routePath), `missing route metadata for ${routePath}`);
    }
  }
});

test('navigation groups have valid defaults and route ownership', () => {
  for (const group of NAVIGATION_GROUPS) {
    assert.ok(group.routePaths.includes(group.defaultPath), `default route must belong to ${group.key}`);
    for (const routePath of group.routePaths) {
      const route = APP_ROUTES.find((item) => item.path === routePath && !item.params);
      assert.ok(route, `missing canonical route for ${routePath}`);
      assert.equal(route.navigationGroup, group.key, `route ownership mismatch for ${routePath}`);
    }
  }
});

test('canonical route entries are unique by path and deep-link parameters', () => {
  const keys = APP_ROUTES.map((route) => `${route.path}?${new URLSearchParams(route.params || {}).toString()}`);
  assert.equal(new Set(keys).size, keys.length, 'duplicate route/deep-link metadata found');
  for (const route of APP_ROUTES) {
    assert.ok(route.path.startsWith('/'));
    assert.ok(route.title.trim());
    assert.ok(route.icon.trim());
    if (route.permission) assert.match(route.permission, /^[a-z][a-z0-9_-]*:[a-z][a-z0-9_-]*$/);
  }
});

test('recent navigation history is cleared when the authenticated user signs out', () => {
  const layout = fs.readFileSync(path.join(__dirname, '../app/_layout.tsx'), 'utf8');
  assert.match(layout, /if \(!user\) \{\s*setRecentPaths\(\[\]\);\s*return;/);
});

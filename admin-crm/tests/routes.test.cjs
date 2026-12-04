const test = require('node:test');
const assert = require('node:assert/strict');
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

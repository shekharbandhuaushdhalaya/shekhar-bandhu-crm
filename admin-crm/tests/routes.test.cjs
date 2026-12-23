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

const APP_DIR = path.join(__dirname, '..', 'app');

/**
 * Screens reached from inside another screen rather than from the registry, with the reason.
 * A new screen must either be registered in APP_ROUTES or be explained here; anything else
 * is drift, and drift is how a finished screen ends up with no door.
 */
const REACHED_FROM_INSIDE = new Map([
  ['/', 'shell entry point'],
  ['/+not-found', 'expo-router fallback for unknown URLs'],
  ['/login', 'sign-in screen, outside the shell'],
  ['/mr', 'MR workspace home, opened from the MR role home'],
  ['/mr/more', 'tab of the MR role home'],
  ['/factory/more', 'tab of the factory role home'],
  ['/factory/scan', 'opened from the factory home'],
  ['/mr/visits/new', 'form opened from /mr/visits'],
  ['/mr/doctors', 'alias that re-exports /doctors'],
  ['/pack-serialisation', 'opened from a batch tab with its batchId'],
]);

function routeFiles(dir = APP_DIR, found = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) routeFiles(full, found);
    else if (/\.tsx?$/.test(entry.name) && !entry.name.startsWith('_')) found.push(full);
  }
  return found;
}

function routePathOf(file) {
  const relative = path.relative(APP_DIR, file).replace(/\.tsx?$/, '').replace(/(^|\/)index$/, '');
  return `/${relative}`;
}

test('every route file is registered or documented as reached from inside a screen', () => {
  const declared = new Set(APP_ROUTES.map((route) => route.path));
  for (const file of routeFiles()) {
    const routePath = routePathOf(file);
    // Detail routes carry a path parameter the registry cannot express.
    if (routePath.includes('[')) continue;
    assert.ok(
      declared.has(routePath) || REACHED_FROM_INSIDE.has(routePath),
      `${routePath} is neither in APP_ROUTES nor explained in this test`,
    );
  }
});

test('the documented exceptions still exist, are still unexplained by the registry, and say why', () => {
  const routes = new Set(routeFiles().map(routePathOf));
  for (const [routePath, reason] of REACHED_FROM_INSIDE) {
    assert.ok(routes.has(routePath), `${routePath} is documented as reached from inside a screen but no longer exists`);
    assert.ok(reason.trim().length > 8, `${routePath} needs a written reason`);
    assert.ok(
      !APP_ROUTES.some((route) => route.path === routePath),
      `${routePath} is now registered; drop it from REACHED_FROM_INSIDE`,
    );
  }
});

test('every registered route has a screen that exports a component', () => {
  const files = routeFiles();
  const routes = new Set(files.map(routePathOf));
  for (const route of APP_ROUTES) {
    assert.ok(routes.has(route.path), `APP_ROUTES declares ${route.path} but app/ has no such file`);
  }
  for (const file of files) {
    const relative = path.relative(APP_DIR, file);
    const source = fs.readFileSync(file, 'utf8');
    assert.ok(source.trim().length > 0, `${relative} is empty`);
    assert.match(source, /export default|export \{ default \}/, `${relative} exports no default component`);
  }
});

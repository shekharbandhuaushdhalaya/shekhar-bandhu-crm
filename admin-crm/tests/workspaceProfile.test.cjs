const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_WORKSPACE_PROFILE,
  WORKSPACE_PROFILES,
  WORKSPACE_HOME,
  normalizeWorkspaceProfile,
  resolveHomePath,
  findRouteForPath,
  isRouteAllowedForProfile,
  shouldRedirectToHome,
  navigationForProfile,
} = require('../.test-dist/utils/workspaceProfile.js');
const { APP_ROUTES, APP_NAV_GROUPS } = require('../.test-dist/constants/routes.js');

test('unknown or missing profile values fall back to office', () => {
  assert.equal(DEFAULT_WORKSPACE_PROFILE, 'office');
  assert.equal(normalizeWorkspaceProfile(undefined), 'office');
  assert.equal(normalizeWorkspaceProfile('spaceship'), 'office');
  assert.equal(normalizeWorkspaceProfile(null), 'office');
  for (const profile of WORKSPACE_PROFILES) {
    assert.equal(normalizeWorkspaceProfile(profile), profile);
  }
});

test('office keeps every route so the flag-off experience is unchanged', () => {
  for (const route of APP_ROUTES) {
    assert.equal(isRouteAllowedForProfile('office', route.path), true, `${route.path} blocked for office`);
  }
});

test('routes without a profiles value stay office-only', () => {
  assert.equal(isRouteAllowedForProfile('accounts', '/manufacturing'), false);
  assert.equal(isRouteAllowedForProfile('mr', '/rbac'), false);
  assert.equal(isRouteAllowedForProfile('factory', '/payments'), false);
});

test('accounts reaches finance routes but not operational ones', () => {
  assert.equal(isRouteAllowedForProfile('accounts', '/payments'), true);
  assert.equal(isRouteAllowedForProfile('accounts', '/invoices/sale'), true);
  assert.equal(isRouteAllowedForProfile('accounts', '/reports'), true);
  assert.equal(isRouteAllowedForProfile('accounts', '/'), true);
  assert.equal(isRouteAllowedForProfile('accounts', '/manufacturing'), false);
});

test('MR reaches the MR routes and their deep links only', () => {
  assert.equal(isRouteAllowedForProfile('mr', '/mr-my-day'), true);
  assert.equal(isRouteAllowedForProfile('mr', '/doctors'), true);
  assert.equal(isRouteAllowedForProfile('mr', '/doctors/123'), true);
  assert.equal(isRouteAllowedForProfile('mr', '/payments'), false);
  assert.equal(isRouteAllowedForProfile('mr', '/'), false);
});

test('factory reaches its own workspace and shared profile only', () => {
  assert.equal(isRouteAllowedForProfile('factory', '/factory'), true);
  assert.equal(isRouteAllowedForProfile('factory', '/factory/scan'), true);
  assert.equal(isRouteAllowedForProfile('factory', '/profile'), true);
  assert.equal(isRouteAllowedForProfile('factory', '/inventories'), false);
});

test('each profile has a home path and MR/factory are redirected off other paths', () => {
  assert.equal(resolveHomePath('mr'), '/mr');
  assert.equal(resolveHomePath('factory'), '/factory');
  assert.equal(resolveHomePath('accounts'), '/accounts');
  assert.equal(resolveHomePath('office'), '/');

  assert.equal(shouldRedirectToHome('mr', '/'), true);
  assert.equal(shouldRedirectToHome('mr', '/payments'), true);
  assert.equal(shouldRedirectToHome('mr', '/mr/doctors'), false);
  assert.equal(isRouteAllowedForProfile('mr', '/mr/doctors/64b0000000000000000000d1'), true);
  assert.equal(shouldRedirectToHome('mr', '/profile'), false);
  assert.equal(shouldRedirectToHome('factory', '/factory'), false);
  assert.equal(shouldRedirectToHome('accounts', '/payments'), false);
  assert.equal(shouldRedirectToHome('accounts', '/accounts'), false);
  assert.equal(shouldRedirectToHome('office', '/payments'), false);
});

test('the route registry only lists known profiles', () => {
  for (const route of APP_ROUTES) {
    if (!route.profiles) continue;
    assert.ok(route.profiles.length > 0, `${route.path} has an empty profiles list`);
    for (const profile of route.profiles) {
      assert.ok(WORKSPACE_PROFILES.includes(profile), `${route.path} lists unknown profile ${profile}`);
    }
  }
});

test('deep links resolve to the most specific route entry', () => {
  assert.equal(findRouteForPath('/invoices/sale/abc')?.path, '/invoices/sale');
  assert.equal(findRouteForPath('/payments/')?.path, '/payments');
  assert.equal(findRouteForPath('/factory/scan')?.path, '/factory');
});

test('accountant navigation drops empty groups and puts finance first', () => {
  const groups = navigationForProfile('accounts');
  assert.ok(groups.length > 0);
  assert.equal(groups[0].key, 'finance');
  for (const group of groups) {
    assert.ok(group.items.length > 0, `${group.key} should not be empty`);
    for (const item of group.items) {
      assert.equal(isRouteAllowedForProfile('accounts', item.path), true);
    }
  }
  const allPaths = groups.flatMap(group => group.items.map(item => item.path));
  assert.ok(!allPaths.includes('/manufacturing'));
  assert.ok(allPaths.includes('/payments'));
});

test('MR and factory get no sidebar groups because they own their layouts', () => {
  assert.deepEqual(navigationForProfile('mr'), []);
  assert.deepEqual(navigationForProfile('factory'), []);
});

test('office navigation is returned untouched', () => {
  assert.equal(navigationForProfile('office').length, APP_NAV_GROUPS.length);
  for (const group of navigationForProfile('office')) {
    const source = APP_NAV_GROUPS.find(candidate => candidate.key === group.key);
    assert.equal(group.items.length, source.items.length);
  }
});

test('the accountant profile can be filtered by permission', () => {
  const groups = navigationForProfile('accounts', permission => permission === 'payment:view');
  const paths = groups.flatMap(group => group.items.map(item => item.path));
  assert.ok(paths.includes('/payments'));
  assert.ok(!paths.includes('/reports'));
});

test('workspace home paths stay inside the declared profile list', () => {
  for (const profile of WORKSPACE_PROFILES) {
    assert.ok(WORKSPACE_HOME[profile].startsWith('/'), `${profile} home must be absolute`);
  }
});

test('MR keeps the visit log and its deep links inside the workspace', () => {
  assert.equal(isRouteAllowedForProfile('mr', '/mr/visits'), true);
  assert.equal(isRouteAllowedForProfile('mr', '/mr/visits/new'), true);
  assert.equal(shouldRedirectToHome('mr', '/mr/visits/new'), false);
  const entry = APP_ROUTES.find(route => route.path === '/mr/visits');
  assert.ok(entry, '/mr/visits must be registered so search can find it');
  assert.equal(entry.permission, 'mr:visits');
  assert.deepEqual(entry.profiles, ['mr']);
});

test('factory keeps the batch stage screen and its deep links inside the workspace', () => {
  assert.equal(isRouteAllowedForProfile('factory', '/factory/batch/abc123'), true);
  assert.equal(shouldRedirectToHome('factory', '/factory/batch/abc123'), false);
  const entry = APP_ROUTES.find(route => route.path === '/factory');
  assert.ok(entry, '/factory must be registered so search can find it');
  assert.deepEqual(entry.profiles, ['factory']);
});

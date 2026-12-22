const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

// utils/permissions.ts is not part of the compiled set the runner builds, so the real
// source is transpiled here and loaded from the same directory layout: its imports then
// resolve to the compiled modules in .test-dist, which is where the runner puts them.
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, '.test-dist');

function loadSource(relativePath) {
  const sourcePath = path.join(ROOT, relativePath);
  const distPath = path.join(DIST, relativePath.replace(/\.tsx?$/, '.js'));
  const { outputText } = ts.transpileModule(fs.readFileSync(sourcePath, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
    fileName: sourcePath,
  });
  const loaded = new Module(distPath, null);
  loaded.filename = distPath;
  loaded.paths = Module._nodeModulePaths(path.dirname(distPath));
  loaded._compile(outputText, distPath);
  return loaded.exports;
}

const permissions = loadSource('utils/permissions.ts');
const { accessDenialFor, createPermissionStore, permissionGrants, permissionLabel } = permissions;

function apiError(status, extra = {}) {
  return Object.assign(new Error(`HTTP ${status}`), { status, ...extra });
}

function makeStore(fetchPermissions) {
  const waits = [];
  const store = createPermissionStore({
    fetchPermissions,
    wait: async ms => { waits.push(ms); },
    retryDelaysMs: [10, 20, 30],
  });
  return { store, waits };
}

test('can() is true for a wildcard role', () => {
  assert.equal(permissionGrants(['*'], 'user:view'), true);
  assert.equal(permissionGrants(['*'], 'audit:view'), true);
});

test('can() follows a plain permission list', () => {
  assert.equal(permissionGrants(['invoice:view'], 'invoice:view'), true);
  assert.equal(permissionGrants(['invoice:view'], 'user:view'), false);
});

test('can() is false while the list is still loading', () => {
  assert.equal(permissionGrants(null, 'user:view'), false);
});

test('one read serves every caller that asks at the same time', async () => {
  let calls = 0;
  const { store } = makeStore(async () => {
    calls += 1;
    await new Promise(resolve => { setTimeout(resolve, 5); });
    return { permissions: ['*'] };
  });

  store.setScope('user-1|firm-1');
  await Promise.all([store.retry(), store.retry(), store.refresh()]);

  assert.equal(calls, 1);
  assert.equal(store.getSnapshot().status, 'ready');
});

test('a 429 is retried on the 0.5s, 1s, 2s schedule and then succeeds', async () => {
  let calls = 0;
  const { store, waits } = makeStore(async () => {
    calls += 1;
    if (calls < 3) throw apiError(429);
    return { permissions: ['invoice:view'] };
  });

  store.setScope('user-1|firm-1');
  await store.retry();

  assert.equal(calls, 3);
  assert.deepEqual(waits, [10, 20]);
  assert.deepEqual(store.getSnapshot(), { status: 'ready', permissions: ['invoice:view'] });
});

test('a 5xx is retried three times and then reported as an error', async () => {
  let calls = 0;
  const { store, waits } = makeStore(async () => {
    calls += 1;
    throw apiError(503);
  });

  store.setScope('user-1|firm-1');
  await store.retry();

  assert.equal(calls, 4);
  assert.deepEqual(waits, [10, 20, 30]);
  assert.equal(store.getSnapshot().status, 'error');
});

test('a refusal is not retried', async () => {
  let calls = 0;
  const { store, waits } = makeStore(async () => {
    calls += 1;
    throw apiError(403);
  });

  store.setScope('user-1|firm-1');
  await store.retry();

  assert.equal(calls, 1);
  assert.deepEqual(waits, []);
  assert.equal(store.getSnapshot().status, 'error');
});

test('Retry-After is honoured when the error carries one', async () => {
  let calls = 0;
  const { store, waits } = makeStore(async () => {
    calls += 1;
    if (calls === 1) throw apiError(429, { retryAfter: 2 });
    return { permissions: ['*'] };
  });

  store.setScope('user-1|firm-1');
  await store.retry();

  assert.deepEqual(waits, [2000]);
  assert.equal(store.getSnapshot().status, 'ready');
});

test('a later failure keeps the list that was already read', async () => {
  let calls = 0;
  const { store } = makeStore(async () => {
    calls += 1;
    if (calls === 1) return { permissions: ['user:view'] };
    throw apiError(403);
  });

  store.setScope('user-1|firm-1');
  await store.retry();
  await store.refresh();

  assert.deepEqual(store.getSnapshot(), { status: 'error', permissions: ['user:view'] });
});

test('switching user or firm drops the previous answer', async () => {
  const { store } = makeStore(async () => ({ permissions: ['user:view'] }));

  store.setScope('user-1|firm-1');
  await store.retry();
  store.setScope('user-2|firm-1');

  assert.deepEqual(store.getSnapshot(), { status: 'loading', permissions: null });
});

test('a denied route names the page and the permission to ask for', () => {
  const denial = accessDenialFor({ pathname: '/audit', status: 'ready', permissions: ['user:view'] });

  assert.equal(denial.title, 'System audit logs');
  assert.equal(denial.permission, 'audit:view');
  assert.equal(denial.permissionLabel, 'Audit view');
});

test('an allowed route renders normally', () => {
  assert.equal(accessDenialFor({ pathname: '/audit', status: 'ready', permissions: ['audit:view'] }), null);
});

test('a wildcard role is never denied', () => {
  assert.equal(accessDenialFor({ pathname: '/rbac', status: 'ready', permissions: ['*'] }), null);
});

test('nothing is denied while the list is loading or after it failed', () => {
  assert.equal(accessDenialFor({ pathname: '/rbac', status: 'loading', permissions: null }), null);
  assert.equal(accessDenialFor({ pathname: '/rbac', status: 'error', permissions: null }), null);
});

test('an unguarded route is never denied', () => {
  assert.equal(accessDenialFor({ pathname: '/sales-workspace', status: 'ready', permissions: [] }), null);
});

test('a nested route resolves to its own registry entry', () => {
  const denial = accessDenialFor({ pathname: '/compliance/sms-templates', status: 'ready', permissions: ['compliance:view'] });

  assert.equal(denial.title, 'SMS templates');
  assert.equal(denial.permission, 'sms:view');
});

test('permission labels read as words', () => {
  assert.equal(permissionLabel('user:view'), 'User view');
  assert.equal(permissionLabel('gst:file'), 'GST file');
});

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const originalLoad = Module._load;
const authStorage = {
  getItem: async () => null,
  setItem: async () => {},
  removeItem: async () => {},
};

Module._load = function(request, parent, isMain) {
  if (request === 'react-native') {
    return { Platform: { OS: 'web' }, DeviceEventEmitter: { emit() {} } };
  }
  if (request === 'expo-constants') return { expoConfig: null, isDevice: false };
  if (request === './storage' && parent?.filename?.endsWith('/utils/api.js')) {
    return { authStorage };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { api, setApiBaseUrl } = require('../.test-dist/utils/api.js');
Module._load = originalLoad;

setApiBaseUrl('https://unit.test/api');

let originalFetch;

test.beforeEach(() => {
  originalFetch = global.fetch;
  api.clearCache();
  api.setToken(null);
});

test.afterEach(() => {
  global.fetch = originalFetch;
  api.clearCache();
  api.setToken(null);
});

function jsonResponse(value) {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('concurrent identical GETs both receive the payload instead of racing on one body', async () => {
  let calls = 0;
  global.fetch = async () => {
    calls += 1;
    await new Promise(resolve => setTimeout(resolve, 10));
    return jsonResponse({ value: 7 });
  };

  const [first, second] = await Promise.all([
    api.requestJson('/inventory/items'),
    api.requestJson('/inventory/items'),
  ]);

  assert.deepEqual(first, { value: 7 });
  assert.deepEqual(second, { value: 7 });
  assert.equal(calls, 1);
});

test('a cached payload is copied per caller so one screen cannot mutate another screen data', async () => {
  global.fetch = async () => jsonResponse({ rows: [1, 2] });

  const first = await api.requestJson('/inventory/items');
  first.rows.push(3);

  const second = await api.requestJson('/inventory/items');
  assert.deepEqual(second, { rows: [1, 2] });
});

test('a bodyless GET resolves to null rather than throwing on an empty body', async () => {
  global.fetch = async () => new Response(null, { status: 204 });

  assert.equal(await api.requestJson('/inventory/items'), null);
});

test('reuses a successful GET response while its cache entry is fresh', async () => {
  let calls = 0;
  global.fetch = async () => jsonResponse({ call: ++calls });

  const first = await api.requestJson('/inventory/items');
  const second = await api.requestJson('/inventory/items');

  assert.deepEqual(first, { call: 1 });
  assert.deepEqual(second, { call: 1 });
  assert.equal(calls, 1);
});

test('deduplicates concurrent GET requests for the same URL', async () => {
  let calls = 0;
  global.fetch = async () => {
    calls += 1;
    await new Promise(resolve => setTimeout(resolve, 20));
    return jsonResponse({ ok: true });
  };

  const [first, second] = await Promise.all([
    api.requestJson('/contacts'),
    api.requestJson('/contacts'),
  ]);

  assert.deepEqual(first, { ok: true });
  assert.deepEqual(second, { ok: true });
  assert.equal(calls, 1);
});

test('invalidates only the mutated domain and shared dashboard aggregates', async () => {
  let calls = 0;
  global.fetch = async (url, options = {}) => {
    calls += 1;
    return jsonResponse({ url, method: options.method || 'GET', call: calls });
  };

  await api.requestJson('/inventory/items');
  await api.requestJson('/contacts');
  await api.requestJson('/inventory/items', { method: 'POST', body: '{}' });

  const inventory = await api.requestJson('/inventory/items');
  const contacts = await api.requestJson('/contacts');

  assert.equal(inventory.call, 4, 'inventory cache should be refreshed after its mutation');
  assert.equal(contacts.call, 2, 'unrelated contacts cache should remain available');
  assert.equal(calls, 4);
});

// A quick sale answers under /sales-workflow but lands in the challan list. Invalidation used to
// key on the write's own router, so the sales workspace repainted the pre-sale challans for the
// rest of the cache TTL and the document it had just created was missing from its own screen.
test('a write through one router invalidates the list its document lands in', async () => {
  let calls = 0;
  global.fetch = async (url, options = {}) => jsonResponse({ url, method: options.method || 'GET', call: ++calls });

  await api.requestJson('/challans?page=1&limit=10');
  await api.requestJson('/sales-workflow/quick-sale', { method: 'POST', body: '{}' });
  const challans = await api.requestJson('/challans?page=1&limit=10');

  assert.equal(challans.method, 'GET');
  assert.equal(challans.call, 3, 'the challan list should be re-read after a sales-workflow write');
});

test('clears cached business data when the authentication token changes', async () => {
  let calls = 0;
  global.fetch = async () => jsonResponse({ call: ++calls });

  api.setToken('token-one');
  await api.requestJson('/dashboard/summary');
  api.setToken('token-two');
  const refreshed = await api.requestJson('/dashboard/summary');

  assert.deepEqual(refreshed, { call: 2 });
  assert.equal(calls, 2);
});


test('does not reuse or cache a GET that was in flight across a mutation', async () => {
  let getCalls = 0;
  let resolveInitialGet;
  global.fetch = async (_url, options = {}) => {
    if ((options.method || 'GET').toUpperCase() === 'POST') {
      return jsonResponse({ ok: true });
    }
    getCalls += 1;
    if (getCalls === 1) {
      return new Promise(resolve => {
        resolveInitialGet = () => resolve(jsonResponse({ source: 'before-mutation' }));
      });
    }
    return jsonResponse({ source: 'after-mutation' });
  };

  const staleGet = api.requestJson('/inventory/items');
  await new Promise(resolve => setTimeout(resolve, 0));

  await api.requestJson('/inventory/items', { method: 'POST', body: '{}' });
  const freshGet = api.requestJson('/inventory/items');

  resolveInitialGet();
  const [staleResult, freshResult] = await Promise.all([staleGet, freshGet]);

  assert.deepEqual(staleResult, { source: 'before-mutation' });
  assert.deepEqual(freshResult, { source: 'after-mutation' });

  const cachedFreshResult = await api.requestJson('/inventory/items');
  assert.deepEqual(cachedFreshResult, { source: 'after-mutation' });
  assert.equal(getCalls, 2);
});

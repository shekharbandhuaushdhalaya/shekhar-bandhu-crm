const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const originalLoad = Module._load;
const authStorage = { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} };
Module._load = function(request, parent, isMain) {
  if (request === 'react-native') {
    return { Platform: { OS: 'web' }, DeviceEventEmitter: { emit() {} } };
  }
  if (request === 'expo-constants') return { expoConfig: null, isDevice: false };
  if (request === '../storage' && parent?.filename?.endsWith('/utils/api/client.js')) {
    return { authStorage };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { api, ApiClient, setApiBaseUrl, getApiBaseUrl } = require('../.test-dist/utils/api.js');
Module._load = originalLoad;

setApiBaseUrl('https://unit.test/api');

let originalFetch;

test.beforeEach(() => {
  originalFetch = global.fetch;
  api.clearCache();
});

test.afterEach(() => {
  global.fetch = originalFetch;
  api.clearCache();
});

function jsonResponse(value) {
  return new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

test('every domain module is merged onto the shared client prototype', () => {
  const samples = {
    getCustomers: 'crm',
    getChallans: 'sales',
    getInventories: 'inventory',
    getPurchaseOrders: 'purchasing',
    getPayments: 'finance',
    getBatchProductions: 'manufacturing',
    getMrVisits: 'fieldforce',
    getWorkspaceApprovals: 'approvals',
    login: 'session',
  };
  for (const name of Object.keys(samples)) {
    assert.equal(typeof api[name], 'function', `${name} (${samples[name]}) must exist on the client`);
    assert.ok(
      Object.prototype.hasOwnProperty.call(ApiClient.prototype, name),
      `${name} must live on the prototype, not an ad-hoc instance property`,
    );
  }
  assert.ok(api instanceof ApiClient);
});

test('a merged domain method builds its own request path', async () => {
  const seen = [];
  global.fetch = async url => {
    seen.push(String(url));
    return jsonResponse({ items: [], total: 0 });
  };

  await api.getWarehouses();
  assert.equal(seen[0], `${getApiBaseUrl()}/warehouses`);

  await api.getMrVisits('mr-1', '2026-01-01', '2026-01-31');
  assert.match(seen[1], /\/medical-reps\/mr-1\/visits\?from=2026-01-01&to=2026-01-31/);
});

test('domain methods keep using the shared transport, cache and auth header', async () => {
  let calls = 0;
  let authHeader = null;
  global.fetch = async (_url, options) => {
    calls += 1;
    authHeader = options.headers.Authorization;
    return jsonResponse([{ _id: 'w1' }]);
  };

  api.setToken('token-abc');
  const first = await api.getWarehouses();
  const second = await api.getWarehouses();

  assert.deepEqual(first, [{ _id: 'w1' }]);
  assert.deepEqual(second, [{ _id: 'w1' }]);
  assert.equal(calls, 1, 'the shared SWR cache must still deduplicate GETs');
  assert.equal(authHeader, 'Bearer token-abc');
});

test('a domain mutation reports failures through the shared ApiError', async () => {
  global.fetch = async () => new Response(JSON.stringify({ error: 'Warehouse name is required' }), {
    status: 400,
    headers: { 'Content-Type': 'application/json' },
  });

  await assert.rejects(
    () => api.createWarehouse({ name: '' }),
    error => error.name === 'ApiError' && error.status === 400 && /Warehouse name is required/.test(error.message),
  );
});

test('every method declared on ApiClient is merged into its domain methods map', () => {
  // A method can be typed on the interface and still never reach the prototype if the
  // domain's methods map forgets it, which fails only when the screen calls it.
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = path.join(__dirname, '..', 'utils', 'api', 'domains');
  const missing = [];
  for (const file of fs.readdirSync(dir).filter(name => name.endsWith('.ts'))) {
    const source = fs.readFileSync(path.join(dir, file), 'utf8');
    const map = source.match(/export const \w+Methods = \{([\s\S]*?)\n\};/);
    if (!map) continue;
    const merged = new Set([...map[1].matchAll(/^\s*(\w+),\s*$/gm)].map(m => m[1]));
    const declared = [...source.matchAll(/^\s{4}(\w+)\([^)]*\):\s/gm)].map(m => m[1]);
    for (const name of declared) {
      if (!merged.has(name)) missing.push(`${file}:${name}`);
    }
  }
  assert.deepEqual(missing, [], 'these declared methods never reach the client prototype');
});

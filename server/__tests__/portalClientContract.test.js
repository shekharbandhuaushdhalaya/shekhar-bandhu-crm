const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// The portal client ships as an ES module for the portal's bundler, and `integration/` is outside
// both packages, so Jest cannot require it. The test evaluates the real source text with the one
// `export` keyword removed; a copy would let the file drift while the test stayed green.
const SOURCE = path.join(__dirname, '..', '..', 'integration', 'customerPortalClient.js');
function loadClient() {
  const source = fs.readFileSync(SOURCE, 'utf8');
  const sandbox = { module: { exports: {} }, fetch: (...args) => global.fetch(...args) };
  vm.runInNewContext(`${source.replace('export function', 'function')}\nmodule.exports = { createCustomerPortalClient };`, sandbox);
  return sandbox.module.exports.createCustomerPortalClient;
}
const createCustomerPortalClient = loadClient();

const ROUTER = path.join(__dirname, '..', 'routes', 'portal', 'portal.js');
const APP = path.join(__dirname, '..', 'src', 'app.js');

function declaredRoutes() {
  const source = fs.readFileSync(ROUTER, 'utf8');
  const routes = [];
  for (const match of source.matchAll(/router\.(get|post|put|patch|delete)\(\s*'([^']+)'/g)) {
    routes.push({ method: match[1].toUpperCase(), path: match[2] });
  }
  return routes;
}

/** `/catalog/abc?qty=2` -> `/catalog/:id`, so a call matches a parameterised route. */
function normalise(rawPath) {
  const [withoutQuery] = rawPath.split('?');
  return withoutQuery
    .split('/')
    .map((segment, index) => (index > 0 && /^[0-9a-f]{6,}$|^DEMO/i.test(segment) ? ':id' : segment))
    .join('/');
}

function answers(route, call) {
  if (route.method !== call.method) return false;
  const routeParts = route.path.split('/');
  const callParts = call.path.split('/');
  if (routeParts.length !== callParts.length) return false;
  return routeParts.every((part, index) => part.startsWith(':') || part === callParts[index]);
}

async function clientCalls() {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, method: (options.method || 'GET').toUpperCase(), headers: options.headers || {}, body: options.body });
    return { ok: true, status: 200, json: async () => ({ token: 'tok' }) };
  };
  const original = global.fetch;
  global.fetch = fetchImpl;
  try {
    const client = createCustomerPortalClient('https://crm.test/api');
    await client.login('a@b.test', 'secret');
    await client.me();
    await client.dashboard();
    await client.catalog({ q: 'para', page: 1, limit: 24 });
    await client.product('0123456789abcdef01234567', 2);
    await client.orders();
    await client.placeOrder({ items: [] });
    await client.repeatOrder('0123456789abcdef01234567', 'ref-1');
    await client.trackOrder('0123456789abcdef01234567');
    await client.invoices();
    await client.invoice('0123456789abcdef01234567');
    await client.ageing();
  } finally {
    global.fetch = original;
  }
  return calls;
}

describe('the customer portal client answers to the routes that exist', () => {
  test('the API is mounted at /api/portal', () => {
    const app = fs.readFileSync(APP, 'utf8');
    expect(app).toMatch(/app\.use\('\/api\/portal',\s*portalRoutes\)/);
    expect(app).toMatch(/app\.use\('\/api\/portal\/auth',\s*publicTenant,\s*portalAuthRoutes\)/);
  });

  test('every call the client makes is a declared portal route', async () => {
    const routes = declaredRoutes();
    expect(routes.length).toBeGreaterThan(8);
    const unmatched = [];
    for (const call of await clientCalls()) {
      const relative = call.url.replace('https://crm.test/api/portal/auth', '/__auth__').replace('https://crm.test/api/portal', '');
      if (relative === '/__auth__/login') {
        expect(call.method).toBe('POST');
        continue;
      }
      const target = { method: call.method, path: normalise(relative) };
      if (!routes.some((route) => answers(route, target))) unmatched.push(`${call.method} ${relative}`);
    }
    expect(unmatched).toEqual([]);
  });

  test('the login token is sent on every later call, and not before', async () => {
    const calls = await clientCalls();
    expect(calls[0].headers.Authorization).toBeUndefined();
    for (const call of calls.slice(1)) expect(call.headers.Authorization).toBe('Bearer tok');
  });

  test('the server error message becomes the thrown message', async () => {
    const original = global.fetch;
    global.fetch = async () => ({ ok: false, status: 403, json: async () => ({ error: 'Order window closed' }) });
    try {
      const client = createCustomerPortalClient('https://crm.test/api');
      await expect(client.orders()).rejects.toThrow('Order window closed');
    } finally {
      global.fetch = original;
    }
  });

  test('a body that is not JSON does not become a parse error instead of the status', async () => {
    const original = global.fetch;
    global.fetch = async () => ({ ok: false, status: 502, json: async () => { throw new Error('not json'); } });
    try {
      const client = createCustomerPortalClient('https://crm.test/api');
      await expect(client.me()).rejects.toThrow('Request failed (502)');
    } finally {
      global.fetch = original;
    }
  });

  test('the client is documented and owned', () => {
    const doc = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'PORTAL_DECISION.md'), 'utf8');
    expect(doc).toContain('integration/customerPortalClient.js');
    const owners = fs.readFileSync(path.join(__dirname, '..', '..', '.github', 'CODEOWNERS'), 'utf8');
    expect(owners).toMatch(/^\/integration\/ @/m);
  });
});

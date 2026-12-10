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

const { api, setApiBaseUrl, ApiError, isApiError } = require('../.test-dist/utils/api.js');
Module._load = originalLoad;

setApiBaseUrl('https://unit.test/api');

const respond = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  statusText: 'status text',
  json: async () => body,
  text: async () => JSON.stringify(body),
  clone() { return this; },
});

test.afterEach(() => {
  api.clearCache();
  api.setToken(null);
  global.fetch = undefined;
});

test('carries the server error code and message', async () => {
  global.fetch = async () => respond(409, { error: 'Not enough stock in this batch', code: 'INVENTORY_INSUFFICIENT_STOCK' });

  await assert.rejects(
    () => api.getProducts(),
    (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(isApiError(error), true);
      assert.equal(error.status, 409);
      assert.equal(error.code, 'INVENTORY_INSUFFICIENT_STOCK');
      assert.equal(error.message, 'Not enough stock in this batch');
      return true;
    }
  );
});

test('carries the request id from a hardened 500 without leaking internals', async () => {
  global.fetch = async () => respond(500, { error: 'Unable to load products', requestId: 'req-123' });

  await assert.rejects(
    () => api.getProducts(),
    (error) => {
      assert.equal(error.status, 500);
      assert.equal(error.requestId, 'req-123');
      assert.equal(error.code, undefined);
      assert.equal(error.message, 'Unable to load products');
      return true;
    }
  );
});

test('appends zod issue details to the message and keeps them structured', async () => {
  global.fetch = async () => respond(400, {
    error: 'Validation failed',
    code: 'VALIDATION_ERROR',
    issues: [{ path: 'qty', message: 'Expected number' }],
  });

  await assert.rejects(
    () => api.getProducts(),
    (error) => {
      assert.equal(error.code, 'VALIDATION_ERROR');
      assert.equal(error.message, 'Validation failed (qty: Expected number)');
      assert.deepEqual(error.issues, [{ path: 'qty', message: 'Expected number' }]);
      return true;
    }
  );
});

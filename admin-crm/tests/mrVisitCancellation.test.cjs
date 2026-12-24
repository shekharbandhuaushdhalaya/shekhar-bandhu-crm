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

test('cancelling a visit sends the reason the server refuses to work without', async () => {
  const calls = [];
  global.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return respond(200, { ok: true });
  };

  await api.deleteMrVisit('64b7f0c2a1b2c3d4e5f60718', 'Recorded against the wrong doctor');

  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/medical-reps\/visits\/64b7f0c2a1b2c3d4e5f60718$/);
  assert.equal(calls[0].init.method, 'DELETE');
  assert.deepEqual(JSON.parse(calls[0].init.body), { reason: 'Recorded against the wrong doctor' });
});

test('a reason shorter than ten characters never reaches the server', async () => {
  let called = false;
  global.fetch = async () => {
    called = true;
    return respond(200, { ok: true });
  };

  await assert.rejects(
    () => api.deleteMrVisit('64b7f0c2a1b2c3d4e5f60718', 'wrong one'),
    /at least 10 characters/,
  );
  assert.equal(called, false);
});

test('the reason is trimmed before it is sent', async () => {
  const calls = [];
  global.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return respond(200, { ok: true });
  };

  await api.deleteMrVisit('64b7f0c2a1b2c3d4e5f60718', '  Recorded against the wrong doctor  ');

  assert.deepEqual(JSON.parse(calls[0].init.body), { reason: 'Recorded against the wrong doctor' });
});

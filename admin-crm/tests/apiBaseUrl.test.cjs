const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const emittedEvents = [];
const originalLoad = Module._load;
const authStorage = {
  getItem: async () => null,
  setItem: async () => {},
  removeItem: async () => {},
};

Module._load = function(request, parent, isMain) {
  if (request === 'react-native') {
    return {
      Platform: { OS: 'web' },
      DeviceEventEmitter: { emit: (...args) => emittedEvents.push(args) },
    };
  }
  if (request === 'expo-constants') return { expoConfig: null, isDevice: false };
  if (request === './storage' && parent?.filename?.endsWith('/utils/api.js')) {
    return { authStorage };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { getApiBaseUrl, setApiBaseUrl } = require('../.test-dist/utils/api.js');
Module._load = originalLoad;

const originalLocation = global.location;

test.beforeEach(() => {
  global.location = { origin: 'https://crm.example.test' };
  emittedEvents.length = 0;
});

test.after(() => {
  if (originalLocation === undefined) delete global.location;
  else global.location = originalLocation;
});

test('resolves a relative web API path to an absolute URL and emits a change event', () => {
  setApiBaseUrl('/api/');
  assert.equal(getApiBaseUrl(), 'https://crm.example.test/api');
  assert.deepEqual(emittedEvents.at(-1), ['api_base_url_changed', 'https://crm.example.test/api']);
});

test('normalizes trailing slashes on an absolute API URL', () => {
  setApiBaseUrl('https://api.example.test/api///');
  assert.equal(getApiBaseUrl(), 'https://api.example.test/api');
});

test('rejects blank, unsupported, and bare-host server URLs', () => {
  const previousUrl = getApiBaseUrl();
  assert.throws(() => setApiBaseUrl('   '), /cannot be empty/i);
  assert.throws(() => setApiBaseUrl('javascript:alert(1)'), /absolute HTTP or HTTPS/i);
  assert.throws(() => setApiBaseUrl('api.example.test'), /absolute HTTP or HTTPS/i);
  assert.equal(getApiBaseUrl(), previousUrl);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const originalLoad = Module._load;
let apiBaseUrl = '';
const socketCalls = [];
const fakeSocket = {
  id: 'socket-test-id',
  on() { return this; },
  off() { return this; },
  removeAllListeners() { return this; },
  disconnect() { return this; },
};

Module._load = function(request, parent, isMain) {
  if (request === 'react-native') return { Platform: { OS: 'web' } };
  if (request === 'socket.io-client') {
    return {
      io: (url, options) => {
        socketCalls.push({ url, options });
        return fakeSocket;
      },
    };
  }
  if (request === './api' && parent?.filename?.endsWith('/utils/socket.js')) {
    return { getApiBaseUrl: () => apiBaseUrl, api: { getAuthToken: () => '' } };
  }
  if (request === './storage' && parent?.filename?.endsWith('/utils/socket.js')) {
    return { authStorage: { getItem: async () => null } };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { getSocketUrl, getSocket, resetSocket } = require('../.test-dist/utils/socket.js');
Module._load = originalLoad;

const originalLocation = global.location;

test.beforeEach(() => {
  global.location = { origin: 'https://crm.example.test' };
  apiBaseUrl = '';
  socketCalls.length = 0;
  resetSocket();
});

test.after(() => {
  resetSocket();
  if (originalLocation === undefined) delete global.location;
  else global.location = originalLocation;
});

test('uses the current web origin when no explicit API URL is available', () => {
  assert.equal(getSocketUrl(), 'https://crm.example.test');
});

test('resolves a relative API path and removes its /api suffix', () => {
  apiBaseUrl = '/api/';
  assert.equal(getSocketUrl(), 'https://crm.example.test');
});

test('removes /api from an absolute backend URL', () => {
  apiBaseUrl = 'https://api.example.test/api/';
  assert.equal(getSocketUrl(), 'https://api.example.test');
});

test('returns null for an unsupported protocol instead of throwing', () => {
  apiBaseUrl = 'ftp://api.example.test/api';
  assert.equal(getSocketUrl(), null);
  assert.equal(getSocket(), null);
  assert.equal(socketCalls.length, 0);
});

test('creates a socket with the resolved URL when valid', () => {
  apiBaseUrl = '/api';
  assert.equal(getSocket(), fakeSocket);
  assert.equal(socketCalls.length, 1);
  assert.equal(socketCalls[0].url, 'https://crm.example.test');
});

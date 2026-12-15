const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  SOCKET_EVENTS,
  socketEventKey,
} = require('../.test-dist/utils/appEventNames.js');

const SRC = path.join(__dirname, '..');
const SCANNED = ['app', 'components', 'features', 'utils'];

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

const files = SCANNED.flatMap(dir => sourceFiles(path.join(SRC, dir)));
const read = file => fs.readFileSync(file, 'utf8');

test('the socket event list has no duplicates', () => {
  assert.equal(new Set(SOCKET_EVENTS).size, SOCKET_EVENTS.length);
});

test('every socket event has a distinct local event key', () => {
  const keys = SOCKET_EVENTS.map(socketEventKey);
  assert.equal(new Set(keys).size, keys.length);
  for (const key of keys) assert.match(key, /^[a-z_]+_event$/);
});

test('every event a screen listens for is declared', () => {
  const declared = new Set([...SOCKET_EVENTS.map(socketEventKey)]);
  const listened = files.flatMap(file =>
    [...read(file).matchAll(/appEvents\.on\(\s*'([a-z_]+)'/g)].map(m => ({ file, name: m[1] })));

  assert.ok(listened.length > 0, 'no listeners found — the scan pattern is stale');
  for (const { file, name } of listened) {
    const known = declared.has(name) || ['global_loader', 'auth_error', 'auth_forbidden', 'open_global_search', 'open_sidebar', 'api_base_url_changed'].includes(name);
    assert.ok(known, `${path.relative(SRC, file)} listens for undeclared event '${name}'`);
  }
});

test('every event a screen emits is declared', () => {
  const declared = new Set([...SOCKET_EVENTS.map(socketEventKey)]);
  const emitted = files.flatMap(file =>
    [...read(file).matchAll(/appEvents\.emit\(\s*'([a-z_]+)'/g)].map(m => ({ file, name: m[1] })));

  assert.ok(emitted.length > 0, 'no emits found — the scan pattern is stale');
  for (const { file, name } of emitted) {
    const known = declared.has(name) || ['global_loader', 'auth_error', 'auth_forbidden', 'open_global_search', 'open_sidebar', 'api_base_url_changed'].includes(name);
    assert.ok(known, `${path.relative(SRC, file)} emits undeclared event '${name}'`);
  }
});

test('no screen reaches for DeviceEventEmitter directly any more', () => {
  const offenders = files.filter(file =>
    !file.endsWith(path.join('utils', 'appEvents.ts')) &&
    /DeviceEventEmitter/.test(read(file)));
  assert.deepEqual(offenders.map(f => path.relative(SRC, f)), []);
});

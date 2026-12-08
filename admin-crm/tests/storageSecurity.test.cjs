const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const storageSource = fs.readFileSync(path.join(__dirname, '..', 'utils', 'storage.ts'), 'utf8');

test('web authentication material is never persisted in JavaScript-readable browser storage', () => {
  assert.match(storageSource, /const webSession = new Map<string, string>\(\)/);
  assert.doesNotMatch(storageSource, /sessionStorage|localStorage/);
  assert.match(storageSource, /if \(Platform\.OS === 'web'\)[\s\S]*?webSession\.set\(key, value\)/);
});

test('native authentication storage continues to use the platform storage adapter', () => {
  assert.match(storageSource, /AsyncStorage\.getItem\(key\)/);
  assert.match(storageSource, /AsyncStorage\.setItem\(key, value\)/);
  assert.match(storageSource, /AsyncStorage\.removeItem\(key\)/);
});

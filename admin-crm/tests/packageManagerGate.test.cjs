const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { evaluate, parseRange, satisfies } = require('../../scripts/check-package-manager.cjs');

const ROOT = path.resolve(__dirname, '../..');

const manifest = (relative) => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, relative), 'utf8'));
  return { packageManager: pkg.packageManager, enginesNpm: pkg.engines && pkg.engines.npm };
};

test('the window a manifest writes is the one the check enforces', () => {
  const range = parseRange('>=11 <13');
  assert.equal(satisfies('11.21.3', range), true);
  assert.equal(satisfies('12.2.2', range), true);
  assert.equal(satisfies('10.9.0', range), false);
  assert.equal(satisfies('13.0.0', range), false);
});

test('a window written in a form the check cannot read is refused, not ignored', () => {
  assert.equal(parseRange('latest'), null);
  assert.equal(parseRange(''), null);
  const verdict = evaluate({ packageManager: 'npm@11.21.3', enginesNpm: 'latest' }, '12.2.2');
  assert.equal(verdict.ok, false);
  assert.match(verdict.error, /cannot read/);
});

test('npm 12 inside ">=11 <13" passes, and the pin is reported as provenance', () => {
  const verdict = evaluate({ packageManager: 'npm@11.21.3', enginesNpm: '>=11 <13' }, '12.2.2');
  assert.equal(verdict.ok, true);
  assert.equal(verdict.notes.length, 1);
  assert.match(verdict.notes[0], /npm@11\.21\.3/);
});

test('an npm outside the declared window fails, and the message names the window', () => {
  const verdict = evaluate({ packageManager: 'npm@11.21.3', enginesNpm: '>=11 <13' }, '13.1.0');
  assert.equal(verdict.ok, false);
  assert.match(verdict.error, />=11 <13/);
});

test('a pin outside its own window is a contradiction, and fails', () => {
  const verdict = evaluate({ packageManager: 'npm@12.0.0', enginesNpm: '>=11 <12' }, '12.2.2');
  assert.equal(verdict.ok, false);
  assert.match(verdict.error, /outside its own engines\.npm/);
});

test('a manifest with no declaration at all fails with the line to add', () => {
  assert.equal(evaluate({ packageManager: null, enginesNpm: '>=11 <13' }, '12.2.2').ok, false);
  assert.equal(evaluate({ packageManager: 'npm@11.21.3', enginesNpm: null }, '12.2.2').ok, false);
});

test('every manifest in the repository passes the check under the npm this suite runs', () => {
  for (const relative of ['package.json', 'server/package.json', 'admin-crm/package.json', 'e2e/package.json']) {
    const verdict = evaluate(manifest(relative), '12.2.2');
    assert.equal(verdict.ok, true, `${relative}: ${verdict.error || ''}`);
  }
});

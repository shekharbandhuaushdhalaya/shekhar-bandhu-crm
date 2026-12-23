const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const testsDir = path.join(root, 'tests');

function importsOf(name) {
  const source = fs.readFileSync(path.join(testsDir, name), 'utf8');
  return [...source.matchAll(/\.test-dist\/([\w/.-]+)\.js/g)].map(match => match[1]);
}

function resolves(modulePath) {
  return ['.ts', '.tsx'].some(ext => fs.existsSync(path.join(root, `${modulePath}${ext}`)));
}

test('the runner derives its compile list from the tests instead of carrying one', () => {
  const runner = fs.readFileSync(path.join(root, 'scripts', 'test-frontend.cjs'), 'utf8');
  assert.match(runner, /\.\.\.modulesUnderTest\(\)/);
  assert.doesNotMatch(runner, /'utils\/[\w]+\.ts',/);
  assert.doesNotMatch(runner, /'features\/[\w/]+\.ts',/);
});

test('every module a test imports has a source file the runner can compile', () => {
  const names = fs.readdirSync(testsDir).filter(name => name.endsWith('.test.cjs'));
  const missing = [];
  for (const name of names) {
    for (const modulePath of importsOf(name)) {
      if (!resolves(modulePath)) missing.push(`${modulePath} (tests/${name})`);
    }
  }
  assert.deepEqual(missing, []);
});

test('the suite imports more than one module, so the discovery is not silently empty', () => {
  const names = fs.readdirSync(testsDir).filter(name => name.endsWith('.test.cjs'));
  const modules = new Set(names.flatMap(importsOf).filter(resolves));
  assert.ok(modules.size > 20, `expected the tests to import many modules, found ${modules.size}`);
});

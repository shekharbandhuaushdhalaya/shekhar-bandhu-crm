const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { GST_STATE_CODES, stateCodeFor } = require('../.test-dist/constants/indianStates.js');
const server = require('../../server/constants/indianStates.js');

const root = path.resolve(__dirname, '..');

test('the client list is the server list, code for code', () => {
  assert.deepEqual(GST_STATE_CODES, server.STATE_NAMES);
});

test('the generated file is what the generator would write', () => {
  const { execFileSync } = require('node:child_process');
  assert.doesNotThrow(() =>
    execFileSync(process.execPath, [path.join(root, 'scripts', 'sync-indian-states.js'), '--check'], {
      cwd: root,
      stdio: 'pipe',
    })
  );
});

test('a code, a code with a name, a name and an alias all resolve to the same state', () => {
  assert.equal(stateCodeFor('09'), '09');
  assert.equal(stateCodeFor('09-Uttar Pradesh'), '09');
  assert.equal(stateCodeFor('Uttar Pradesh'), '09');
  assert.equal(stateCodeFor('uttar pradesh'), '09');
  assert.equal(stateCodeFor('U.P.'), '09');
  assert.equal(stateCodeFor('up'), '09');
  assert.equal(stateCodeFor('Jammu & Kashmir'), '01');
  assert.equal(stateCodeFor('Orissa'), '21');
});

test('anything the list cannot place resolves to nothing, not to a default', () => {
  assert.equal(stateCodeFor('Atlantis'), null);
  assert.equal(stateCodeFor('42'), null);
  assert.equal(stateCodeFor(''), null);
  assert.equal(stateCodeFor(undefined), null);
});

test('a code carrying a name it disagrees with is not trusted', () => {
  assert.equal(stateCodeFor('09-Maharashtra'), '27');
  assert.equal(stateCodeFor('99-nowhere'), null);
});

test('no client file declares the home state except the one place that names it', () => {
  const offenders = [];
  const walk = dir =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
      entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]
    );
  const files = ['app', 'features', 'utils', 'constants']
    .flatMap(dir => walk(path.join(root, dir)))
    .filter(file => file.endsWith('.ts') || file.endsWith('.tsx'))
    .filter(file => !file.endsWith(path.join('constants', 'indianStates.ts')));
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    // A comment may say "Uttar Pradesh"; code may not pick it.
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    if (/['"]Uttar Pradesh['"]/.test(code)) offenders.push(path.relative(root, file));
  }
  assert.deepEqual(offenders, ['utils/invoiceMath.ts']);
});

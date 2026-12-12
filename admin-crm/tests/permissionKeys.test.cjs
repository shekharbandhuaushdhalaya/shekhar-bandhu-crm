const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const { getAllPermissions } = require(path.join(ROOT, '../server/utils/permissions.js'));

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue;
      walk(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

test('the client permission union is generated from the server catalogue', () => {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/generate-permissions.cjs'), '--check'], {
    stdio: 'pipe',
  });
});

test('every permission literal passed to can() exists in the catalogue', () => {
  const catalogue = new Set(getAllPermissions());
  const files = ['app', 'features', 'components', 'utils', 'constants']
    .flatMap(dir => walk(path.join(ROOT, dir)));
  const offenders = [];
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/\.can\(\s*'([a-zA-Z]+:[a-zA-Z]+)'/g)) {
      if (!catalogue.has(match[1])) offenders.push(`${path.relative(ROOT, file)}: ${match[1]}`);
    }
  }
  assert.deepEqual(offenders, [], `unknown permission keys:\n${offenders.join('\n')}`);
});

test('the nav registry only references catalogue permissions', () => {
  const catalogue = new Set(getAllPermissions());
  const source = fs.readFileSync(path.join(ROOT, 'constants/routes.ts'), 'utf8');
  const offenders = [...source.matchAll(/permission: '([a-zA-Z]+:[a-zA-Z]+)'/g)]
    .map(match => match[1])
    .filter(key => !catalogue.has(key));
  assert.deepEqual(offenders, [], `unknown permissions in constants/routes.ts: ${offenders.join(', ')}`);
});

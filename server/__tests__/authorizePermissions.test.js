const fs = require('fs');
const path = require('path');
const { getAllPermissions } = require('../utils/permissions');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

// Comments are stripped first: the middleware's own prose mentions authorize(),
// and a commented-out route must not count as a usage.
function calls(dir) {
  const found = [];
  for (const file of walk(dir)) {
    const source = fs
      .readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    for (const match of source.matchAll(/\bauthorize(?:Any)?\(([^)]*)\)/g)) {
      for (const literal of match[1].matchAll(/'([^']+)'/g)) {
        found.push({ file: path.relative(dir, file), permission: literal[1] });
      }
    }
  }
  return found;
}

test('every authorize() and authorizeAny() argument is a permission the catalogue defines', () => {
  const catalogue = new Set(getAllPermissions());
  const routesDir = path.join(__dirname, '..', 'routes');
  const checked = calls(routesDir);
  const offenders = checked.filter(call => !catalogue.has(call.permission));

  expect(checked.length).toBeGreaterThan(400);
  expect(offenders).toEqual([]);
});

test('every permission literal has the resource:action shape', () => {
  const routesDir = path.join(__dirname, '..', 'routes');
  const malformed = calls(routesDir).filter(call => !/^[a-z]+:[a-zA-Z]+$/.test(call.permission));

  expect(malformed).toEqual([]);
});

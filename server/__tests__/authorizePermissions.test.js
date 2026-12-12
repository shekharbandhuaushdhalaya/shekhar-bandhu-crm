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

test('every authorize() argument is a permission the catalogue defines', () => {
  const catalogue = new Set(getAllPermissions());
  const routesDir = path.join(__dirname, '..', 'routes');
  const offenders = [];
  let checked = 0;

  for (const file of walk(routesDir)) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/authorize\(\s*'([^']+)'/g)) {
      checked += 1;
      if (!catalogue.has(match[1])) offenders.push(`${path.relative(routesDir, file)}: ${match[1]}`);
    }
  }

  expect(checked).toBeGreaterThan(50);
  expect(offenders).toEqual([]);
});

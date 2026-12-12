#!/usr/bin/env node
// Lists route modules that no test mentions. A module counts as covered when a
// test file references its path, so this measures "is this area tested at all",
// not line coverage. Written by tests/routeCoverageRatchet.test.js, so the
// number it guards is the number this script reports.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

// The ratchet test lists every uncovered path, so counting it as a reference
// would make its own snapshot cover what it is supposed to measure.
const SELF = path.join('__tests__', 'routeCoverageRatchet.test.js');

function readTests() {
  return walk(path.join(ROOT, '__tests__'))
    .map(file => ({
      file: path.relative(ROOT, file),
      source: fs.readFileSync(file, 'utf8'),
    }))
    .filter(test => test.file !== SELF);
}

function measure() {
  const tests = readTests();
  const uncovered = [];
  for (const routeFile of walk(path.join(ROOT, 'routes'))) {
    const relative = path.relative(ROOT, routeFile);
    const moduleName = path.basename(routeFile, '.js');
    const covered = tests.some(test => test.source.includes(relative))
      || tests.some(test => new RegExp(`routes/[\\w/]*${moduleName}['"]`).test(test.source));
    if (!covered) uncovered.push(relative);
  }
  return uncovered.sort();
}

module.exports = { measure };

if (require.main === module) {
  const uncovered = measure();
  console.log(`${uncovered.length} route modules with no test reference:`);
  for (const file of uncovered) console.log(`  ${file}`);
}

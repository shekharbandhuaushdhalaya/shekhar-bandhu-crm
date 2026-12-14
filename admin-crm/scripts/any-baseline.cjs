#!/usr/bin/env node
// Counts `any` per screen: annotations (`: any`), casts (`as any`) and generic
// arguments (`<any>`). tests/anyRatchet.test.cjs uses the same function, so the
// number it guards is the number this script writes. The cast forms matter
// because `payload as any` bypasses the same checking an annotation does, and
// `components/` is included because an `any` prop there is inherited by every
// caller.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

function measure() {
  const counts = {};
  const roots = ['app', 'features', 'screens', 'components'].map(dir => walk(path.join(ROOT, dir)));
  for (const file of roots.flat()) {
    const matches = fs.readFileSync(file, 'utf8').match(/:\s*any\b|\bas any\b|<any>/g) || [];
    if (matches.length) counts[path.relative(ROOT, file)] = matches.length;
  }
  return counts;
}

module.exports = { measure };

if (require.main === module) {
  const baseline = path.join(__dirname, '..', 'tests', 'any-baseline.json');
  fs.writeFileSync(baseline, `${JSON.stringify(measure(), null, 2)}\n`);
  console.log(`wrote ${baseline}`);
}

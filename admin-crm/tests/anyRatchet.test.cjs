const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// `any` ratchet for the screens. Every escape hatch in app/, features/ and
// screens/ is listed — annotations (`: any`), casts (`as any`) and generic
// arguments (`<any>`) — mostly prop bags and untyped API rows; typing them is
// per-site work against a server shape. The baseline records today's count per
// file so no file can get worse, and the total can only fall. Regenerate after a
// cleanup with:
//   node scripts/any-baseline.cjs
const { measure } = require('../scripts/any-baseline.cjs');

const BASELINE = path.join(__dirname, 'any-baseline.json');

test('no screen adds new `any` and the total keeps falling', () => {
  const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
  const current = measure();
  const problems = [];

  for (const [file, count] of Object.entries(current)) {
    const allowed = baseline[file] || 0;
    if (count > allowed) problems.push(`${file}: ${allowed} -> ${count}`);
  }

  const maxTotal = Object.values(baseline).reduce((sum, n) => sum + n, 0);
  const total = Object.values(current).reduce((sum, n) => sum + n, 0);
  if (total > maxTotal) problems.push(`total ${maxTotal} -> ${total}`);

  assert.deepEqual(problems, [], `New \`any\` usage:\n${problems.join('\n')}`);
});

test('the baseline only shrinks: drop fixed entries', () => {
  const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
  const current = measure();
  const stale = Object.entries(baseline)
    .filter(([file, allowed]) => (current[file] || 0) < allowed)
    .map(([file, allowed]) => `${file}: baseline ${allowed} but now ${current[file] || 0}`);

  assert.deepEqual(stale, [], `Fixed files still listed, run: node scripts/any-baseline.cjs\n${stale.join('\n')}`);
});

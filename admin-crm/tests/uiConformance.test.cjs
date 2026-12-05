const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { RULES, measure, BASELINE } = require('../scripts/ui-conformance.cjs');

const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
const current = measure();

test('no screen adds a new deviation from the UI standard (docs/UI_STANDARDS.md)', () => {
  const problems = [];
  for (const [rule, files] of Object.entries(current)) {
    for (const [file, count] of Object.entries(files)) {
      const allowed = (baseline[rule] && baseline[rule][file]) || 0;
      if (count > allowed) problems.push(`${file}: ${rule} ${allowed} -> ${count}. ${RULES[rule].message}`);
    }
  }
  assert.deepEqual(problems, [], `New UI-standard deviations:\n${problems.join('\n')}`);
});

test('the baseline only ever shrinks: remove fixed entries with `node scripts/ui-conformance.cjs --update`', () => {
  const stale = [];
  for (const [rule, files] of Object.entries(baseline)) {
    for (const [file, allowed] of Object.entries(files)) {
      const now = (current[rule] && current[rule][file]) || 0;
      if (now < allowed) stale.push(`${file}: ${rule} baseline ${allowed} but now ${now}`);
    }
  }
  assert.deepEqual(stale, [], `Fixed violations still in the baseline, run: node scripts/ui-conformance.cjs --update\n${stale.join('\n')}`);
});

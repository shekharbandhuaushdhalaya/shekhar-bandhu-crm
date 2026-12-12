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

test('hard-coded-colour sees an eight-digit hex with alpha, not just six', () => {
  const count = RULES['hard-coded-colour'].count;
  assert.equal(count("const tone = active ? colors.purple : '#8a2be215';"), 1);
  assert.equal(count("const tone = '#FFFFFF';"), 0, 'white is exempt');
});

test('hard-coded-currency counts a sign glued to an interpolation, not a unit label', () => {
  const count = RULES['hard-coded-currency'].count;
  assert.equal(count('<Text>₹{amount}</Text>'), 1);
  assert.equal(count('<Text>₹${total}</Text>'), 1);
  assert.equal(count('<Text style={styles.h}>MRP (₹)</Text>'), 0, 'a column header is copy');
});

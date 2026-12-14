const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Screen- and component-level `any` ratchet. The API surface is typed separately
// (apiTypingRatchet.test.cjs); this covers the files under app/, features/, screens/
// and components/ that still carry `: any`, `as any` or `<any>`. The number may only
// fall: type the file you are touching instead of raising its entry. components/ is
// here because an `any` prop there is inherited by every caller.
const ROOTS = ['app', 'features', 'screens', 'components'];
const PATTERN = /: any\b|as any\b|<any>/g;
const BASELINE = path.join(__dirname, 'screenAnyBaseline.json');

function listSource(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : listSource(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

function measure() {
  const counts = {};
  for (const root of ROOTS) {
    for (const file of listSource(path.join(__dirname, '..', root))) {
      const count = (fs.readFileSync(file, 'utf8').match(PATTERN) || []).length;
      if (count > 0) counts[path.relative(path.join(__dirname, '..'), file).split(path.sep).join('/')] = count;
    }
  }
  return counts;
}

const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));

test('no file grows its untyped sites', () => {
  const current = measure();
  const offenders = Object.entries(current)
    .filter(([file, count]) => count > (baseline[file] || 0))
    .map(([file, count]) => `${file}: ${count} (baseline ${baseline[file] || 0})`);

  assert.deepEqual(offenders, []);
});

test('the baseline is pruned when a file is typed', () => {
  const current = measure();
  const stale = Object.entries(baseline)
    .filter(([file, count]) => (current[file] || 0) < count)
    .map(([file, count]) => `${file}: baseline ${count}, now ${current[file] || 0}`);

  assert.deepEqual(stale, []);
});

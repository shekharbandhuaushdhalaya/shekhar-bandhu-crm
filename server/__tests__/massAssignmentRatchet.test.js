const fs = require('fs');
const path = require('path');

// A create or update that forwards req.body straight into a model lets a client
// choose any field the schema does not explicitly strip. Each existing site is
// listed in massAssignmentBaseline.json; the count may only fall.
const PATTERNS = [
  /\.create\(\s*req\.body\s*\)/g,
  /\.\.\.req\.body\b/g,
  /Object\.assign\(\s*[A-Za-z_$][\w$.]*\s*,\s*req\.body\s*\)/g,
];

const SERVER_ROOT = path.resolve(__dirname, '..');

function listJsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : listJsFiles(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

function measure() {
  const counts = {};
  for (const file of listJsFiles(path.join(SERVER_ROOT, 'routes'))) {
    const text = fs.readFileSync(file, 'utf8');
    let count = 0;
    for (const pattern of PATTERNS) count += (text.match(pattern) || []).length;
    if (count > 0) counts[path.relative(SERVER_ROOT, file).split(path.sep).join('/')] = count;
  }
  return counts;
}

describe('mass assignment ratchet', () => {
  const baseline = JSON.parse(fs.readFileSync(path.join(__dirname, 'massAssignmentBaseline.json'), 'utf8'));

  test('no route forwards more of req.body into a model than the baseline allows', () => {
    const current = measure();
    const offenders = Object.entries(current)
      .filter(([file, count]) => count > (baseline[file] || 0))
      .map(([file, count]) => `${file}: ${count} (baseline ${baseline[file] || 0})`);

    expect(offenders).toEqual([]);
  });

  test('the baseline is pruned when a site is fixed', () => {
    const current = measure();
    const stale = Object.entries(baseline)
      .filter(([file, count]) => (current[file] || 0) < count)
      .map(([file, count]) => `${file}: baseline ${count}, now ${current[file] || 0}`);

    // Lower the number in the baseline file rather than leaving slack for a new site.
    expect(stale).toEqual([]);
  });
});

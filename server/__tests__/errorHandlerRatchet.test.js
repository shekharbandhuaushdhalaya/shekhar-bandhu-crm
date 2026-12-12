const fs = require('fs');
const path = require('path');

// `res.status(400).json({ error: err.message })` reports every failure, including
// a dropped connection or a coding error, as input the caller can fix, and echoes
// the driver's message while doing it. utils/httpErrors.js answers instead: the
// intended status for input the caller can fix, a logged 500 for everything else.
// Each remaining site is listed with its count; the count may only fall.
const PATTERN = /status\(\d{3}\)\.json\(\{\s*error:\s*\w+\.message/g;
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
    const count = (fs.readFileSync(file, 'utf8').match(PATTERN) || []).length;
    if (count > 0) counts[path.relative(SERVER_ROOT, file).split(path.sep).join('/')] = count;
  }
  return counts;
}

describe('error handler ratchet', () => {
  const baseline = JSON.parse(fs.readFileSync(path.join(__dirname, 'errorHandlerBaseline.json'), 'utf8'));

  test('no route adds another raw err.message 400', () => {
    const current = measure();
    const offenders = Object.entries(current)
      .filter(([file, count]) => count > (baseline[file] || 0))
      .map(([file, count]) => `${file}: ${count} (baseline ${baseline[file] || 0})`);

    expect(offenders).toEqual([]);
  });

  test('the baseline is pruned when a handler is converted', () => {
    const current = measure();
    const stale = Object.entries(baseline)
      .filter(([file, count]) => (current[file] || 0) < count)
      .map(([file, count]) => `${file}: baseline ${count}, now ${current[file] || 0}`);

    expect(stale).toEqual([]);
  });
});

describe('route logging seam', () => {
  test('routes log through utils/logger, not console', () => {
    const offenders = [];
    for (const file of listJsFiles(path.join(SERVER_ROOT, 'routes'))) {
      const text = fs.readFileSync(file, 'utf8');
      if (/console\.(log|error|warn|info|debug)\(/.test(text)) {
        offenders.push(path.relative(SERVER_ROOT, file).split(path.sep).join('/'));
      }
    }
    expect(offenders).toEqual([]);
  });
});

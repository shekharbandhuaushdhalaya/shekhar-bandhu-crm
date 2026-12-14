const fs = require('fs');
const path = require('path');

// The financial year starts on April 1 in IST. Deriving it from the host clock
// put documents created between 00:00 and 05:30 IST in the previous year, which
// moves TCS cumulative totals. utils/istDate.js owns the calculation; nothing
// else may reimplement it.
const SERVER_ROOT = path.resolve(__dirname, '..');
const ALLOWED = new Set(['utils/istDate.js']);
const PATTERNS = [
  /month\s*>=\s*3/,
  /getMonth\(\)\s*>=\s*3/,
  /fyStartYear/,
  /financialYear.*getMonth\(\)/i,
  /getMonth\(\).*financialYear/i,
];

function listJsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', '__tests__', '.git'].includes(entry.name)) return [];
      return listJsFiles(full);
    }
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

describe('financial year calculation has one owner', () => {
  test('no module derives the April boundary from a local month index', () => {
    const offenders = [];
    for (const file of listJsFiles(SERVER_ROOT)) {
      const rel = path.relative(SERVER_ROOT, file).split(path.sep).join('/');
      if (ALLOWED.has(rel)) continue;
      const text = fs.readFileSync(file, 'utf8');
      text.split('\n').forEach((line, index) => {
        if (line.trimStart().startsWith('//')) return;
        if (PATTERNS.some(pattern => pattern.test(line))) offenders.push(`${rel}:${index + 1}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});

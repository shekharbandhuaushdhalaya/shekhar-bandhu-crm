const fs = require('fs');
const path = require('path');

// An environment variable that the code reads but .env.example omits is a
// deployment trap: the service starts, then behaves differently from the one
// the operator thought they configured.
const SERVER_ROOT = path.resolve(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '__tests__', '.git']);

function listJsFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : listJsFiles(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

function usedVariables() {
  const used = new Map();
  for (const file of listJsFiles(SERVER_ROOT)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(/process\.env\.([A-Z0-9_]+)/g)) {
      if (!used.has(match[1])) used.set(match[1], path.relative(SERVER_ROOT, file));
    }
  }
  return used;
}

function documentedVariables() {
  const text = fs.readFileSync(path.join(SERVER_ROOT, '.env.example'), 'utf8');
  return new Set(
    text.split('\n')
      .filter(line => /^[A-Z0-9_]+=/.test(line))
      .map(line => line.split('=')[0])
  );
}

describe('environment documentation', () => {
  test('every variable the server reads is in .env.example', () => {
    const documented = documentedVariables();
    const missing = [...usedVariables().entries()]
      .filter(([name]) => !documented.has(name))
      .map(([name, file]) => `${name} (first read in ${file})`);

    expect(missing).toEqual([]);
  });
});

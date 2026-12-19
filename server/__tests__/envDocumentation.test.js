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

// Three ways a variable is read: directly, by subscript, and through the flag helper
// that takes the name as an argument. The helper form is how a flag can be read without
// ever naming it on a `process.env` line, which is exactly how the ledger flags went
// undocumented until this test learned to see them.
const READ_PATTERNS = [
  /process\.env\.([A-Z0-9_]+)/g,
  /process\.env\[['"]([A-Z0-9_]+)['"]\]/g,
  /readFlag\(\s*[A-Za-z_$][\w$]*\s*,\s*['"]([A-Z0-9_]+)['"]\s*\)/g,
];

// A fourth way: a helper that takes the whole env object and reads it with a dot
// (utils/restoreSafety.js does this so a test can pass its own env). Scoped to the
// running service, because the one-off scripts under scripts/ each read a per-run
// confirmation literal that belongs in the script, not in a deployment file.
const ENV_OBJECT_PATTERN = /\benv\??\.([A-Z][A-Z0-9_]{3,})\b/g;

function usedVariables() {
  const used = new Map();
  for (const file of listJsFiles(SERVER_ROOT)) {
    const text = fs.readFileSync(file, 'utf8');
    const relative = path.relative(SERVER_ROOT, file);
    const patterns = relative.startsWith('scripts' + path.sep)
      ? READ_PATTERNS
      : [...READ_PATTERNS, ENV_OBJECT_PATTERN];
    for (const pattern of patterns) {
      for (const match of text.matchAll(pattern)) {
        if (!used.has(match[1])) used.set(match[1], relative);
      }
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

  // Without this, a change that stops walking a directory would quietly pass.
  test('the scan reaches services and utils, not only routes and src', () => {
    const files = listJsFiles(SERVER_ROOT).map(file => path.relative(SERVER_ROOT, file));
    expect(files.some(file => file.startsWith('services' + path.sep))).toBe(true);
    expect(files.some(file => file.startsWith('utils' + path.sep))).toBe(true);
  });

  test('a flag read through the helper is seen by the scan', () => {
    const used = usedVariables();
    expect(used.has('LEDGER_COGS_ENABLED')).toBe(true);
    expect(used.has('LEDGER_PRODUCTION_POSTING_ENABLED')).toBe(true);
  });
});

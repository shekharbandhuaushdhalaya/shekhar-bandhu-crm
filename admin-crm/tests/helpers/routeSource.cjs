// Reads a route (or any source file) together with the module it lazy-loads.
// A route file that is only a React.lazy wrapper holds no markup, so a source
// assertion written against the route path would silently stop covering the
// screen once the implementation moves into its own module.
const fs = require('node:fs');
const path = require('node:path');

const PROJECT_ROOT = path.join(__dirname, '..', '..');
const TEST_DIR = path.join(__dirname, '..');
const LAZY_IMPORT = /lazy\(\s*\(\)\s*=>\s*import\(\s*['"]([^'"]+)['"]\s*\)\s*\)/g;

function resolveModule(fromFile, specifier) {
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [base, `${base}.tsx`, `${base}.ts`, path.join(base, 'index.tsx'), path.join(base, 'index.ts')];
  return candidates.find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile()) || null;
}

function collect(absPath, seen, depth) {
  if (depth > 3 || seen.has(absPath) || !fs.existsSync(absPath)) return '';
  seen.add(absPath);
  const source = fs.readFileSync(absPath, 'utf8');
  const parts = [source];
  for (const [, specifier] of source.matchAll(LAZY_IMPORT)) {
    const target = resolveModule(absPath, specifier);
    if (target) parts.push(collect(target, seen, depth + 1));
  }
  return parts.join('\n');
}

function readSource(projectRelativePath) {
  return collect(path.join(PROJECT_ROOT, projectRelativePath), new Set(), 0);
}

function readRoute(relativePath) {
  return collect(path.join(TEST_DIR, relativePath), new Set(), 0);
}

module.exports = { readRoute, readSource };

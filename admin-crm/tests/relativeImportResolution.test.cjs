const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const roots = ['app', 'components', 'features', 'screens', 'utils', 'constants'];
const extensions = ['', '.ts', '.tsx', '.js', '.jsx', '.json', '.png', '.jpg', '.svg', '/index.ts', '/index.tsx'];

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return /\.(tsx?|jsx?)$/.test(entry.name) ? [full] : [];
  });
}

const resolves = target => extensions.some(ext => fs.existsSync(target + ext)) || (
  target.endsWith('.woff2') &&
  fs.existsSync(target.replace(`${path.sep}fonts-web${path.sep}`, `${path.sep}fonts${path.sep}`).replace(/\\.woff2$/, '.ttf')) &&
  fs.existsSync(path.join(root, 'scripts', 'generate-web-fonts.py'))
);

// Moving a route into app/<domain>/index.tsx breaks every relative path that
// was not rebased, and the bundler only reports the first one. Check them all.
test('every relative import and asset require resolves to a file', () => {
  const broken = [];
  for (const dir of roots) {
    const base = path.join(root, dir);
    if (!fs.existsSync(base)) continue;
    for (const file of walk(base)) {
      const source = fs
        .readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '');
      for (const match of source.matchAll(/(?:from\s*|require\(\s*)'(\.{1,2}\/[^']+)'/g)) {
        const target = path.resolve(path.dirname(file), match[1]);
        if (!resolves(target)) broken.push(`${path.relative(root, file)} -> ${match[1]}`);
      }
    }
  }
  assert.deepEqual(broken, [], `unresolved relative paths:\n${broken.join('\n')}`);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

const faces = () => fs.readFileSync(path.join(root, 'constants', 'fontAssets.web.ts'), 'utf8')
  .match(/require\('\.\.\/assets\/fonts-web\/([^']+?)\.woff2'\)/g)
  .map((match) => match.match(/fonts-web\/([^']+?)\.woff2/)[1]);

const generated = () => {
  const source = fs.readFileSync(path.join(root, 'scripts', 'build-web-fonts.py'), 'utf8');
  const block = source.slice(source.indexOf('FACES = ['), source.indexOf(']', source.indexOf('FACES = [')));
  return [...block.matchAll(/'([^']+)'/g)].map((match) => match[1]);
};

test('the font generator produces exactly the faces the web bundle requires', () => {
  // `assets/fonts-web/*.woff2` is generated and ignored, and this file's own comment said it was
  // "generated before each production web export" while no generator existed: the web build failed
  // on the first require and nothing else noticed, because nothing imports this module natively.
  assert.deepEqual(generated().sort(), faces().sort(), 'fontAssets.web.ts and build-web-fonts.py disagree');
});

test('every web font is built before the web export', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.match(pkg.scripts['build:web'], /fonts:web/);
  assert.match(pkg.scripts['build:web'], /expo export/);
});

test('the bundled ttf original behind every generated face exists', () => {
  const missing = generated().filter((face) => !fs.existsSync(path.join(root, 'assets', 'fonts', `${face}.ttf`)));
  assert.deepEqual(missing, []);
});

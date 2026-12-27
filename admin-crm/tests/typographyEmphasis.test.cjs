const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

function sources(dir, out = []) {
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (!/node_modules/.test(rel)) sources(rel, out); }
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(rel);
  }
  return out;
}

const files = ['app', 'components', 'features', 'screens', 'utils', 'constants'].flatMap(dir => sources(dir));

test('no style body composes emphasis onto a text role by hand', () => {
  const offenders = [];
  for (const file of files) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    for (const match of source.matchAll(/\{[^{}]*\.\.\.Semibold[^{}]*\}/g)) {
      if (/\.\.\.Typography\.(body|caption)\b/.test(match[0])) offenders.push(`${file}: ${match[0].replace(/\s+/g, ' ')}`);
    }
  }
  assert.deepEqual(offenders, [], 'use Typography.bodyStrong or Typography.captionStrong instead');
});

test('the hand-composed weight residue only shrinks', () => {
  // What is left is `{ ...Typography.h3, ...Semibold, color }`: a heading at 600 rather than the
  // role's 700. That is a house-style decision per heading, so it is counted rather than replaced.
  const RESIDUE = 93;
  const count = files.reduce((total, file) => {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    return total + (source.match(/\.\.\.Semibold/g) || []).length;
  }, 0);
  assert.ok(count <= RESIDUE, `the weight residue grew from ${RESIDUE} to ${count}; new emphasis composes a role`);
});

test('the strong roles exist and are exported', () => {
  const theme = fs.readFileSync(path.join(root, 'constants', 'theme.ts'), 'utf8');
  assert.match(theme, /bodyStrong: \{ fontFamily: 'Inter_600'/);
  assert.match(theme, /captionStrong: \{ fontFamily: 'Inter_600'/);
});

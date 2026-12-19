const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../constants/theme.ts'), 'utf8');
const block = source.split('export const Typography = {')[1].split('} satisfies')[0];

const roles = {};
for (const match of block.matchAll(/^\s{2}(\w+):\s*\{([^}]*)\}/gm)) {
  const [, name, body] = match;
  const size = body.match(/fontSize:\s*(\d+(?:\.\d+)?)/);
  const line = body.match(/lineHeight:\s*(\d+(?:\.\d+)?)/);
  roles[name] = { fontSize: size && Number(size[1]), lineHeight: line && Number(line[1]) };
}

test('the type scale has no two sizes one point apart', () => {
  // A 13 against a 14 is invisible on screen and costs a decision per screen, which is how the
  // scale grew to nine roles. Equal sizes are allowed while two names share one role.
  const sizes = [...new Set(Object.values(roles).map(role => role.fontSize))].sort((a, b) => a - b);
  for (let i = 1; i < sizes.length; i += 1) {
    assert.ok(sizes[i] - sizes[i - 1] >= 2, `${sizes[i - 1]} and ${sizes[i]} are one point apart`);
  }
});

test('bodySm is an alias of body, not a smaller body', () => {
  assert.equal(roles.bodySm.fontSize, roles.body.fontSize);
  assert.equal(roles.bodySm.lineHeight, roles.body.lineHeight);
});

test('every role sets a size and a line height that clears it', () => {
  for (const [name, role] of Object.entries(roles)) {
    assert.ok(role.fontSize > 0, `${name} needs a fontSize`);
    assert.ok(role.lineHeight >= role.fontSize, `${name} line height is below its size`);
  }
});

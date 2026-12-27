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
  const family = body.match(/fontFamily:\s*'([^']+)'/);
  const weight = body.match(/fontWeight:\s*'([^']+)'/);
  const tracking = body.match(/letterSpacing:\s*(-?\d+(?:\.\d+)?)/);
  roles[name] = {
    fontSize: size && Number(size[1]),
    lineHeight: line && Number(line[1]),
    family: family && family[1],
    weight: weight && weight[1],
    tracking: tracking ? Number(tracking[1]) : 0,
  };
}

test('the scale has no role a screen could confuse with another', () => {
  // A 13 against a 14 is invisible on screen and costs a decision per screen, which is how the
  // scale grew a `bodySm` that nobody could tell apart from `body`.
  const sizes = [...new Set(Object.values(roles).map(role => role.fontSize))].sort((a, b) => a - b);
  for (let i = 1; i < sizes.length; i += 1) {
    assert.ok(sizes[i] - sizes[i - 1] >= 2, `${sizes[i - 1]} and ${sizes[i]} are one point apart`);
  }
});

test('there is one body role, and one emphasised body that differs only in weight', () => {
  const bodyRoles = Object.keys(roles).filter(name => name.toLowerCase().startsWith('body'));
  assert.deepEqual(bodyRoles.sort(), ['body', 'bodyStrong'], 'emphasis is a role, not a second size');
  const { body, bodyStrong } = roles;
  assert.equal(bodyStrong.fontSize, body.fontSize);
  assert.equal(bodyStrong.tracking, body.tracking);
  assert.notEqual(String(bodyStrong.weight), String(body.weight), 'bodyStrong must actually be stronger');
});

test('no role is another role in disguise', () => {
  // `bodySm` was `body` with a 13 and `eyebrow` was `caption` with 0.1 of tracking: a second name
  // for one body, which is how two screens drift apart. A role has to differ in something visible.
  const seen = new Map();
  for (const [name, role] of Object.entries(roles)) {
    const key = [role.family, role.fontSize, role.weight, role.tracking].join('/');
    assert.equal(seen.get(key), undefined, `${name} renders exactly as ${seen.get(key)}`);
    seen.set(key, name);
  }
});

test('every role sets a size and a line height that clears it', () => {
  for (const [name, role] of Object.entries(roles)) {
    assert.ok(role.fontSize > 0, `${name} needs a fontSize`);
    assert.ok(role.lineHeight >= role.fontSize, `${name} line height is below its size`);
  }
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { getAvatarColor } = require('../.test-dist/utils/avatar.js');

const colors = {
  primary: '#123456',
  success: '#234567',
  warning: '#345678',
  danger: '#456789',
  info: '#56789A',
};

test('returns a deterministic palette entry for the same name', () => {
  assert.deepEqual(getAvatarColor('Asha Sharma', colors), getAvatarColor('Asha Sharma', colors));
});

const tint = (hex) => {
  const channel = (offset) => parseInt(hex.slice(offset, offset + 2), 16);
  return `rgba(${channel(1)},${channel(3)},${channel(5)},0.08)`;
};

test('tints the supplied theme color behind its own text', () => {
  const reached = new Set();
  for (const name of ['', 'c', 'd', 'e', 'f', 'g', 'h']) {
    const entry = getAvatarColor(name, colors);
    assert.ok(Object.values(colors).includes(entry.text), `${name} must use a supplied token`);
    assert.equal(entry.bg, tint(entry.text));
    reached.add(entry.text);
  }
  assert.equal(reached.size, 5, 'every supplied token is reachable');
});

test('cycles through the semantic palette and introduces no hue of its own', () => {
  const semantic = new Set(Object.values(colors));
  for (const name of ['g', 'h', 'i', 'j', 'k', 'l']) {
    assert.ok(semantic.has(getAvatarColor(name, colors).text), `${name} must reuse a theme token`);
  }
});

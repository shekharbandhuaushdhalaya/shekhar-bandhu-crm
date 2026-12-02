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

test('uses only the supplied theme colors for the first five palette entries', () => {
  assert.deepEqual(getAvatarColor('', colors), { bg: '#12345615', text: '#123456' });
  assert.deepEqual(getAvatarColor('a', colors), { bg: '#23456715', text: '#234567' });
  assert.deepEqual(getAvatarColor('b', colors), { bg: '#34567815', text: '#345678' });
  assert.deepEqual(getAvatarColor('c', colors), { bg: '#45678915', text: '#456789' });
  assert.deepEqual(getAvatarColor('d', colors), { bg: '#56789A15', text: '#56789A' });
});

test('keeps fallback palette entries stable', () => {
  assert.deepEqual(getAvatarColor('e', colors), { bg: '#8A2BE215', text: '#8A2BE2' });
  assert.deepEqual(getAvatarColor('f', colors), { bg: '#FF00FF15', text: '#FF00FF' });
});

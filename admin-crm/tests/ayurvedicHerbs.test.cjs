const test = require('node:test');
const assert = require('node:assert/strict');
const { lookupAyurvedicHerb } = require('../.test-dist/utils/ayurvedicHerbs.js');

test('finds herbs by canonical common name without case sensitivity', () => {
  const result = lookupAyurvedicHerb('ashwagandha');
  assert.equal(result?.botanicalName, 'Withania somnifera (L.) Dunal');
});

test('finds herbs through common-name aliases', () => {
  const result = lookupAyurvedicHerb('GILOY');
  assert.equal(result?.botanicalName, 'Tinospora cordifolia (Willd.) Hook.f. & Thomson');
});

test('trims input and matches multi-word common names', () => {
  const result = lookupAyurvedicHerb('  white musli  ');
  assert.equal(result?.botanicalName, 'Chlorophytum borivilianum Santapau');
});

test('preserves Schedule E1 classification for listed herbs', () => {
  const result = lookupAyurvedicHerb('VATSANABHA');
  assert.equal(result?.isScheduleE1, true);
  assert.equal(result?.category, 'Schedule E1');
});

test('returns null for empty or unknown names', () => {
  assert.equal(lookupAyurvedicHerb('  '), null);
  assert.equal(lookupAyurvedicHerb('not a real herb'), null);
});

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  DICTIONARY,
  LANGUAGES,
  translate,
  untranslatedKeys,
} = require('../.test-dist/utils/i18n.js');

test('the same preference text, in two languages', () => {
  assert.equal(translate('home.greeting', 'en'), 'Hello');
  assert.equal(translate('home.greeting', 'hi'), 'नमस्ते');
  assert.equal(translate('home.ask', 'hi'), 'आज क्या करना है?');
});

test('every key is translated, and the list of missing ones is empty rather than unknown', () => {
  assert.deepEqual(untranslatedKeys('en'), []);
  assert.deepEqual(untranslatedKeys('hi'), []);
  for (const key of Object.keys(DICTIONARY)) {
    assert.ok(DICTIONARY[key].en, `${key} has no English text`);
    assert.ok(DICTIONARY[key].hi, `${key} has no Hindi text`);
  }
});

test('a half-translated dictionary is listed, not silently English', () => {
  const half = { 'home.greeting': { en: 'Hello', hi: 'नमस्ते' }, 'home.ask': { en: 'What now?' } };
  assert.deepEqual(untranslatedKeys('hi', half), ['home.ask']);
  assert.equal(translate('home.ask', 'hi', half), 'What now?');
});

test('a key that does not exist renders as the key, so a typo is visible in review', () => {
  assert.equal(translate('home.greting', 'hi'), 'home.greting');
});

test('an unknown language falls back to English rather than to an empty label', () => {
  assert.equal(translate('home.greeting', 'mr'), 'Hello');
});

test('the toggle offers exactly the languages the dictionary knows', () => {
  assert.deepEqual(LANGUAGES.map(language => language.id), ['en', 'hi']);
  for (const { id, label } of LANGUAGES) assert.ok(label.length > 0);
});

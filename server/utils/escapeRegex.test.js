const { escapeRegex } = require('./escapeRegex');

test('escapes regex metacharacters so search input is treated literally', () => {
  expect(escapeRegex('a+b(c).[x]')).toBe('a\\+b\\(c\\)\\.\\[x\\]');
});

test('bounds and stringifies untrusted query values', () => {
  expect(escapeRegex(['abc', 'def'])).toBe('abc,def');
  expect(escapeRegex('x'.repeat(150))).toHaveLength(100);
});

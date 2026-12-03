const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'components', 'PageHeader.tsx'),
  'utf8'
);

test('PageHeader keeps route titles out of page content by default', () => {
  assert.match(source, /showTitle\?: boolean/);
  assert.match(source, /showTitle = false/);
  assert.match(source, /showTitle \? <Text accessibilityRole="header"/);
});

test('PageHeader preserves optional navigation context and actions without a title', () => {
  assert.match(source, /backButton \|\| showTitle \|\| subtitle \|\| eyebrow/);
  assert.match(source, /renderActions \? renderActions\(\)/);
});

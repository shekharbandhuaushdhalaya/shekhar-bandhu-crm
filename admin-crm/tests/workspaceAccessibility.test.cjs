const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../components/WorkspacePrimitives.tsx'), 'utf8');

test('workspace tabs expose tab semantics, readable labels and selected state', () => {
  assert.match(source, /accessibilityRole="tablist"/);
  assert.match(source, /accessibilityRole="tab" accessibilityLabel={tab\.label} accessibilityState={{ selected: active }}/);
});

test('workspace breadcrumbs and empty-state actions expose accessible names and roles', () => {
  assert.match(source, /accessibilityRole={item\.onPress \? 'link' : 'text'} accessibilityLabel={item\.label}/);
  assert.match(source, /accessibilityRole="button" accessibilityLabel={actionLabel}/);
});

test('workspace loading state exposes a labelled busy progress indicator', () => {
  assert.match(source, /accessibilityRole="progressbar" accessibilityLabel={title} accessibilityState={{ busy: true }}/);
});

test('workspace errors are announced as alerts with a readable message', () => {
  assert.match(source, /accessibilityRole="alert" accessibilityLabel={`Unable to load this workspace\. \$\{message\}`}/);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const commonStyles = fs.readFileSync(path.join(__dirname, '../constants/commonStyles.ts'), 'utf8');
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

test('PageHeader breadcrumbs expose link/text roles and accessible names', () => {
  assert.match(source, /accessibilityRole=\{bc\.onPress \? 'link' : 'text'\}/);
  assert.match(source, /accessibilityLabel=\{\`Breadcrumb: \$\{bc\.label\}\`\}/);
  assert.match(source, /accessibilityState=\{\{ disabled: !bc\.onPress \}\}/);
});

test('PageHeader stacks content and wraps breadcrumb/action rows on narrow screens', () => {
  assert.match(source, /width < 768 && \{ flexDirection: 'column'/);
  assert.match(source, /breadcrumbsRow: \{[^}]*flexWrap: 'wrap'/s);
  assert.match(source, /actions: \{[^}]*flexWrap: 'wrap'/s);
});


test('PageHeader back and breadcrumb controls provide 44-point touch targets', () => {
  assert.match(source, /backButton: \{[^}]*width: 44,[^}]*height: 44,[^}]*minWidth: 44,[^}]*minHeight: 44/s);
  assert.match(source, /style=\{styles\.minHeight44Center\}/);
  assert.match(commonStyles, /minHeight44Center: \{ minHeight: 44, justifyContent: 'center' \}/);
});

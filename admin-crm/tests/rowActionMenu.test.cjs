const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('the row menu is a dialog, so it inherits the backdrop, Escape and the focus trap', () => {
  const menu = read('components/RowActionMenu.tsx');
  assert.match(menu, /from '\.\/AppModal'/);
  assert.match(menu, /<AppModal visible=\{open\} onClose=\{\(\) => setOpen\(false\)\}/);
  assert.doesNotMatch(menu, /from 'react-native'[\s\S]*?\bModal\b/, 'no second overlay implementation');
});

test('the trigger is a 44-point control with a name', () => {
  const menu = read('components/RowActionMenu.tsx');
  assert.match(menu, /trigger: \{ width: 44, height: 44/);
  assert.match(menu, /accessibilityRole="button"\n\s+accessibilityLabel=\{accessibilityLabel\}/);
  assert.match(menu, /accessibilityState=\{\{ expanded: open \}\}/);
});

test('an action closes the menu before it runs, and a disabled one says so', () => {
  const menu = read('components/RowActionMenu.tsx');
  assert.match(menu, /setOpen\(false\);\n\s+action\.onPress\(\);/, 'the sheet must not stay open behind the action');
  assert.match(menu, /accessibilityState=\{\{ disabled: action\.disabled \}\}/);
  assert.match(menu, /disabled=\{action\.disabled\}/);
});

test('a table row carries one visible action and a menu, not a row of pills', () => {
  const orders = read('screens/integrated/RouteScreen_orders.tsx');
  const pills = (orders.match(/styles\.actionPillBtn/g) || []).length;
  assert.equal(pills, 1, 'the primary verb stays a pill; the rest live in the menu');
  assert.match(orders, /<RowActionMenu[\s\S]*?title=\{`Order #\$\{o\._id\.slice\(-6\)\}`\}/);
  assert.match(orders, /accessibilityLabel=\{`Actions for order #\$\{o\._id\.slice\(-6\)\}`\}/);
  assert.match(orders, /label: 'Start processing'/);
  assert.match(orders, /label: 'Create challan'/);
});

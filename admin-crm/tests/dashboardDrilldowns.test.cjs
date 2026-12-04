const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../app/index.tsx'), 'utf8');

test('dashboard pulse metrics expose accessible drilldowns for permitted destinations', () => {
  assert.match(source, /function DashboardPulseMetric/);
  assert.match(source, /accessibilityRole="button"/);
  assert.match(source, /onPress=\{canViewOrders \? \(\) => router\.push\('\/orders'\) : undefined\}/);
  assert.match(source, /onPress=\{canViewContacts \? \(\) => router\.push\('\/salescrm'\) : undefined\}/);
  assert.match(source, /onPress=\{canViewInventory \? \(\) => router\.push\('\/inventories'\) : undefined\}/);
  assert.match(source, /onPress=\{\(\) => router\.push\('\/reports'\)\}/);
});

test('MR analytics date-window controls announce their selected state', () => {
  assert.match(source, /accessibilityLabel=\{\`\$\{d\.label\} performance window\`\}/);
  assert.match(source, /accessibilityState=\{\{ selected: dateRange === d\.id \}\}/);
});

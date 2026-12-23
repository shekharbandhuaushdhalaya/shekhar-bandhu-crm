const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('the density preference is stored and restored beside the theme', () => {
  const theme = read('utils/themeContext.tsx');
  assert.match(theme, /density: Density;/);
  assert.match(theme, /toggleDensity: \(\) => void;/);
  assert.match(theme, /AsyncStorage\.getItem\('vp_crm_density'\)/);
  assert.match(theme, /AsyncStorage\.setItem\('vp_crm_density', next\)/);
});

test('compact rows shrink vertical padding, not the 44-point minimum row height', () => {
  const detail = read('components/DetailTable.tsx');
  assert.match(detail, /compactCell: \{ paddingVertical: Spacing\.xs \}/);
  assert.match(detail, /density === 'compact' && styles\.compactCell/);

  const table = read('components/DataTable.tsx');
  assert.match(table, /compactRow: \{ paddingVertical: Spacing\.xs \}/);
  assert.match(table, /density === 'compact' && styles\.compactRow/);
  assert.match(table, /minHeight: 44/);
});

test('the sidebar carries the theme switch and log out, and nothing else', () => {
  const sidebar = read('components/Sidebar.tsx');
  assert.match(sidebar, /onPress=\{toggleTheme\}/);
  assert.match(sidebar, /accessibilityLabel="Log out"/);
  // The rail no longer carries a row-density switch; the stored preference still
  // drives DataTable and DetailTable, so the setting is read, just not offered here.
  assert.doesNotMatch(sidebar, /toggleDensity/);
});

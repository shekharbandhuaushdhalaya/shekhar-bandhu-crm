const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const layout = read('app/_layout.tsx');
const loader = read('components/AyurvedicLoader.tsx');
const commonStyles = read('constants/commonStyles.ts');

test('the global loading overlay wrapper fills the modal so the loader card is not squeezed to one word wide', () => {
  assert.match(layout, /<View style=\{styles\.flexFill\}>\s*<AyurvedicLoader \/>\s*<\/View>/);
  // flexFill now comes from the shared sheet useStyles() merges into every screen.
  assert.match(commonStyles, /flexFill: \{ flex: 1 \}/);
});

test('the loader owns the progressbar role, so it is announced once', () => {
  assert.match(loader, /accessibilityRole="progressbar"/);
  assert.match(loader, /accessibilityState=\{\{ busy: true \}\}/);
  assert.equal(layout.includes('accessibilityRole="progressbar"'), false);
});

test('the loader shows one message and no rotating verse', () => {
  assert.equal(/AYURVEDIC_PHRASES|setInterval/.test(loader), false);
  assert.match(loader, /message \?\? 'Loading…'/);
});

test('the layout does not add a second dimming layer on top of the loader backdrop', () => {
  const block = layout.slice(layout.indexOf('{globalLoading && ('), layout.indexOf('</Modal>'));
  assert.equal(/rgba\(0,\s*0,\s*0/.test(block), false);
});

test('the loader card has a minimum width so it stays readable even in a narrow parent', () => {
  assert.match(loader, /card:\s*\{[\s\S]*?minWidth:\s*2[4-9]\d[\s\S]*?\}/);
  assert.match(loader, /card:\s*\{[\s\S]*?width:\s*'100%'[\s\S]*?\}/);
});

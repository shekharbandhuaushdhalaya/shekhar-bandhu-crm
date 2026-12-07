const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const layout = read('app/_layout.tsx');
const sidebar = read('components/Sidebar.tsx');

test('the sidebar has no "Recent" section and the layout does not track recent pages', () => {
  for (const source of [layout, sidebar]) {
    assert.equal(/recentPaths|setRecentPaths|recentItems/.test(source), false);
    assert.equal(/>\s*RECENT\s*</.test(source), false);
  }
});

test('desktop shell: the sidebar is a fixed full-height column, and the top navigation lives in the content column beside it', () => {
  const sidebarAt = layout.indexOf('styles.fixedSidebar');
  const contentAt = layout.indexOf('styles.contentColumn');
  const headerAt = layout.indexOf('<TopHeader');
  const navAt = layout.indexOf('<WorkspaceNavigation');
  assert.ok(sidebarAt > 0 && contentAt > sidebarAt, 'fixed sidebar must come before the content column');
  assert.ok(headerAt > contentAt && navAt > contentAt, 'TopHeader and WorkspaceNavigation must be inside the content column');
  assert.match(layout, /isDesktop && styles\.wrapperDesktop/);
});

test('on desktop the page is locked to the viewport so only the content column scrolls', () => {
  assert.match(layout, /wrapperDesktop:[\s\S]*?flexDirection: 'row'[\s\S]*?100vh[\s\S]*?overflow: 'hidden'/);
  assert.match(layout, /fixedSidebar:[\s\S]*?height: '100%'/);
});

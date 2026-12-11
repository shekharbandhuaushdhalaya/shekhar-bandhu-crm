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
  assert.ok(sidebarAt > 0 && contentAt > sidebarAt, 'fixed sidebar must come before the content column');
  assert.ok(headerAt > contentAt, 'TopHeader must be inside the content column');
  assert.match(layout, /isDesktop && styles\.wrapperDesktop/);
});

test('workspace pages are switched from the header, not a second navigation strip', () => {
  assert.equal(layout.includes('<WorkspaceNavigation'), false, 'the standalone workspace tab strip is gone');
  const headerStart = layout.indexOf('const TopHeader = memo(');
  const headerEnd = layout.indexOf('// Sidebar extracted to components/Sidebar.tsx');
  assert.ok(headerStart > 0 && headerEnd > headerStart, 'TopHeader source must be locatable');
  assert.ok(layout.slice(headerStart, headerEnd).includes('<WorkspaceSwitcher'), 'the workspace switcher renders inside the header');
});

test('the sidebar lists one row per workspace and no child pages', () => {
  assert.equal(/expandedGroup|childGroup/.test(sidebar), false, 'sidebar children are gone');
  assert.match(sidebar, /NAV_GROUPS\.map/);
});

test('on desktop the page is locked to the viewport so only the content column scrolls', () => {
  assert.match(layout, /wrapperDesktop:[\s\S]*?100vh[\s\S]*?overflow: 'hidden'/);
  assert.match(layout, /fixedSidebar:[\s\S]*?height: '100%'/);
});

test('the offline banner is a full-width bar above the sidebar, not a column beside it', () => {
  const bannerAt = layout.indexOf('styles.offlineBanner}');
  const shellAt = layout.indexOf('styles.shell,');
  const sidebarAt = layout.indexOf('styles.fixedSidebar');
  assert.ok(bannerAt > 0 && shellAt > bannerAt && sidebarAt > shellAt, 'banner, then the shell row, then the sidebar');
  assert.match(layout, /shellDesktop:[\s\S]*?flexDirection: 'row'/);
  assert.equal(/wrapperDesktop:[\s\S]{0,80}flexDirection: 'row'/.test(layout), false, 'the wrapper itself must stay a column');
});

test('the initial workspace shell renders without waiting for custom fonts', () => {
  const appText = read('components/AppText.tsx');
  assert.match(layout, /useFonts\(\{/);
  assert.match(layout, /display: 'swap'/);
  assert.match(layout, /SplashScreen\.hideAsync\(\)\.catch/);
  assert.doesNotMatch(layout, /if\s*\(!fontsLoaded\s*&&\s*!fontError\)\s*return null/);
  assert.match(appText, /Font\.isLoaded\(resolvedFamily\)/);
  assert.match(appText, /system-ui/);
});

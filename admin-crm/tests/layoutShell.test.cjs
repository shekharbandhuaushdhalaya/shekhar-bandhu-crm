const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const layout = read('app/_layout.tsx');
const shellStyles = read('features/shell/shellStyles.ts');
const header = read('features/shell/TopHeader.tsx');
const tabBar = read('features/shell/MobileTabBar.tsx');
const sidebar = read('components/Sidebar.tsx');
const appText = read('components/AppText.tsx');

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
  assert.match(shellStyles, /wrapperDesktop:/);
});

test('workspace pages are one pill row directly under the header', () => {
  for (const source of [layout, header, tabBar]) {
    assert.equal(source.includes('<WorkspaceNavigation'), false, 'the old hand-built tab strip is gone');
  }
  assert.match(header, /export const TopHeader = memo\(/);
  // The pages of a workspace are a visible row, not a menu on the title: the title is a
  // label, and the row is mounted once in the shell so every screen shares it.
  assert.equal(/WorkspaceSwitcher/.test(header), false, 'the title no longer opens a page menu');
  assert.ok(header.includes('styles.pageTitle'), 'the header renders the page name');
  assert.ok(layout.includes('<WorkspaceSwitcher />'), 'the pill row is mounted under the header');
  const headerAt = layout.indexOf('<TopHeader');
  const pillsAt = layout.indexOf('<WorkspaceSwitcher />');
  assert.ok(headerAt > 0 && pillsAt > headerAt, 'the pills come after the header that names the page');
});

test('the sidebar lists one row per workspace and no child pages', () => {
  assert.equal(/expandedGroup|childGroup/.test(sidebar), false, 'sidebar children are gone');
  assert.match(sidebar, /NAV_GROUPS\.map/);
});

test('the pill row is the shared tab primitive, not a second copy of it', () => {
  const switcher = read('components/WorkspaceSwitcher.tsx');
  const primitives = read('components/WorkspacePrimitives.tsx');
  // One row, one definition of "selected": the switcher passes its destinations to the
  // same component that draws a page's sections, in the pill variant.
  assert.match(switcher, /<WorkspaceTabs[\s\S]*?variant="pill"/);
  assert.equal(/<ScrollView/.test(switcher), false, 'the switcher must not scroll its own row');
  assert.equal(/pillRow:/.test(switcher), false, 'the row padding lives in the shared primitive');
  assert.match(primitives, /variant\?: 'underline' \| 'pill'/);
  assert.match(primitives, /pillTab:/);
  assert.match(primitives, /pillTabActive:/);
});

test('on desktop the page is locked to the viewport so only the content column scrolls', () => {
  assert.match(shellStyles, /wrapperDesktop:[\s\S]*?100vh[\s\S]*?overflow: 'hidden'/);
  assert.match(shellStyles, /fixedSidebar:[\s\S]*?height: '100%'/);
});

test('the offline banner is a full-width bar above the sidebar, not a column beside it', () => {
  const bannerAt = layout.indexOf('styles.offlineBanner}');
  const shellAt = layout.indexOf('styles.shell,');
  const sidebarAt = layout.indexOf('styles.fixedSidebar');
  assert.ok(bannerAt > 0 && shellAt > bannerAt && sidebarAt > shellAt, 'banner, then the shell row, then the sidebar');
  assert.match(shellStyles, /shellDesktop:[\s\S]*?flexDirection: 'row'/);
  assert.equal(/wrapperDesktop:[\s\S]{0,80}flexDirection: 'row'/.test(shellStyles), false, 'the wrapper itself must stay a column');
});

test('the initial workspace shell renders without waiting for custom fonts', () => {
  const appText = read('components/AppText.tsx');
  assert.match(layout, /useFonts\(FONT_ASSETS\)/);
  assert.match(read('constants/fontAssets.web.ts'), /FontDisplay\.SWAP/);
  assert.match(layout, /SplashScreen\.hideAsync\(\)\.catch/);
  assert.doesNotMatch(layout, /if\s*\(!fontsLoaded\s*&&\s*!fontError\)\s*return null/);
  assert.match(appText, /Font\.isLoaded\(resolvedFamily\)/);
  assert.match(appText, /system-ui/);
});


test('web uses generated WOFF2 font subsets while native retains TTF assets', () => {
  const webFonts = read('constants/fontAssets.web.ts');
  const nativeFonts = read('constants/fontAssets.ts');
  const metro = read('metro.config.js');
  const generator = read('scripts/generate-web-fonts.py');
  const pkg = JSON.parse(read('package.json'));

  assert.match(layout, /useFonts\(FONT_ASSETS\)/);
  assert.match(webFonts, /assets\/fonts-web\/Inter_500\.woff2/);
  assert.match(webFonts, /assets\/fonts-web\/NotoSansDevanagari_Regular\.woff2/);
  assert.match(webFonts, /FontDisplay\.SWAP/);
  assert.doesNotMatch(webFonts, /\.ttf/);
  assert.match(nativeFonts, /Inter_500\.ttf/);
  assert.match(nativeFonts, /NotoSansDevanagari_Regular\.ttf/);
  assert.doesNotMatch(nativeFonts, /\.woff2/);
  assert.match(metro, /assetExts\.push\('woff2'\)/);
  assert.match(pkg.scripts.build, /generate-web-fonts\.py.*expo export/);
  assert.match(generator, /0x0900, 0x097F/);
  assert.match(generator, /0x1CD0, 0x1CFF/);
  assert.match(generator, /0xA8E0, 0xA8FF/);
  assert.match(generator, /layout_features = \["\*"\]/);
  assert.match(generator, /failed the Devanagari glyph coverage check/);
  assert.match(appText, /NotoSansDevanagari_400, system-ui/);
});


test('heavy workspaces load on demand and show the shared route skeleton', () => {
  const routes = {
    inventories: 'InventoriesScreen',
    medicalreps: 'MedicalrepsScreen',
    manufacturing: 'ManufacturingScreen',
    reports: 'ReportsScreen',
    campaigns: 'CampaignsScreen',
    compliance: 'ComplianceScreen',
    audit: 'AuditScreen',
  };
  for (const [route, screen] of Object.entries(routes)) {
    const source = read('app/' + route + '/index.tsx');
    assert.ok(source.includes("lazy(() => import('../../screens/integrated/RouteScreen_" + route + "'))"), route + ' must use a dynamic screen import');
    assert.ok(source.includes('<Suspense fallback={<RouteLoadingSkeleton />}>'), route + ' must show the shared skeleton while loading');
  }
  const loading = read('components/RouteLoadingSkeleton.tsx');
  assert.ok(loading.includes('<TableSkeleton rows={5} columns={4} />'));
  assert.ok(loading.includes('accessibilityLabel="Loading workspace"'));
  assert.doesNotMatch(read('app/index.tsx'), /RouteLoadingSkeleton|React\.lazy/);
  assert.doesNotMatch(read('app/login.tsx'), /RouteLoadingSkeleton|React\.lazy/);
});

test('a signed-in user is sent home from the sign-in route instead of seeing the form inside the shell', () => {
  const gate = layout.indexOf('if (!user)');
  const loginRedirect = layout.indexOf("if (pathname === '/login')");
  const shell = layout.indexOf('styles.wrapperDesktop');
  assert.ok(loginRedirect > gate, 'the /login guard must follow the missing-session gate');
  assert.ok(shell > loginRedirect, 'the /login guard must run before the workspace shell is rendered');
  assert.match(layout, /<Redirect href=\{resolveHomePath\(profile\)\} \/>/);
});

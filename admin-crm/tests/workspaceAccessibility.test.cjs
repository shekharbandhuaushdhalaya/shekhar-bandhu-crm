const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { readRoute, readSource } = require('./helpers/routeSource.cjs');

const readScreen = routeFile => {
  const abs = path.join(__dirname, '..', routeFile);
  const sections = [readRoute(routeFile)];
  // Screens keep their routes under app/ and their components under the mirrored
  // features/ tree, so a screen's source is the route file plus both directories.
  const roots = [abs.replace(/\.tsx$/, ''), abs.replace(/\.tsx$/, '').replace(`${path.sep}app${path.sep}`, `${path.sep}features${path.sep}`)];
  for (const dir of new Set(roots)) {
    if (!fs.existsSync(dir)) continue;
    const walk = current => fs.readdirSync(current, { withFileTypes: true }).forEach(entry => {
      const entryPath = path.join(current, entry.name);
      if (entry.isDirectory()) walk(entryPath);
      else if (/\.tsx?$/.test(entry.name)) sections.push(readSource(path.relative(path.join(__dirname, '..'), entryPath)));
    });
    walk(dir);
  }
  return sections.join('\n');
};


const source = readRoute('../components/WorkspacePrimitives.tsx');
const appModalSource = readRoute('../components/AppModal.tsx');

// A dialog satisfies the back-dismissal contract either by wiring a raw Modal
// itself or by delegating to AppModal, which owns onRequestClose and the
// labelled close control. The primitive is asserted once, here.
function assertDialogContract(modalSource, relativePath) {
  if (/<AppModal\b/.test(modalSource)) {
    assert.match(appModalSource, /onRequestClose=\{handleClose\}/, 'components/AppModal.tsx');
    assert.match(appModalSource, /accessibilityRole="button" accessibilityLabel="Close dialog"/, 'components/AppModal.tsx');
    return;
  }
  assert.match(modalSource, /<Modal[^>]*onRequestClose=\{onClose\}/, relativePath);
  assert.match(modalSource, /accessibilityRole="button" accessibilityLabel="Close dialog"/, relativePath);
}
const buttonSource = readRoute('../components/WorkspaceButton.tsx');

test('workspace tabs expose tab semantics, readable labels and selected state', () => {
  assert.match(source, /accessibilityRole="tablist"/);
  assert.match(source, /accessibilityRole="tab" accessibilityLabel={tab\.label} accessibilityState={{ selected: active }}/);
});

test('workspace breadcrumbs and empty-state actions expose accessible names and roles', () => {
  assert.match(source, /accessibilityRole={item\.onPress \? 'link' : 'text'} accessibilityLabel={item\.label}/);
  assert.match(source, /WorkspaceButton label={actionLabel} onPress={onAction}/);
  assert.match(buttonSource, /accessibilityRole="button" accessibilityLabel={label}/);
});

test('workspace loading state exposes a labelled busy progress indicator', () => {
  assert.match(source, /accessibilityRole="progressbar" accessibilityLabel={title} accessibilityState={{ busy: true }}/);
});

test('workspace errors are announced as alerts with a readable message', () => {
  assert.match(source, /accessibilityRole="alert" accessibilityLabel={`Unable to load this workspace\. \$\{message\}`}/);
});

test('manufacturing dialogs support native back dismissal and accessible close controls', () => {
  const modalPaths = [
    '../features/manufacturing/modals/BMRReportModal.tsx',
    '../features/manufacturing/modals/BOMModal.tsx',
    '../features/manufacturing/modals/CoAModal.tsx',
    '../features/manufacturing/modals/LaunchBatchModal.tsx',
    '../features/manufacturing/modals/PharmacopoeiaModal.tsx',
    '../features/manufacturing/modals/StockTraceModal.tsx',
    '../features/manufacturing/modals/QCSignoffModal.tsx',
  ];

  for (const relativePath of modalPaths) {
    assertDialogContract(readRoute(relativePath), relativePath);
  }
});

test('manufacturing and GST workspace load errors are announced to assistive technology', () => {
  const qc = readRoute('../features/manufacturing/modals/FinishedProductQcModal.tsx');
  const gst = readRoute('../app/gst-returns.tsx');
  assert.match(qc, /<Text accessibilityRole="alert" style=\{styles\.error\}>\{loadError\}<\/Text>/);
  assert.match(gst, /<InlineAlert message=\{loadError\}/);
  assert.match(
    readRoute('../components/InlineAlert.tsx'),
    /accessibilityRole="alert"/,
    'InlineAlert must announce itself as an alert'
  );
});

test('remaining route-level dialogs handle native back dismissal', () => {
  const cases = [
    // campaigns moved its create/edit sheet onto AppModal, which owns onRequestClose and the busy guard.
    // The screen now lives in the lazy-loaded module, so inspect that implementation rather than its route wrapper.
    ['../screens/CampaignsScreen.tsx', /<AppModal[\s\S]{0,400}?onClose=\{handleCloseModal\}/],
    // the stage sheet is an AppModal too, so back dismissal is inherited
    ['../features/manufacturing/modals/StageActionModal.tsx', /<AppModal[\s\S]{0,400}?onClose=\{onClose\}/],
    // profile's MFA sheets share AppModal, which owns back dismissal
    ['../screens/ProfileScreen.tsx', /<AppModal[\s\S]{0,300}?onClose=\{\(\) => setMfaSetupModalVisible\(false\)\}/],
    ['../screens/ProfileScreen.tsx', /<AppModal[\s\S]{0,300}?onClose=\{\(\) => setMfaDisableModalVisible\(false\)\}/],
    ['../app/_layout.tsx', /<Modal transparent visible=\{globalLoading\} animationType="none" onRequestClose=\{\(\) => undefined\}/],
  ];

  for (const [relativePath, pattern] of cases) {
    const route = readRoute(relativePath);
    assert.match(route, pattern, relativePath);
  }

  assertDialogContract(readRoute('../features/manufacturing/modals/RawMaterialModal.tsx'), '../features/manufacturing/modals/RawMaterialModal.tsx');
});

test('sales, pipeline and quotation load errors are announced', () => {
  for (const relativePath of ['../app/orders.tsx', '../app/payments.tsx', '../app/quotations/index.tsx', '../app/pipeline/index.tsx']) {
    const route = readRoute(relativePath);
    assert.match(route, /<InlineAlert message=\{loadError\}/, relativePath);
  }

  const inlineAlert = readRoute('../components/InlineAlert.tsx');
  assert.match(inlineAlert, /accessibilityRole="alert"/);
  assert.match(inlineAlert, /accessibilityRole="button"/, 'the retry affordance must be exposed as a button');
});

test('every raw native Modal in app screens defines an Android back-dismiss handler', () => {
  const appRoot = path.join(__dirname, '../app');
  const featureRoot = path.join(__dirname, '../features');
  const visit = (directory) => fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return visit(fullPath);
    return entry.isFile() && /\.tsx?$/.test(entry.name) ? [fullPath] : [];
  });

  for (const filePath of [...visit(appRoot), ...visit(featureRoot)]) {
    const screen = fs.readFileSync(filePath, 'utf8');
    const modalTags = [...screen.matchAll(/<Modal\b[^>]*>/gs)];
    for (const match of modalTags) {
      assert.match(match[0], /onRequestClose\s*=/, path.relative(appRoot, filePath));
    }
  }
});

test('shared pressable controls expose a visible keyboard focus indicator and preserve focus callbacks', () => {
  const pressable = readRoute('../components/PressableOpacity.tsx');
  assert.match(pressable, /onFocus, onBlur/);
  assert.match(pressable, /onFocus=\{event => \{ setFocused\(true\); onFocus\?\.\(event\); \}\}/);
  assert.match(pressable, /onBlur=\{event => \{ setFocused\(false\); onBlur\?\.\(event\); \}\}/);
  // Web uses an outline so the ring cannot shift layout; native keeps the border.
  assert.match(pressable, /outlineWidth: 2, outlineColor: colors\.primary/);
  assert.match(pressable, /\{ borderWidth: 2, borderColor: colors\.primary \}/);
});

test('global header dashboard and profile actions expose accessible names', () => {
  const header = readRoute('../app/_layout.tsx');
  assert.match(header, /accessibilityRole="button"\s+accessibilityLabel="Go to dashboard"/);
  assert.match(header, /accessibilityRole="button" accessibilityLabel={`Open profile for \$\{user\.name\}`}/);
});


test('workspace tabs, breadcrumbs and empty-state actions provide 44-point touch targets', () => {
  assert.match(source, /tab: \{ minHeight: 44, minWidth: 44,/);
  assert.match(source, /WorkspaceButton label={actionLabel} onPress={onAction} style=\{styles\.marginTopMdMinHeight44\}/);
  assert.match(source, /marginTopMdMinHeight44: \{ marginTop: Spacing\.md, minHeight: 44 \}/);
  assert.match(buttonSource, /minHeight: 44/);
  assert.match(source, /style=\{styles\.minHeight44Center\} onPress=\{item\.onPress\}/);
});

test('dispatch date controls expose selected state and minimum touch targets', () => {
  const dispatch = readRoute('../app/inventorydispatch.tsx');
  assert.match(dispatch, /Dispatch period: \$\{option\.label\}/);
  assert.match(dispatch, /Dispatch date basis: \$\{option\.label\}/);
  assert.match(dispatch, /accessibilityState=\{\{ selected: dispatchDateRange === option\.id \}\}/);
  assert.match(dispatch, /accessibilityState=\{\{ selected: dispatchDateEvent === option\.id \}\}/);
  assert.match(dispatch, /minHeight: 44, justifyContent: 'center'/);
});

test('dashboard expiry navigation and retry controls expose names and 44-point targets', () => {
  const expiryWidget = readRoute('../components/dashboard/DashboardOverviewWidgets.tsx');
  assert.match(expiryWidget, /accessibilityRole="button" accessibilityLabel="Open finished goods inventory for expiry alerts"/);
  assert.match(expiryWidget, /accessibilityLabel="Retry loading finished goods expiry alerts"/);
  assert.match(expiryWidget, /minHeight: 44, justifyContent: 'center'/);
});

test('global header search and profile controls meet minimum touch target dimensions', () => {
  const header = readRoute('../app/_layout.tsx');
  assert.match(header, /headerBtn: \{\s*width: 44,\s*height: 44,\s*minWidth: 44,\s*minHeight: 44/);
  assert.match(header, /headerUser: \{\s*minHeight: 44,\s*minWidth: 44/);
});


test('workspace tab overflow exposes accessible previous and next controls', () => {
  assert.match(source, /accessibilityLabel="Scroll navigation tabs left"/);
  assert.match(source, /accessibilityLabel="Scroll navigation tabs right"/);
  assert.match(source, /onContentSizeChange=\{\(width\) => setContentWidth\(width\)\}/);
  assert.match(source, /scrollRef\.current\?\.scrollTo\(\{ x: nextOffset, animated: true \}\)/);
});


test('supplier GRN workspace accepts bounded deep-link search and status filters', () => {
  const grn = readRoute('../app/grn.tsx');
  assert.match(grn, /useLocalSearchParams<{ search\?: string; status\?: string }>/);
  assert.match(grn, /params\.search !== search/);
  assert.match(grn, /STATUS_OPTIONS\.some\(option => option\.value === params\.status\)/);
});


test('customer timeline order links open a read-only exact-order highlight without triggering fulfilment', () => {
  const customers = readScreen('app/parties/customers.tsx');
  const sales = readRoute('../app/sales-workspace.tsx');
  assert.match(customers, /tab=orders&viewOrderId=\$\{encodeURIComponent\(row\._id\)\}/);
  assert.match(sales, /viewOrderId\?: string/);
  assert.match(sales, /if \(params\.viewOrderId\) setTab\('orders'\)/);
  assert.match(sales, /String\(params\.viewOrderId \|\| ''\) === String\(order\._id\)/);
  assert.match(sales, /const orderId = String\(params\.orderId \|\| ''\)/);
});


test('customer timeline challan links open and highlight the exact read-only challan record', () => {
  const customers = readScreen('app/parties/customers.tsx');
  const sales = readRoute('../app/sales-workspace.tsx');
  assert.match(customers, /tab=challans&viewChallanId=\$\{encodeURIComponent\(challan\._id\)\}/);
  assert.match(sales, /viewChallanId\?: string/);
  assert.match(sales, /request\(`\/challans\/\$\{encodeURIComponent\(challanId\)\}`\)/);
  assert.match(sales, /String\(params\.viewChallanId \|\| ''\) === String\(ch\._id\)/);
});


test('customer timeline dispatch links search for and highlight the exact read-only dispatch', () => {
  const customers = readScreen('app/parties/customers.tsx');
  const dispatch = readRoute('../app/inventorydispatch.tsx');
  assert.match(customers, /search=\$\{encodeURIComponent\(dispatch\.dispatchNo \|\| ''\)\}&viewDispatchId=/);
  assert.match(dispatch, /useLocalSearchParams<{ search\?: string; viewDispatchId\?: string; allDates\?: string }>/);
  assert.match(dispatch, /params\.allDates === '1' \? \{\} : getDashboardDateBounds\(dispatchDateRange\)/);
  assert.match(dispatch, /if \(params\.search && params\.search !== dispSearch\) setDispSearch\(params\.search\)/);
  assert.match(dispatch, /String\(params\.viewDispatchId \|\| ''\) === String\(disp\._id\)/);
});


test('customer timeline sales-return links open and highlight the exact return record', () => {
  const customers = readScreen('app/parties/customers.tsx');
  const returns = readRoute('../app/sales-returns/index.tsx');
  assert.match(customers, /returnId=\$\{encodeURIComponent\(row\._id\)\}/);
  assert.match(returns, /useLocalSearchParams<{ returnId\?: string }>/);
  assert.match(returns, /sales-returns\?returnId=\$\{encodeURIComponent\(params\.returnId\)\}/);
  assert.match(returns, /String\(params\.returnId \|\| ''\) === String\(row\._id\)/);
});

test('customer and supplier ledger entries navigate to exact payment and credit/debit-note sources', () => {
  const customers = readScreen('app/parties/customers.tsx');
  const vendors = readScreen('app/parties/vendors.tsx');
  const payments = readRoute('../app/payments.tsx');
  const creditNotes = readRoute('../app/credit-notes.tsx');
  const paymentRoute = readRoute('../../server/routes/finance/payments.js');
  assert.match(customers, /sourceType === 'payment'.*paymentId=/);
  assert.match(customers, /sourceType === 'credit-note' \|\| row\.sourceType === 'debit-note'/);
  assert.match(vendors, /sourceType === 'payment'.*paymentId=/);
  assert.match(vendors, /sourceType === 'credit-note' \|\| entry\.sourceType === 'debit-note'/);
  assert.match(payments, /paymentId\?: string/);
  assert.match(payments, /api\.requestJson/);
  assert.match(creditNotes, /noteId\?: string/);
  assert.match(creditNotes, /api\.requestJson/);
  assert.match(paymentRoute, /router\.get\('\/:id', authorize\('payment:view'\)/);
  assert.match(paymentRoute, /payment\.mode === 'cash' && \(!req\.user \|\| !req\.user\.canAccessCash\)/);
});

test('MR My Day separates posted receipts from collection promises and links exact receipts', () => {
  const route = readRoute('../../server/routes/crm/mrFieldIntelligence.js');
  const screen = readRoute('../app/mr-my-day/index.tsx');
  assert.match(route, /MrAssignment\.find/);
  assert.match(route, /Doctor\.find\(\{_id:\{\$in:assignedDoctorIds\},isActive:true,approvalStatus:'approved'\}\)/);
  assert.match(route, /Customer\.find\(\{\$or:/);
  assert.match(route, /linkedDoctorId:\{\$in:assignedDoctorIds\}/);
  assert.match(route, /\['chemist','stockist','institution','distributor'\]/);
  assert.match(route, /Payment\.find\(paymentFilter\)/);
  assert.match(route, /hasPermission\(rolePermissions,'payment:view'\)/);
  assert.match(route, /paymentFilter\.mode='regular'/);
  assert.match(route, /totalPostedCollectionAmount:money\(postedCollections\.reduce/);
  assert.match(screen, /label="Posted collections"/);
  assert.match(screen, /Posted collection receipt/);
  assert.match(screen, /\/payments\?paymentId=/);
  assert.match(screen, /Promises and due follow-ups; these are not posted receipts/);
});


test('manufacturing workspace exposes a read-only batch lifecycle cockpit', () => {
  const screen = readRoute('../features/manufacturing/hooks/useTraceAndReports.ts');
  const tab = readRoute('../features/manufacturing/components/BatchProductionsTab.tsx');
  const modal = readRoute('../features/manufacturing/modals/BatchLifecycleCockpitModal.tsx');
  const route = readRoute('../../server/routes/manufacturing/batchProductions.js');
  const api = readRoute('../utils/api/domains/manufacturing.ts');
  assert.match(tab, /onOpenCockpit\(batch\._id\)/);
  assert.match(screen, /api\.getBatchLifecycleCockpit\(batchId\)/);
  assert.match(api, /batch-productions\/\$\{encodeURIComponent\(id\)\}\/cockpit/);
  assert.match(route, /router\.get\('\/:id\/cockpit', authorize\('manufacturing:view'\)/);
  assert.match(route, /EVIDENCE_SNAPSHOT_ONLY/);
  assert.match(route, /does not authorise release/);
  assert.match(modal, /This is a read-only evidence snapshot/);
  const bmrModal = readRoute('../features/manufacturing/modals/BMRReportModal.tsx');
  assert.match(bmrModal, /generated after independent QC disposition approval/);
  assert.match(bmrModal, /scans remain NOT_RELEASED/);
});


test('mobile workspace switcher is not nested inside the dashboard press target', () => {
  const header = readRoute('../app/_layout.tsx');
  const dashboardLabelAt = header.indexOf('accessibilityLabel="Go to dashboard"');
  const dashboardPressStart = header.lastIndexOf('<TouchableOpacity', dashboardLabelAt);
  const dashboardPressEnd = header.indexOf('</TouchableOpacity>', dashboardLabelAt);
  assert.ok(dashboardPressStart >= 0 && dashboardPressEnd > dashboardPressStart);
  assert.doesNotMatch(header.slice(dashboardPressStart, dashboardPressEnd), /<WorkspaceSwitcher/);
});

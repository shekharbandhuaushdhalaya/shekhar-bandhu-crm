const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const readScreen = routeFile => {
  const abs = path.join(__dirname, '..', routeFile);
  const sections = [fs.readFileSync(abs, 'utf8')];
  // Screens keep their routes under app/ and their components under the mirrored
  // features/ tree, so a screen's source is the route file plus both directories.
  const roots = [abs.replace(/\.tsx$/, ''), abs.replace(/\.tsx$/, '').replace(`${path.sep}app${path.sep}`, `${path.sep}features${path.sep}`)];
  for (const dir of new Set(roots)) {
    if (!fs.existsSync(dir)) continue;
    const walk = current => fs.readdirSync(current, { withFileTypes: true }).forEach(entry => {
      const entryPath = path.join(current, entry.name);
      if (entry.isDirectory()) walk(entryPath);
      else if (/\.tsx?$/.test(entry.name)) sections.push(fs.readFileSync(entryPath, 'utf8'));
    });
    walk(dir);
  }
  return sections.join('\n');
};


const commonStyles = fs.readFileSync(path.join(__dirname, '../constants/commonStyles.ts'), 'utf8');
const source = fs.readFileSync(path.join(__dirname, '../components/WorkspacePrimitives.tsx'), 'utf8');
const appModalSource = fs.readFileSync(path.join(__dirname, '../components/AppModal.tsx'), 'utf8');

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
const buttonSource = fs.readFileSync(path.join(__dirname, '../components/WorkspaceButton.tsx'), 'utf8');

test('workspace tabs expose tab semantics, readable labels and selected state', () => {
  assert.match(source, /accessibilityRole="tablist"/);
  assert.match(source, /accessibilityRole="tab" accessibilityLabel={tab\.label} accessibilityState={{ selected: active }}/);
});

test('workspace breadcrumbs and empty-state actions expose accessible names and roles', () => {
  assert.match(source, /accessibilityRole={item\.onPress \? 'link' : 'text'} accessibilityLabel={item\.label}/);
  assert.match(source, /WorkspaceButton label={actionLabel} onPress={onAction}/);
  // An icon-only button has no visible label, so the primitive names itself from
  // the explicit `accessibilityLabel` and falls back to the visible one.
  assert.match(buttonSource, /accessibilityRole="button" accessibilityLabel=\{accessibilityLabel \?\? label\}/);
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
    assertDialogContract(fs.readFileSync(path.join(__dirname, relativePath), 'utf8'), relativePath);
  }
});

test('manufacturing and GST workspace load errors are announced to assistive technology', () => {
  const qc = fs.readFileSync(path.join(__dirname, '../features/manufacturing/modals/FinishedProductQcModal.tsx'), 'utf8');
  const gst = fs.readFileSync(path.join(__dirname, '../screens/integrated/RouteScreen_gst-returns.tsx'), 'utf8');
  assert.match(qc, /<Text accessibilityRole="alert" style=\{styles\.error\}>\{loadError\}<\/Text>/);
  assert.match(gst, /<InlineAlert message=\{returnError\}/);
  assert.match(
    fs.readFileSync(path.join(__dirname, '../components/InlineAlert.tsx'), 'utf8'),
    /accessibilityRole="alert"/,
    'InlineAlert must announce itself as an alert'
  );
});

test('remaining route-level dialogs handle native back dismissal', () => {
  const cases = [
    // campaigns moved its create/edit sheet onto AppModal, which owns onRequestClose and the busy guard
    ['../screens/integrated/RouteScreen_campaigns.tsx', /<AppModal[\s\S]{0,400}?onClose=\{handleCloseModal\}/],
    // the stage sheet is an AppModal too, so back dismissal is inherited
    ['../features/manufacturing/modals/StageActionModal.tsx', /<AppModal[\s\S]{0,400}?onClose=\{onClose\}/],
    // profile's MFA sheets share AppModal, which owns back dismissal
    ['../screens/integrated/RouteScreen_profile.tsx', /<AppModal[\s\S]{0,300}?onClose=\{\(\) => setMfaSetupModalVisible\(false\)\}/],
    ['../screens/integrated/RouteScreen_profile.tsx', /<AppModal[\s\S]{0,300}?onClose=\{\(\) => setMfaDisableModalVisible\(false\)\}/],
    ['../app/_layout.tsx', /<Modal transparent visible=\{globalLoading\} animationType="none" onRequestClose=\{\(\) => undefined\}/],
  ];

  for (const [relativePath, pattern] of cases) {
    const route = fs.readFileSync(path.join(__dirname, relativePath), 'utf8');
    assert.match(route, pattern, relativePath);
  }

  assertDialogContract(fs.readFileSync(path.join(__dirname, '../features/manufacturing/modals/RawMaterialModal.tsx'), 'utf8'), '../features/manufacturing/modals/RawMaterialModal.tsx');
});

test('sales, pipeline and quotation load errors are announced', () => {
  for (const relativePath of ['../screens/integrated/RouteScreen_orders.tsx', '../screens/integrated/RouteScreen_payments.tsx', '../app/quotations/index.tsx', '../app/pipeline/index.tsx']) {
    const route = fs.readFileSync(path.join(__dirname, relativePath), 'utf8');
    // The identifier is whatever the screen calls its query error; the contract is that the
    // load failure reaches InlineAlert, which carries accessibilityRole="alert" and a retry.
    assert.match(route, /<InlineAlert message=\{(?:loadError|error|list\.error)\}/, relativePath);
  }

  const inlineAlert = fs.readFileSync(path.join(__dirname, '../components/InlineAlert.tsx'), 'utf8');
  assert.match(inlineAlert, /accessibilityRole="alert"/);
  assert.match(inlineAlert, /accessibilityRole="button"/, 'the retry affordance must be exposed as a button');
});

test('every raw native Modal in app screens defines an Android back-dismiss handler', () => {
  const appRoot = path.join(__dirname, '../app');
  const featureRoot = path.join(__dirname, '../features');
  const integratedScreenRoot = path.join(__dirname, '../screens/integrated');
  const visit = (directory) => fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return visit(fullPath);
    return entry.isFile() && /\.tsx?$/.test(entry.name) ? [fullPath] : [];
  });

  for (const filePath of [...visit(appRoot), ...visit(featureRoot), ...visit(integratedScreenRoot)]) {
    const screen = fs.readFileSync(filePath, 'utf8');
    const modalTags = [...screen.matchAll(/<Modal\b[^>]*>/gs)];
    for (const match of modalTags) {
      assert.match(match[0], /onRequestClose\s*=/, path.relative(appRoot, filePath));
    }
  }
});

test('shared pressable controls expose a visible keyboard focus indicator and preserve focus callbacks', () => {
  const pressable = fs.readFileSync(path.join(__dirname, '../components/PressableOpacity.tsx'), 'utf8');
  assert.match(pressable, /onFocus, onBlur/);
  assert.match(pressable, /onFocus=\{event => \{ setFocused\(true\); onFocus\?\.\(event\); \}\}/);
  assert.match(pressable, /onBlur=\{event => \{ setFocused\(false\); onBlur\?\.\(event\); \}\}/);
  // The ring itself lives in utils/focusRing.ts so every control draws the same one.
  assert.match(pressable, /from '\.\.\/utils\/focusRing'/);
  assert.match(pressable, /focusRing\(colors\.primary\)/);

  const ring = fs.readFileSync(path.join(__dirname, '../utils/focusRing.ts'), 'utf8');
  // Web uses an outline so the ring cannot shift layout; native thickens the border.
  assert.match(ring, /outlineWidth: 2, outlineColor: color/);
  assert.match(ring, /\{ borderWidth: 2, borderColor: color \}/);
});

test('global header dashboard and profile actions expose accessible names', () => {
  const header = fs.readFileSync(path.join(__dirname, '../features/shell/TopHeader.tsx'), 'utf8');
  assert.match(header, /accessibilityRole="button"\s+accessibilityLabel="Go to dashboard"/);
  assert.match(header, /accessibilityRole="button" accessibilityLabel={`Open profile for \$\{user\.name\}`}/);
});


test('workspace tabs, breadcrumbs and empty-state actions provide 44-point touch targets', () => {
  assert.match(source, /tab: \{ minHeight: 44, minWidth: 44,/);
  assert.match(source, /WorkspaceButton label={actionLabel} onPress={onAction} style=\{styles\.emptyStateAction\}/);
  assert.match(source, /emptyStateAction: \{ marginTop: Spacing\.lg, minHeight: 44 \}/);
  assert.match(buttonSource, /minHeight: 44/);
  assert.match(source, /style=\{styles\.minHeight44Center\} onPress=\{item\.onPress\}/);
  assert.match(commonStyles, /minHeight44Center: \{ minHeight: 44, justifyContent: 'center' \}/);
});

test('dispatch date controls expose selected state and minimum touch targets', () => {
  const dispatch = fs.readFileSync(path.join(__dirname, '../screens/integrated/RouteScreen_inventorydispatch.tsx'), 'utf8');
  assert.match(dispatch, /Dispatch period: \$\{option\.label\}/);
  assert.match(dispatch, /Dispatch date basis: \$\{option\.label\}/);
  assert.match(dispatch, /accessibilityState=\{\{ selected: dispatchDateRange === option\.id \}\}/);
  assert.match(dispatch, /accessibilityState=\{\{ selected: dispatchDateEvent === option\.id \}\}/);
  assert.match(dispatch, /minHeight: 44, justifyContent: 'center'/);
});

test('dashboard expiry navigation and retry controls expose names and 44-point targets', () => {
  const expiryWidget = fs.readFileSync(path.join(__dirname, '../components/dashboard/DashboardOverviewWidgets.tsx'), 'utf8');
  assert.match(expiryWidget, /accessibilityRole="button" accessibilityLabel="Open finished goods inventory for expiry alerts"/);
  // The retry control is a WorkspaceButton: the primitive supplies the accessible
  // name and the 44-point target, so the widget only has to pass the label.
  assert.match(expiryWidget, /<WorkspaceButton label="Retry" onPress=\{onRetry\}/);
  assert.match(buttonSource, /accessibilityLabel=\{accessibilityLabel \?\? label\}/);
  assert.match(buttonSource, /md: \{ minHeight: 44/);
});

test('the icon-only button keeps a 32-point target and names itself', () => {
  assert.match(buttonSource, /icon: \{ minHeight: 32, paddingHorizontal: 0, icon: 15, width: 32 \}/);
});

test('global header search and profile controls meet minimum touch target dimensions', () => {
  const header = fs.readFileSync(path.join(__dirname, '../features/shell/shellStyles.ts'), 'utf8');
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
  const grn = fs.readFileSync(path.join(__dirname, '../screens/integrated/RouteScreen_grn.tsx'), 'utf8');
  assert.match(grn, /useLocalSearchParams<{ search\?: string; status\?: string }>/);
  assert.match(grn, /params\.search !== search/);
  assert.match(grn, /STATUS_OPTIONS\.some\(option => option\.value === params\.status\)/);
});


test('customer timeline order links open a read-only exact-order highlight without triggering fulfilment', () => {
  const customers = readScreen('app/parties/customers.tsx');
  const sales = fs.readFileSync(path.join(__dirname, '../screens/integrated/RouteScreen_sales-workspace.tsx'), 'utf8');
  assert.match(customers, /tab=orders&viewOrderId=\$\{encodeURIComponent\(row\._id\)\}/);
  assert.match(sales, /viewOrderId\?: string/);
  assert.match(sales, /if \(params\.viewOrderId\) setTab\('orders'\)/);
  assert.match(sales, /String\(params\.viewOrderId \|\| ''\) === String\(order\._id\)/);
  assert.match(sales, /const orderId = String\(params\.orderId \|\| ''\)/);
});


test('customer timeline challan links open and highlight the exact read-only challan record', () => {
  const customers = readScreen('app/parties/customers.tsx');
  const sales = fs.readFileSync(path.join(__dirname, '../screens/integrated/RouteScreen_sales-workspace.tsx'), 'utf8');
  assert.match(customers, /tab=challans&viewChallanId=\$\{encodeURIComponent\(challan\._id\)\}/);
  assert.match(sales, /viewChallanId\?: string/);
  assert.match(sales, /api\.getChallan\(challanId\)/, 'the deep link goes through the typed client');
  assert.match(sales, /String\(params\.viewChallanId \|\| ''\) === String\(ch\._id\)/);
});


test('customer timeline dispatch links search for and highlight the exact read-only dispatch', () => {
  const customers = readScreen('app/parties/customers.tsx');
  const dispatch = fs.readFileSync(path.join(__dirname, '../screens/integrated/RouteScreen_inventorydispatch.tsx'), 'utf8');
  assert.match(customers, /search=\$\{encodeURIComponent\(dispatch\.dispatchNo \|\| ''\)\}&viewDispatchId=/);
  assert.match(dispatch, /useLocalSearchParams<{ search\?: string; viewDispatchId\?: string; allDates\?: string }>/);
  assert.match(dispatch, /params\.allDates === '1' \? \{\} : getDashboardDateBounds\(dispatchDateRange\)/);
  assert.match(dispatch, /if \(params\.search && params\.search !== dispSearch\) setDispSearch\(params\.search\)/);
  assert.match(dispatch, /String\(params\.viewDispatchId \|\| ''\) === String\(disp\._id\)/);
});


test('customer timeline sales-return links open and highlight the exact return record', () => {
  const customers = readScreen('app/parties/customers.tsx');
  const returns = fs.readFileSync(path.join(__dirname, '../app/sales-returns/index.tsx'), 'utf8');
  assert.match(customers, /returnId=\$\{encodeURIComponent\(row\._id\)\}/);
  assert.match(returns, /useLocalSearchParams<{ returnId\?: string }>/);
  assert.match(returns, /sales-returns\?returnId=\$\{encodeURIComponent\(params\.returnId\)\}/);
  assert.match(returns, /String\(params\.returnId \|\| ''\) === String\(row\._id\)/);
});

test('customer and supplier ledger entries navigate to exact payment and credit/debit-note sources', () => {
  const customers = readScreen('app/parties/customers.tsx');
  const vendors = readScreen('app/parties/vendors.tsx');
  const payments = fs.readFileSync(path.join(__dirname, '../screens/integrated/RouteScreen_payments.tsx'), 'utf8');
  const creditNotes = fs.readFileSync(path.join(__dirname, '../screens/integrated/RouteScreen_credit-notes.tsx'), 'utf8');
  const paymentRoute = fs.readFileSync(path.join(__dirname, '../../server/routes/finance/payments.js'), 'utf8');
  assert.match(customers, /sourceType === 'payment'.*paymentId=/);
  assert.match(customers, /sourceType === 'credit-note' \|\| entry\.sourceType === 'debit-note'/);
  assert.match(customers, /credit-notes\?noteId=\$\{encodeURIComponent\(entry\.id\)\}/);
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
  const route = fs.readFileSync(path.join(__dirname, '../../server/routes/crm/mrFieldIntelligence.js'), 'utf8');
  const screen = fs.readFileSync(path.join(__dirname, '../app/mr-my-day/index.tsx'), 'utf8');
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
  const screen = fs.readFileSync(path.join(__dirname, '../features/manufacturing/hooks/useTraceAndReports.ts'), 'utf8');
  const tab = fs.readFileSync(path.join(__dirname, '../features/manufacturing/components/BatchProductionsTab.tsx'), 'utf8');
  const modal = fs.readFileSync(path.join(__dirname, '../features/manufacturing/modals/BatchLifecycleCockpitModal.tsx'), 'utf8');
  // The server router is a composition root over routes/manufacturing/batchProductions/.
  const routeDir = path.join(__dirname, '../../server/routes/manufacturing/batchProductions');
  const route = [
    fs.readFileSync(path.join(__dirname, '../../server/routes/manufacturing/batchProductions.js'), 'utf8'),
    ...fs.readdirSync(routeDir).map(file => fs.readFileSync(path.join(routeDir, file), 'utf8')),
  ].join('\n');
  const api = fs.readFileSync(path.join(__dirname, '../utils/api/domains/manufacturing.ts'), 'utf8');
  assert.match(tab, /onOpenCockpit\(batch\._id\)/);
  assert.match(screen, /api\.getBatchLifecycleCockpit\(batchId\)/);
  assert.match(api, /batch-productions\/\$\{encodeURIComponent\(id\)\}\/cockpit/);
  assert.match(route, /router\.get\('\/:id\/cockpit', authorize\('manufacturing:view'\)/);
  assert.match(route, /EVIDENCE_SNAPSHOT_ONLY/);
  assert.match(route, /does not authorise release/);
  assert.match(modal, /This is a read-only evidence snapshot/);
  const bmrModal = fs.readFileSync(path.join(__dirname, '../features/manufacturing/modals/BMRReportModal.tsx'), 'utf8');
  assert.match(bmrModal, /generated after independent QC disposition approval/);
  assert.match(bmrModal, /scans remain NOT_RELEASED/);
});


test('the page title is not nested inside the dashboard press target', () => {
  const header = fs.readFileSync(path.join(__dirname, '../features/shell/TopHeader.tsx'), 'utf8');
  const dashboardLabelAt = header.indexOf('accessibilityLabel="Go to dashboard"');
  const dashboardPressStart = header.lastIndexOf('<TouchableOpacity', dashboardLabelAt);
  const dashboardPressEnd = header.indexOf('</TouchableOpacity>', dashboardLabelAt);
  assert.ok(dashboardPressStart >= 0 && dashboardPressEnd > dashboardPressStart);
  // The logo is the dashboard shortcut; a title inside it would read the page name as
  // part of that button's accessible name.
  assert.doesNotMatch(header.slice(dashboardPressStart, dashboardPressEnd), /styles\.pageTitle/);
});

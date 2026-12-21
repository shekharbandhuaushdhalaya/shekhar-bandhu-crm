const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { RULES, measure, BASELINE, SOURCE_ROOTS, PRIMITIVE_ALLOWANCE } = require('../scripts/ui-conformance.cjs');

const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
const current = measure();

test('no screen adds a new deviation from the UI standard (docs/UI_STANDARDS.md)', () => {
  const problems = [];
  for (const [rule, files] of Object.entries(current)) {
    for (const [file, count] of Object.entries(files)) {
      const allowed = (baseline[rule] && baseline[rule][file]) || 0;
      if (count > allowed) problems.push(`${file}: ${rule} ${allowed} -> ${count}. ${RULES[rule].message}`);
    }
  }
  assert.deepEqual(problems, [], `New UI-standard deviations:\n${problems.join('\n')}`);
});

test('the baseline only ever shrinks: remove fixed entries with `node scripts/ui-conformance.cjs --update`', () => {
  const stale = [];
  for (const [rule, files] of Object.entries(baseline)) {
    for (const [file, allowed] of Object.entries(files)) {
      const now = (current[rule] && current[rule][file]) || 0;
      if (now < allowed) stale.push(`${file}: ${rule} baseline ${allowed} but now ${now}`);
    }
  }
  assert.deepEqual(stale, [], `Fixed violations still in the baseline, run: node scripts/ui-conformance.cjs --update\n${stale.join('\n')}`);
});

test('the scan covers the shared components, not just the screens', () => {
  // The components tree was outside the scan until the component pass, so "all rules at zero"
  // said nothing about the surfaces every screen inherits.
  const roots = SOURCE_ROOTS.map(dir => path.basename(dir));
  for (const dir of ['app', 'features', 'screens', 'components']) {
    assert.ok(roots.includes(dir), `ui-conformance should scan ${dir}/`);
  }
});

test('a primitive allowance names a rule that exists and a file that is real', () => {
  for (const [rule, files] of Object.entries(PRIMITIVE_ALLOWANCE)) {
    assert.ok(RULES[rule], `unknown rule in PRIMITIVE_ALLOWANCE: ${rule}`);
    for (const [file, count] of Object.entries(files)) {
      assert.ok(fs.existsSync(path.join(__dirname, '..', file)), `${rule} allows a missing file: ${file}`);
      assert.ok(count > 0, `${rule} allows zero of ${file}, so the entry is dead`);
    }
  }
});

test('table-without-empty-state flags a list that can render nothing', () => {
  const count = RULES['table-without-empty-state'].count;
  assert.equal(count('const rows = <DataTable data={items} columns={columns} />;'), 1);
  assert.equal(count('const rows = <DataTable data={items} ListEmptyComponent={<EmptyState />} />;'), 0);
  assert.equal(count('const rows = <DataTable data={items} />;\nconst empty = <EmptyState title="None" />;'), 0);
  assert.equal(count('const card = <View />;'), 0);
});

test('floating-action-button sees a fab style key, not the word fab', () => {
  const count = RULES['floating-action-button'].count;
  assert.equal(count('  fab: { position: \'absolute\' },'), 1);
  assert.equal(count('  fabLabel: { color: colors.primary },'), 1);
  assert.equal(count('// the fab is gone\n  row: {}'), 0);
});

test('hard-coded-colour sees an eight-digit hex with alpha, not just six', () => {
  const count = RULES['hard-coded-colour'].count;
  assert.equal(count("const tone = active ? colors.purple : '#8a2be215';"), 1);
  assert.equal(count("const tone = '#FFFFFF';"), 0, 'white is exempt');
});

test('hard-coded-currency counts a sign glued to an interpolation, not a unit label', () => {
  const count = RULES['hard-coded-currency'].count;
  assert.equal(count('<Text>₹{amount}</Text>'), 1);
  assert.equal(count('<Text>₹${total}</Text>'), 1);
  assert.equal(count('<Text style={styles.h}>MRP (₹)</Text>'), 0, 'a column header is copy');
});

test('the focus ring is defined once and every control applies it', () => {
  const path = require('node:path');
  const root = path.join(__dirname, '..');
  const scan = ['components', 'features', 'app', 'utils'];
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : walk(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
  const files = scan.flatMap(dir => walk(path.join(root, dir)));
  const read = file => fs.readFileSync(file, 'utf8');

  // A second copy of the ring is how inputs and buttons ended up with two
  // different indicators. `outlineWidth: 0` is a suppression, not a ring.
  const ownRing = files.filter(file =>
    !file.endsWith(path.join('utils', 'focusRing.ts')) &&
    /outlineColor|outlineWidth:\s*[1-9]/.test(read(file)));
  assert.deepEqual(ownRing.map(f => path.relative(root, f)), [], 'define the ring in utils/focusRing.ts and import it');

  for (const component of ['PressableOpacity', 'InputShell', 'AppTextInput']) {
    const source = read(path.join(root, 'components', `${component}.tsx`));
    assert.match(source, /from '\.\.\/utils\/focusRing'/, `${component} must draw the shared ring`);
  }
});

test('shadow-on-card separates a floating layer from a card', () => {
  const count = RULES['shadow-on-card'].count;
  assert.equal(count("  card: {\n    borderWidth: 1,\n    ...Shadows.floating,\n  },"), 1, 'a bordered card with a shadow');
  assert.equal(count("  menu: {\n    position: 'absolute',\n    ...Shadows.floating,\n  },"), 0, 'a dropdown');
  assert.equal(count("  sheet: {\n    zIndex: 900,\n    ...Shadows.modal,\n  },"), 0, 'a stacked sheet');
  assert.equal(count("  card: {\n    ...Shadows.card,\n  },"), 0, 'Shadows.card is the flat token');
});

test('no-outline-none allows the suppression only in focusRing', () => {
  const rule = RULES['no-outline-none'];
  assert.equal(rule.count("style: { outline: 'none' }", 'components/SomeInput.tsx'), 1, "outline: 'none' in a component");
  assert.equal(rule.count("webInput: { outlineStyle: 'none' }", 'components/InputShell.tsx'), 1, 'outlineStyle: none in a component');
  assert.equal(rule.count('outlineWidth: 0,', 'features/manufacturing/manufacturingStyles.ts'), 1, 'outlineWidth: 0 in a style file');
  assert.equal(rule.count("const s = { outlineStyle: 'none' }", 'utils/focusRing.ts'), 0, 'the suppression constant itself');
});

test('tinted-surface counts a wash and nothing else', () => {
  const rule = RULES['tinted-surface'];
  assert.equal(rule.count('backgroundColor: withAlpha(colors.danger, 0.1),'), 1);
  assert.equal(rule.count('borderColor: withAlpha(colors.danger, 0.1),'), 0, 'a border tint is not a surface');
  assert.equal(rule.count('backgroundColor: colors.bg.card,'), 0);
});

test('bespoke-stat-card counts a bordered figure card and not a flat strip', () => {
  const rule = RULES['bespoke-stat-card'];
  assert.equal(rule.count('  statCard: { flex: 1, borderWidth: 1 },'), 1, 'a bordered stat card');
  assert.equal(rule.count('  kpiCard: { backgroundColor: colors.bg.card },'), 1, 'a card fill without a border');
  assert.equal(rule.count('  metricCard: {\n    flex: 1,\n    borderWidth: 1,\n  },'), 1, 'a multi-line block');
  assert.equal(rule.count('  statCard: { flex: 1, backgroundColor: \'transparent\', borderWidth: 0 },'), 0, 'a flat strip is not a card');
  assert.equal(rule.count('  metricTile: { flex: 1 },'), 0, 'a key without card chrome');
  assert.equal(rule.count('<MetricTile label="Income" value="1" />'), 0, 'the shared tile itself');
  assert.equal(rule.count('  statusCard: { borderWidth: 1 },'), 0, 'status is not stat');
  assert.equal(rule.count('  metricDictionaryCard: { borderWidth: 1 },'), 0, 'a dictionary is not a figure');
  assert.equal(rule.count('  statCardPrimary: { borderWidth: 1 },'), 0, 'a variant of a counted family is the same family');
});

test('concatenated-style-name counts a name that lists properties, not one that names a thing', () => {
  const count = RULES['concatenated-style-name'].count;
  assert.equal(count('  logoBadge: { width: 140, height: 140 },'), 0, 'a name that says what it is');
  assert.equal(count('  paddingHorizontalLgPaddingTopMd: { paddingTop: 12 },'), 1, 'a name that lists its properties');
  assert.equal(count('  cardWidth140Height140BorderRadius70BackgroundColorCardCenterMarginBottomLg: { width: 140 },'), 1, 'a generated name, caught by the margin and size tokens');
  assert.equal(count("  rowGapSmCenter: { flexDirection: 'row' },"), 1, 'two layout tokens are enough to lose the intent');
  assert.equal(count('  sectionTitleSpaced: { marginBottom: 4 },'), 0, 'one layout token is a qualifier, not a dump');
  assert.equal(count('const heading = styles.logoBadge;'), 0, 'a usage is not a definition');
});

test('money-column-not-right reads a column, not the whole file', () => {
  const count = RULES['money-column-not-right'].count;
  assert.equal(count("{ key: 'taxable', title: 'Taxable', render: inv => <Money value={inv.taxable} /> },"), 1);
  assert.equal(count("{ key: 'taxable', title: 'Taxable', align: 'right', render: inv => <Money value={inv.taxable} /> },"), 0, 'align may precede render');
  assert.equal(count("{ key: 'taxable', title: 'Taxable', render: inv => <Money value={inv.taxable} /> },\n{ key: 'gstin', title: 'GSTIN', render: inv => <Text>{inv.gstin}</Text> },"), 1, 'the text column beside it is not an amount');
});

test('title-case-label reads labels only, and knows the exceptions', () => {
  const { count } = RULES['title-case-label'];
  assert.equal(count("const c = { title: 'Phone Number' };"), 1);
  assert.equal(count("const c = { title: 'Phone number' };"), 0);
  assert.equal(count("const c = { title: 'GST invoice No.' };"), 0, 'acronyms and abbreviations stay');
  assert.equal(count("const c = { title: '← Back to Login' };"), 1, 'the arrow is not a word, so Back keeps the capital and Login loses it');
  assert.equal(count("const c = { title: '01 - Sales return' };"), 0, 'a list number is not a word, so Sales keeps the capital');
  assert.equal(count("const c = { title: '0 - 30 Days' };"), 1, 'the number after the dash opens the text');
  assert.equal(count("const c = { title: 'e.g. Ashwagandha Churna' };"), 0, 'example data keeps its names');
  assert.equal(count("const c = { title: 'Loading Sales Intelligence…' };"), 0, 'a product name keeps its capitals');
  assert.equal(count("const c = { message: 'Fetching posted Challans.' };"), 0, 'prose is not a label');
});

test('icon-button-unlabelled counts a control, not a container', () => {
  const { count } = RULES['icon-button-unlabelled'];
  assert.equal(count("<TouchableOpacity onPress={x}><Ionicons name=\"trash\" size={16} /></TouchableOpacity>"), 1);
  assert.equal(count("<TouchableOpacity onPress={x} accessibilityLabel=\"Delete\"><Ionicons name=\"trash\" /></TouchableOpacity>"), 0);
  assert.equal(count("<TouchableOpacity onPress={x}><Ionicons name=\"eye\" /><Text>Name</Text></TouchableOpacity>"), 0, 'an icon beside a label needs no extra name');
  assert.equal(count("<Pressable onPress={(e) => e.stopPropagation()}><Ionicons name=\"eye\" /></Pressable>"), 0, 'a container that swallows a tap is not a control');
});

test('hand-screen-frame sees the local frame, whatever the element', () => {
  const { count } = RULES['hand-screen-frame'];
  assert.equal(count('<View style={styles.screen}>'), 1);
  assert.equal(count('<ScrollView style={styles.screen} contentContainerStyle={styles.content}>'), 1);
  assert.equal(count('<KeyboardAvoidingView style={styles.screen} behavior={behavior}>'), 1);
  assert.equal(count('<View style={styles.innerContainer}>'), 1);
  assert.equal(count('<Screen><ScrollView style={styles.flexFill} contentContainerStyle={styles.content}>'), 0);
  assert.equal(count('<View style={styles.screenBody}>'), 0, 'the body inside the frame is not a frame');
});

test('inert-button sees a button-shaped View, not a real control', () => {
  const { count } = RULES['inert-button'];
  assert.equal(count('<View style={[styles.primaryActionBtn, { flex: 1 }]}>'), 1);
  assert.equal(count('<TouchableOpacity style={[styles.primaryActionBtn, { flex: 1 }]}>'), 0);
  assert.equal(count('<StatusNote icon="checkmark-done" text="Challan created" />'), 0);
});

test('search-input-unnamed reads the element, not the file', () => {
  const { count } = RULES['search-input-unnamed'];
  assert.equal(count('<TextInput placeholder="Search by batch number..." />'), 1);
  assert.equal(count('<TextInput placeholder="Search by batch number..." accessibilityLabel="Search" />'), 0);
  assert.equal(count('<TextInput placeholder="Enter name" />'), 0, 'a form field is named by its FormField label');
  assert.equal(count('<TextInput\n  placeholder="Search materials..."\n  value={x}\n/>'), 1, 'a multi-line tag is one element');
  assert.equal(count('<AppTextInput placeholder="Search product..." accessibilityLabelledBy="x" />'), 0);
});

test('the list toolbar names its search box and leaves the placeholder as the hint', () => {
  const toolbar = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'components/ListToolbar.tsx'), 'utf8');
  assert.match(toolbar, /searchLabel\?: string;/);
  assert.match(toolbar, /searchLabel = 'Search',/);
  assert.match(toolbar, /accessibilityLabel=\{searchLabel\}/);
  assert.match(toolbar, /accessibilityHint=\{searchPlaceholder\}/);
});

test('danger-tone asks for the variant, not a colour', () => {
  const { count } = RULES['danger-tone'];
  assert.equal(count('<WorkspaceButton label="Delete" variant="primary" color={colors.danger} />'), 1);
  assert.equal(count('<WorkspaceButton label="Delete" variant="danger" color={colors.danger} />'), 1, 'the colour repeats the variant');
  assert.equal(count('<WorkspaceButton label="Delete" variant="danger" />'), 0);
  assert.equal(count('<WorkspaceButton label="Delete" variant="tint" color={colors.danger} />'), 0, 'a soft destructive control has no variant');
  assert.equal(count('<Text style={{ color: colors.danger }}>Overdue</Text>'), 0, 'text is not a control');
});

test('hand-search-panel asks for SearchableSelect', () => {
  const { count } = RULES['hand-search-panel'];
  const handBuilt = `
    <TextInput placeholder="Search material..." value={q} onChangeText={setQ} />
    {open && <View style={styles.rowDropdown}><Text>SKU</Text></View>}
  `;
  assert.equal(count(handBuilt), 1);
  assert.equal(count(`<SearchableSelect options={[]} placeholder="Search material" open={false} onToggleOpen={() => {}} />`), 0);
  assert.equal(count(`<TextInput placeholder="Search material" />`), 0, 'no panel, no picker');
  assert.equal(count(`<View style={styles.rowDropdown} />`), 0, 'a panel with no input is a menu, not a picker');
});

test('hand-chip asks for FilterChip', () => {
  const { count } = RULES['hand-chip'];
  const handBuilt = `
    chip: { borderWidth: 1 },
    chipActive: { borderColor: colors.primary },
    chipTextActive: { color: colors.primary },
  `;
  assert.equal(count(handBuilt), 2, 'the two selected-state declarations count, the base chip does not');
  assert.equal(count(`<FilterChipGroup options={STATUSES} selectedIds={[status]} onSelect={setStatus} />`), 0);
  assert.equal(count(`choiceSelected: { borderColor: colors.success }, segmentedBtnActive: {}`), 2, 'other families count too');
  assert.equal(count(`chipRow: { flexDirection: 'row' }, tableCell: { flex: 1 }`), 0, 'a layout row is not a chip');
});

test('labelled-action-button asks for WorkspaceButton', () => {
  const { count } = RULES['labelled-action-button'];
  assert.equal(count('<TouchableOpacity onPress={save} style={styles.saveBtn}><Text style={styles.saveText}>Save</Text></TouchableOpacity>'), 1);
  assert.equal(count('<TouchableOpacity onPress={save}\n  style={styles.saveBtn}>\n  <Text>Save</Text>\n</TouchableOpacity>'), 1, 'multi-line still counts');
  assert.equal(count('<WorkspaceButton label="Save" onPress={save} />'), 0);
  assert.equal(count('<TouchableOpacity onPress={pick}><Text>{row.name}</Text></TouchableOpacity>'), 0, 'a data row is not a label');
  assert.equal(count('<TouchableOpacity onPress={pick}><Ionicons name="chevron" /><Text>Next</Text></TouchableOpacity>'), 0, 'an icon plus a word is a row, not a button');
});

test('money-in-jsx asks for Money', () => {
  const { count } = RULES['money-in-jsx'];
  assert.equal(count('<Text style={styles.total}>{formatMoney(invoice.amount)}</Text>'), 1);
  assert.equal(count('<Text>{formatMoneyAuto((row.value || 0))}</Text>'), 1, 'a parenthesised argument still counts');
  assert.equal(count('<Money value={invoice.amount} />'), 0);
  assert.equal(count('<InfoRow label="Total" value={formatMoney(invoice.amount)} />'), 0, 'a string prop keeps the row style');
  assert.equal(count('const text = `Paid ${formatMoney(amount)} so far`;'), 0, 'a template literal is not a child');
});

test('hand-filter-menu asks for FilterDropdown', () => {
  const { count } = RULES['hand-filter-menu'];
  const handBuilt = `
    <View style={styles.dropdownAnchor}>
      <Pressable style={styles.dropdownTrigger}><Text>All</Text></Pressable>
      {open && <View style={styles.dropdownPanel}><Text style={styles.dropdownItem}>Draft</Text></View>}
    </View>
  `;
  assert.equal(count(handBuilt), 4);
  assert.equal(count(`<FilterDropdown label="All" open={false} onToggle={() => {}} options={[]} selectedId="" onSelect={() => {}} accessibilityLabel="Status" />`), 0);
  assert.equal(count(`<View style={styles.dropdownSomethingElse} />`), 0, 'only the four panel names count');
});

test('commonStyles keeps one name per style body', () => {
  const root = path.join(__dirname, '..');
  const source = fs.readFileSync(path.join(root, 'constants', 'commonStyles.ts'), 'utf8');
  const bodies = new Map();
  for (const line of source.split('\n')) {
    const m = line.match(/^\s*([A-Za-z0-9_]+):\s*(\{.*\}),?$/);
    if (!m) continue;
    const body = m[2].replace(/\s+/g, ' ');
    bodies.set(body, [...(bodies.get(body) || []), m[1]]);
  }
  const aliases = [...bodies.values()].filter(names => names.length > 1);
  assert.deepEqual(aliases, [], 'a second name for an existing body is how two screens drift apart');
});

test('a style sheet does not re-declare a common style verbatim', () => {
  const root = path.join(__dirname, '..');
  const source = fs.readFileSync(path.join(root, 'constants', 'commonStyles.ts'), 'utf8');
  const common = new Map();
  for (const line of source.split('\n')) {
    const m = line.match(/^\s*([A-Za-z0-9_]+):\s*(\{.*\}),?$/);
    if (m) common.set(m[1], m[2].replace(/\s+/g, ' '));
  }
  const offenders = [];
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : walk(p);
    return e.name.endsWith('Styles.ts') ? [p] : [];
  });
  for (const file of walk(root)) {
    if (file.endsWith(path.join('constants', 'commonStyles.ts'))) continue;
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      const m = line.match(/^\s{2}([A-Za-z0-9_]+):\s*(\{.*\}),?$/);
      if (m && common.get(m[1]) === m[2].replace(/\s+/g, ' ')) {
        offenders.push(`${path.relative(root, file)}: ${m[1]}`);
      }
    }
  }
  assert.deepEqual(offenders, [], 'useStyles already merges commonStyles; a local copy only shadows it');
});

test('the motion rule counts a file that animates without reading the OS setting', () => {
  const rule = RULES['motion-without-reduced-motion'];
  assert.ok(rule, 'the rule exists');
  assert.equal(rule.count("progress.value = withTiming(1, { duration: 160 });"), 1);
  assert.equal(rule.count("Animated.timing(opacity, { toValue: 1 }).start();"), 1);
  assert.equal(rule.count("const reduced = useReducedMotion(); progress.value = withTiming(1);"), 0);
  assert.equal(rule.count("const reduced = useReducedMotionPreference(); Animated.timing(opacity);"), 0);
  assert.equal(rule.count('const styles = StyleSheet.create({});'), 0);
});

test('the dialog and the tab bar honour reduced motion', () => {
  const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  for (const file of ['components/AppModal.tsx', 'components/WorkspacePrimitives.tsx', 'app/_layout.tsx']) {
    assert.equal(RULES['motion-without-reduced-motion'].count(read(file)), 0, `${file} animates without reading reduced motion`);
  }
});

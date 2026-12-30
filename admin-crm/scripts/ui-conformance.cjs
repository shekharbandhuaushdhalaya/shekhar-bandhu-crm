/* eslint-disable */
// Static UI-conformance check. Counts per-file deviations from docs/UI_STANDARDS.md.
// `node scripts/ui-conformance.cjs --update` rewrites tests/ui-conformance-baseline.json (only after fixing violations).
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const BASELINE = path.join(ROOT, 'tests', 'ui-conformance-baseline.json');

// Vendor chrome that must stay authentic: white/black text, and the platform surfaces
// reproduced inside the campaign preview (Facebook, Instagram, Google, email, SMS).
const EXEMPT_COLOURS = [
  '#FFF', '#FFFFFF', '#000', '#000000',
  '#1877F2', '#E1306C', '#0A66C2', '#25D366', '#EA4335',
  '#65676B', '#050505', '#CED0D4', '#E4E6EB', '#F0F2F5', '#DBDBDB',
  '#FAFAFA', '#262626', '#DADCE0', '#F1F3F4', '#202124', '#1A0DAB', '#4D5156',
  '#E0E0E0', '#F5F5F5', '#444444', '#333333', '#F4F4F7', '#D1D1D6', '#E5E5EA',
  '#8E8E93', '#8F9296', '#0077B5',
];

// Shell surfaces that are not dialogs: the app shell's loading curtain and navigation drawer, plus the
// full-bleed image lightbox in queries. They own their Modal permanently. The allowance is fixed, so a
// new raw Modal in these files still trips the rule.
const RAW_MODAL_SHELL_ALLOWANCE = { 'app/_layout.tsx': 2, 'app/queries/index.tsx': 1 };

// A primitive owns the raw control its rule forbids: the only place a <Modal>, a <TextInput> or a
// <select> may appear is the component that wraps it, and the shared pill/shell is where the
// pattern is defined rather than copied. The allowance is per file and per rule, so a second raw
// control in the same file, or the same pattern anywhere else, still trips.
const PRIMITIVE_ALLOWANCE = {
  'raw-modal': {
    'components/AppModal.tsx': 1,
    'components/CustomDatePicker.tsx': 1,
    'components/GlobalSearchModal.tsx': 1,
    'components/HelpTooltip.tsx': 1,
    'components/ResponsiveSelect.tsx': 1,
    'components/Toast.tsx': 1,
    'components/WorkspaceSwitcher.tsx': 1,
  },
  'raw-textinput': {
    'components/AppTextInput.tsx': 2,
    'components/InputShell.tsx': 1,
    'components/ResponsiveSelect.tsx': 1,
  },
  'inline-web-select': { 'components/ResponsiveSelect.tsx': 1 },
  'hand-tabs': { 'components/WorkspacePrimitives.tsx': 1 },
  'hand-screen-frame': { 'components/Screen.tsx': 1 },
  // StatusPill is the pill the rule points at.
  'own-status-badge': { 'components/WorkspacePrimitives.tsx': 1 },
  // An overlay panel is positioned by its own parent, so the shadow sits in a block that has no
  // `position` of its own even though the layer floats.
  'shadow-on-card': {
    'components/AppModal.tsx': 1,
    'components/GlobalSearchModal.tsx': 1,
    'components/HelpTooltip.tsx': 1,
    'components/ResponsiveSelect.tsx': 1,
    'components/SearchableSelect.tsx': 1,
    'components/Toast.tsx': 1,
  },
  // The selected chip is the pill; its tint is the control's own state, not a wash behind content.
  'tinted-surface': { 'components/FilterChip.tsx': 1 },
  // The public verification pages answer an unauthenticated token lookup: utils/api would attach a
  // session and serve a cached copy to the next visitor, neither of which belongs here.
  'direct-fetch': {
    'components/PublicBatchVerificationScreen.tsx': 1,
    'components/PublicPackVerificationScreen.tsx': 1,
  },
  // A row that draws its own hairline is either a table body row — which DetailRow now supplies —
  // or one of these, where the rule cannot tell the difference. Each one and what would retire it
  // is named in docs/UI_STANDARDS.md under "Known exceptions".
  'hand-row-divider': {
    'features/campaigns/campaignStyles.ts': 1, // detailRow: a label/value definition line
    'features/invoices/purchase/purchaseStyles.ts': 2, // rowGstDropdownItem: picker option; itemRow: editable grid
    'features/manufacturing/styles/sharedStyles.ts': 1, // rmRowDivider: zebra grid of rounded blocks
    'features/parties/customers/customerStyles.ts': 1, // cdTimelineBody: a timeline entry under its own rail
    'screens/integrated/rbac/rbacStyles.ts': 1, // userRow: a directory card that wraps
  },
};

// The RBAC card headers collapse to an icon-only 32-point control on phones, so
// they cannot use WorkspaceButton's always-labelled shape.

// Shell screens own the frame rather than a domain, so they stay at the app root.
const SHELL_SCREENS = new Set(['_layout.tsx', 'index.tsx', 'login.tsx', 'more.tsx']);

// Sentence case: capitalise the first word, lower the rest, except acronyms (GST, CoA),
// brand and product names (Shekhar Bandhu, Sales Intelligence), and the domain nouns this
// workspace treats as names (Ayurvedic, Pharmacopoeia). Labels only: prose keeps its own
// grammar, and a sentence may legitimately capitalise after a full stop.
const CASE_ALLOW = new Set([
  'No', 'No.', 'Qty', 'ID', 'GST', 'GSTIN', 'GSTR', 'GSTR-1', 'GSTR-3B', 'HSN', 'UOM', 'QC', 'CoA', 'COA',
  'BMR', 'GRN', 'GRNs', 'MR', 'ROI', 'HCP', 'HCPs', 'AWB', 'LR', 'UTR', 'PIN', 'PAN', 'SKU', 'PDF', 'CSV',
  'JSON', 'API', 'AFI', 'IP', 'IGST', 'CGST', 'SGST', 'AYUSH', 'GMP', 'CAPA', 'COD', 'MLT', 'MRP', 'SOP',
  'BOM', 'IN', 'OUT', 'B2B', 'B2C', 'OTP', 'URL', 'AI', 'X', 'Y', 'Shekhar', 'Bandhu', 'Aushadhalaya',
  'Razorpay', 'Gemini', 'WhatsApp', 'Instagram', 'Facebook', 'Google', 'Jaunpur', 'Ghazipur', 'Varanasi',
  'Sharma', 'India', 'Indian', 'Ayurvedic', 'Ayurveda', 'Pharmacopoeia', 'Pharmacopoeial', 'InventoryEntry',
  'StockLedger', 'Field', 'Intelligence', 'Workspace', 'Analytics', 'E-Way',
]);
const CASE_LABEL = /(?:\b(?:title|label|placeholder|headerTitle|primaryAction|emptyStateTitle|emptyStateActionLabel|actionLabel|confirmLabel|cancelLabel|subtitle|sectionTitle|panelTitle))\s*[:=]\s*(['"])([^'"\n]{3,80})\1/g;

// A token that carries no word of its own: an arrow, a bullet, a number, a roman numeral.
// The label's first word comes after them, so they never take the capital.
function isPrefix(token) {
  return !/[A-Za-z]/.test(token) || /^[IVXLC]+\.?$/.test(token) || /^\d+[.)]?$/.test(token);
}

// A word after "No." or "Dr." continues the same sentence; a word after a real full stop starts a new one.
function endsSentence(token) {
  if (!/[.?!]$/.test(token)) return false;
  return !/^(?:No|Nos|e\.g|i\.e|vs|Dr|Mr|Mrs|Ms|Pvt|Ltd|etc)\.$/.test(token);
}

// The label's first word: past arrows and bullets, and past a list marker ("01 -", "3.") but not
// past the number that opens the text itself ("0 - 30 Days" starts at "30").
function firstWordIndex(words) {
  for (let i = 0; i < words.length; i += 1) {
    if (!isPrefix(words[i])) return i;
    if (/\d/.test(words[i])) {
      let j = i + 1;
      while (j < words.length && isPrefix(words[j]) && !/\d/.test(words[j])) j += 1;
      if (j < words.length && /\d/.test(words[j])) return j;
    }
  }
  return -1;
}

// Product names keep their capitals wherever they appear: "Loading Sales Intelligence…" is a
// product loading, not a sentence about intelligence.
const CASE_NAMES = [/Sales Intelligence/, /Sales Workspace/];

function caseWords(text) {
  if (/e\.g\./.test(text) || CASE_NAMES.some(re => re.test(text))) return [];
  const words = text.split(' ');
  const first = firstWordIndex(words);
  const bad = [];
  for (let i = first + 1; i < words.length; i += 1) {
    const word = words[i];
    if (isPrefix(word)) continue;
    if (endsSentence(words[i - 1])) continue;
    const core = word.replace(/^[("'“‘[]+|[)"'”’\],.:;?!]+$/g, '');
    if (!core || !/^[A-Z]/.test(core)) continue;
    if (/^[A-Z0-9][A-Z0-9.\-]*$/.test(core)) continue;
    if (CASE_ALLOW.has(core)) continue;
    bad.push(core);
  }
  return bad;
}

function sentenceCase(text) {
  if (/e\.g\./.test(text) || CASE_NAMES.some(re => re.test(text))) return text;
  const words = text.split(' ');
  const first = firstWordIndex(words);
  return words.map((word, i) => {
    if (i <= first || isPrefix(word)) return word;
    if (endsSentence(words[i - 1])) return word;
    const core = word.replace(/^[("'“‘[]+|[)"'”’\],.:;?!]+$/g, '');
    if (!core || !/^[A-Z]/.test(core)) return word;
    if (/^[A-Z0-9][A-Z0-9.\-]*$/.test(core)) return word;
    if (CASE_ALLOW.has(core)) return word;
    const at = word.indexOf(core);
    return word.slice(0, at) + core.toLowerCase() + word.slice(at + core.length);
  }).join(' ');
}

function titleCaseLabels(text) {
  const out = [];
  for (const m of text.matchAll(CASE_LABEL)) {
    if (caseWords(m[2]).length) out.push(m[2]);
  }
  return out;
}

// A control that shows only an icon has no text for a screen reader to announce, so it needs
// an explicit name. Containers that merely swallow a tap (a backdrop, a popover body) are not
// controls and are skipped.
function iconButtonsWithoutLabel(text) {
  const found = [];
  for (const m of text.matchAll(/<(Pressable|TouchableOpacity|PressableOpacity)\b/g)) {
    let i = m.index + m[0].length;
    let depth = 0;
    for (; i < text.length; i += 1) {
      const c = text[i];
      if (c === '{') depth += 1;
      else if (c === '}') depth -= 1;
      else if (c === '>' && depth === 0) break;
    }
    const tag = text.slice(m.index, i + 1);
    if (/accessibilityLabel/.test(tag)) continue;
    if (/stopPropagation|styles\.backdrop/.test(tag)) continue;
    const body = text.slice(i + 1, i + 800);
    if (!/Ionicons/.test(body) || /<Text/.test(body)) continue;
    found.push(tag);
  }
  return found;
}

const RULES = {
  'raw-modal': {
    message: 'Use AppModal (or ConfirmDialog) instead of a raw <Modal>.',
    count: (t, rel) => Math.max(0, (t.match(/<Modal\b/g) || []).length - (RAW_MODAL_SHELL_ALLOWANCE[rel] || 0)),
  },
  'raw-text': {
    message: 'Import `AppText as Text`; a React Native Text skips the weight clamp and the Devanagari fallback that AppText resolves.',
    extensions: ['.tsx'],
    count: t => (/AppText as Text/.test(t) ? 0 : (t.match(/<Text\b(?!Input)/g) || []).length),
  },
  'raw-textinput': {
    message: 'Use AppTextInput (wrapped in FormField) instead of the React Native TextInput.',
    count: t => (/import \{[^}]*\bTextInput\b[^}]*\} from 'react-native'/.test(t) ? (t.match(/<TextInput\b/g) || []).length : 0),
  },
  'hand-label': {
    message: 'Wrap labelled inputs in FormField instead of a hand-built label Text.',
    count: t => (t.match(/<Text style=\{styles\.(?:inputLabel|label|fieldLabel)\}>[^<\n]+<\/Text>\s*\n\s*<(?:App)?TextInput\b/g) || []).length,
  },
  'bare-alert': { message: 'Use useToast for messages and useConfirm for decisions instead of window alert().', count: t => (t.match(/(?<![.\w])alert\(/g) || []).length },
  'table-without-empty-state': {
    message: 'A list renders its empty state: pass ListEmptyComponent to DataTable/InfiniteScrollList, or an EmptyState for the same rows.',
    count: t => (/<DataTable\b|<InfiniteScrollList\b/.test(t) && !/ListEmptyComponent|<EmptyState\b/.test(t) ? 1 : 0),
  },
  // A button-shaped View reads as a control that ignored the tap. Where the action is
  // unavailable, the line is a StatusNote.
  'inert-button': {
    message: 'A View styled as a button is inert: render the unavailable action as <StatusNote> or make it a real control.',
    count: t => (t.match(/<View style=\{\[styles\.[A-Za-z]*Btn/g) || []).length,
  },
  'floating-action-button': {
    message: 'Keep the primary action in the screen toolbar; a floating button duplicates it.',
    count: t => (t.match(/^\s*fab[A-Za-z]*:\s*\{/gm) || []).length,
  },
  'inline-locale-format': {
    message: 'Use utils/format helpers (formatMoney/formatNumber/formatDate) instead of ad-hoc toLocale* calls.',
    count: t => (t.match(/\.toLocale(?:Date|Time)?String\(/g) || []).length,
  },
  'alert-alert': { message: 'Use useConfirm for confirmations and useToast for messages instead of Alert.alert.', count: t => (t.match(/\bAlert\.alert\(/g) || []).length },
  'screen-too-long': {
    message: 'Split the screen into sections/components: 600 lines is the ceiling, 1000 is urgent. Two points means over 1000.',
    count: t => {
      const lines = t.split('\n').length;
      if (lines > 1000) return 2;
      return lines > 600 ? 1 : 0;
    },
  },
  'unlabelled-icon-control': {
    message: 'Give icon-only controls an accessibilityLabel (AppModal already labels its close control).',
    count: t => (t.match(/<(?:TouchableOpacity|Pressable)\b(?![^>]*accessibilityLabel)[^>]*>\s*<Ionicons\b[^>]*\/>\s*<\/(?:TouchableOpacity|Pressable)>/g) || []).length,
  },
  'stray-console-log': {
    message: 'Report failures through useToast; console.log never reaches the user and litters production logs.',
    count: t => (t.match(/(?<![.\w])console\.(?:log|debug)\(/g) || []).length,
  },
  'hand-tabs': { message: 'Use WorkspaceTabs instead of hand-built tab rows.', count: t => (t.match(/styles\.(?:tabRow|tabButton|tabBar|tabItem)\b/g) || []).length },
  'own-status-badge': { message: 'Use StatusPill instead of a hand-built status badge.', count: t => (t.match(/styles\.\w*(?:statusBadge|statusChip|statusPill)\w*/g) || []).length },
  'hand-built-add-button': {
    message: 'Use WorkspaceButton (primary for page actions, secondary for add-a-row) instead of a hand-built add button.',
    count: t => (t.match(/<TouchableOpacity\b[^\n]*>\s*\n?\s*<Ionicons name="add[a-z-]*"/g) || []).length,
  },
  'root-level-domain-screen': {
    message: 'Move the screen into its domain folder (app/<domain>/index.tsx, or app/<domain>/<screen>.tsx for a second screen) so the domain owns its sections, hooks and modals in one place.',
    count: (t, rel) => {
      const match = /^app\/([^/]+)\.tsx$/.exec(rel);
      if (!match || SHELL_SCREENS.has(match[1] + '.tsx')) return 0;
      // A lazy route wrapper is a loading boundary, not a screen: its implementation lives in screens/.
      return /lazy\(\(\)\s*=>\s*import\('\.\.\/screens\//.test(t) ? 0 : 1;
    },
  },
  'unescaped-print-html': {
    // Every printed document must reach the browser through printHtmlInWeb, which injects a
    // Content-Security-Policy, and values must be escaped with printHtml/escapePrintHtml.
    // A direct document.write bypasses both. Baseline ratchets down as the builders migrate.
    message: 'Build printed HTML with printHtml/escapePrintHtml and print it through printHtmlInWeb, not document.write.',
    // The print builders are plain .ts modules, so this rule looks at them too.
    extensions: ['.tsx', '.ts'],
    count: (t, rel) => (rel === 'utils/webPrint.ts' ? 0 : (t.match(/document\.write\((?!withPrintContentSecurityPolicy)/g) || []).length),
  },
  'direct-fetch': {
    message: 'Call the API through utils/api so requests share auth, timeout, retry, caching and error handling.',
    count: t => (t.match(/(?<![.\w])fetch\(/g) || []).length,
  },
  'off-scale-spacing': {
    message: 'Use Spacing tokens for layout spacing. The scale is 4, 8, 12, 16, 24, 32, 48, 64; a literal above 6px outside it drifts, and sub-6px nudges are allowed.',
    count: t => {
      const tokens = new Set([0, 2, 4, 6, 8, 12, 16, 24, 32, 48, 64]);
      const values = [
        ...(t.match(/(?:padding|margin)(?:Top|Bottom|Left|Right|Horizontal|Vertical)?:\s*(\d+)(?![\d.]*(?:px|mm|pt|em|rem|%))/g) || []),
        ...(t.match(/\bgap:\s*(\d+)(?![\d.]*(?:px|mm|pt|em|rem|%))/g) || []),
      ].map(m => Number(m.replace(/[^0-9]/g, '')));
      return values.filter(n => n > 6 && !tokens.has(n)).length;
    },
  },
  'accent-bar': {
    message: 'A coloured left bar on a card is a second copy of the status pill. Let the pill carry the colour.',
    count: t => (t.match(/borderLeftWidth:\s*[2-9]/g) || []).length,
  },
  'motion-without-reduced-motion': {
    message: 'Animate with the Motion tokens and honour the operating system: a file that animates must read useReducedMotion or useReducedMotionPreference.',
    count: t => (/\bwith(?:Timing|Spring|Repeat)\s*\(|Animated\.(?:timing|spring)\s*\(/.test(t)
      && !/useReducedMotion(?:Preference)?\b/.test(t) ? 1 : 0),
  },
  'heavy-weight': {
    message: 'Hierarchy comes from size and colour. 600 is the heaviest weight the interface uses.',
    count: t => (t.match(/fontWeight:\s*'(?:700|800|900)'/g) || []).length,
  },
  'radius-literal': {
    message: 'Use Radius tokens (sm 8, md 14, pill). A small literal radius drifts from the scale; 0 is a square edge and values above 20 are circles, so both are exempt.',
    count: t => (t.match(/borderRadius:\s*(\d+)/g) || [])
      .map(m => Number(m.replace(/[^0-9]/g, '')))
      .filter(n => n > 0 && n <= 20 && ![8, 14].includes(n)).length,
  },
  'inline-style-object': {
    message: 'Move the object into createStyles(colors) and reference it by name; a style literal in JSX cannot be themed, reviewed or reused.',
    count: t => (t.match(/style=\{\{/g) || []).length,
  },
  'hand-form-shell': {
    message: 'Use InputShell for the bordered form-control row; a local formInput style copy drifts in height, border and focus treatment.',
    count: t => (t.match(/styles\.formInput[,}]/g) || []).length,
  },
  'alpha-concat': {
    message: 'Use withAlpha(colour, alpha) instead of concatenating a hex suffix; a suffix only works on 6-digit hex and silently breaks the moment a token is rgba.',
    count: t => (t.match(/\+ '[0-9A-Fa-f]{2}'/g) || []).length,
  },
  // A bare ₹ in copy - a column header such as "MRP (₹)" - is a unit label, not a formatted
  // amount. Only a ₹ glued to an interpolation is re-implementing the symbol and grouping.
  'hard-coded-currency': {
    message: 'Render money through <Money> or formatMoney; a literal ₹ before an interpolation re-implements the symbol and grouping.',
    count: t => (t.match(/₹(?=[{$])/g) || []).length,
  },
  // Amounts printed as a JSX child are re-implementing the node: no tabular
  // figures, no sign/tone handling, and they drift the moment the cell changes.
  // A template literal that holds nothing but the call is the same deviation.
  // An import is not counted: the remaining ones all feed string sinks (print
  // templates, toast copy, chart axes, string props), where the node cannot go.
  'hand-money-node': {
    message: 'Render amounts through <Money value={...} /> instead of {formatMoney(...)} as a JSX child.',
    count: t => (t.match(/>\{(?:formatMoney|formatMoneyAuto|formatMoneyCompact)\(/g) || []).length
      + (t.match(/>\{\s*`\s*\$\{(?:formatMoney|formatMoneyAuto|formatMoneyCompact)\(/g) || []).length,
  },
  // A <select> written inline bypasses ResponsiveSelect, which renders a native
  // list off the web. The two known inline grids (BOM ingredients, product
  // formulation rows) are cell-level pickers that stay borderless in the table;
  // they are baselined rather than allowed by rule, so a new one still trips.
  'inline-web-select': {
    message: 'Render choice fields through SearchableSelect or ResponsiveSelect instead of a raw <select>.',
    count: t => (t.match(/<select\b/g) || []).length,
  },
  // The identity block at the top of a detail modal is components/EntityHeader.
  // It was built by hand in eight views with four avatar treatments, so a ninth
  // copy is how the detail pages stop looking like one product.
  'hand-entity-header': {
    message: 'Render the detail header through <EntityHeader> from components/EntityHeader.tsx.',
    count: t => (t.match(/styles\.profile(?:Header|Avatar|AvatarText|Name|Company|Customer|Supplier)\b/g) || []).length,
  },
  // A state belongs on a pill, an icon or a border, not as a wash behind a card or a
  // row: the reader has to decode a tint, and a white-tinted wash is wrong in the dark
  // theme. This counts every wash so the 170 that remain cannot grow; converting one is
  // a design decision per surface, not a sweep.
  'tinted-surface': {
    message: 'Carry the state as a pill, an icon or a border; a tinted surface is a colour the reader has to decode.',
    // Most of the washes live in the per-domain style modules, so this rule reads .ts too.
    extensions: ['.tsx', '.ts'],
    count: t => (t.match(/backgroundColor:\s*withAlpha\(/g) || []).length,
  },
  // A control that suppresses the browser's focus ring has to draw its own, and the
  // only place that knows how is utils/focusRing.ts. Nine dialog fields had turned
  // the ring off with nothing in its place, so tabbing through them was invisible.
  'no-outline-none': {
    message: 'Draw utils/focusRing.ts instead of suppressing the ring; the suppression constant lives there too.',
    count: (t, file) => (file.endsWith('utils/focusRing.ts')
      ? 0
      : (t.match(/outline:\s*'none'|outlineStyle:\s*'none'|outlineWidth:\s*0/g) || []).length),
    skip: f => f.endsWith('utils/focusRing.ts'),
  },
  // A shadow says "this floats above the page". A style block that carries one and is
  // neither positioned nor stacked is a card with a drop shadow, which is what makes a
  // flat warm canvas look dated. Cards separate with the hairline border.
  'shadow-on-card': {
    message: 'Keep Shadows.floating/modal/hover for layers with position or zIndex; a card is a border.',
    count: t => {
      const lines = t.split('\n');
      let n = 0;
      lines.forEach((line, i) => {
        if (!/\.\.\.Shadows\.(floating|modal|hover)\b/.test(line)) return;
        let start = i;
        while (start > 0 && !/^\s*[A-Za-z0-9_]+:\s*\{/.test(lines[start])) start -= 1;
        let end = i;
        while (end < lines.length && !/^\s*\},?\s*$/.test(lines[end])) end += 1;
        const block = lines.slice(start, Math.min(end + 1, i + 1)).join('\n');
        if (!/\b(position|zIndex)\s*:/.test(block)) n += 1;
      });
      return n;
    },
  },
  // The interface has one accent. A second brand colour used for a button, an
  // avatar or a status reads as a second meaning; `purple` is a chart series
  // colour, and the two files that still use it are a tone map and a channel
  // palette. Everything else goes through `primary` or the status colours.
  'second-accent': {
    message: 'Use colors.primary for actions and the status colours for state; colors.purple is a chart series colour.',
    count: t => (t.match(/colors\.purple\b/g) || []).length,
  },
  // A weight literal outside constants/theme.ts is a decision made per screen.
  // Spread Regular/Medium/Semibold/Bold/Heavy instead.
  'font-weight-literal': {
    message: 'Spread a weight from constants/theme.ts instead of writing fontWeight.',
    count: (t, file) => (file.endsWith('constants/theme.ts') ? 0 : (t.match(/fontWeight:\s*'[0-9a-z]+'/g) || []).length),
    skip: f => f.endsWith('constants/theme.ts'),
  },
  // A figure bigger than `display` is a page-level decision, and the only page
  // that gets to make it is the type scale. Without this rule the next dashboard
  // writes its own 34-point number and the KPI tiles disagree again.
  'ad-hoc-metric-size': {
    message: 'Use Typography.metric for a figure that carries the surface instead of writing a fontSize of 24 or more.',
    count: (t, file) => (file.endsWith('constants/theme.ts') ? 0 : (t.match(/fontSize:\s*(?:2[4-9]|[3-9]\d)\b/g) || []).length),
    skip: f => f.endsWith('constants/theme.ts'),
  },
  // A row in a table or list is one height. The value drifted between 8, 12 and 16 as each
  // screen decided again, and that unevenness is what a reader sees before they can name it.
  // The role is Spacing.md; a row that is deliberately tighter says `compact` in its name, so
  // the exception is visible at the definition rather than inferred from the value.
  // The 44-point target was a document (docs/TOUCH_TARGETS.md) and nothing failed when a new
  // control was smaller. Two rules were also blind to it: `icon-button-unlabelled` counts a
  // pressable whose body is an Ionicon, so an icon button with a label was invisible, and a
  // 30-point `iconBtn` in a dense row read as a styling choice. A pressable that fixes its own
  // height below 44 is a control a thumb misses; `hitSlop` is the sanctioned way to keep a small
  // visual, so it exempts the tag.
  'touch-target-small': {
    message: 'A pressable is at least 44 points tall: use minHeight 44, or declare hitSlop for a smaller visual.',
    extensions: ['.tsx'],
    count: (t, rel) => {
      const short = { ...(SHORT_HEIGHTS.get(rel) || {}) };
      for (const { key, body } of sheetEntries(t)) {
        const m = body.match(/(?:^|[,{\s])(?:minHeight|height):\s*(\d+)/);
        if (m && Number(m[1]) < 44) short[key] = Number(m[1]);
      }
      for (const m of t.matchAll(/from\s+'(\.[^']+)'/g)) {
        for (const ext of ['', '.ts', '.tsx']) {
          const key = path.relative(ROOT, path.resolve(path.dirname(path.join(ROOT, rel)), m[1] + ext)).split(path.sep).join('/');
          Object.assign(short, SHORT_HEIGHTS.get(key) || {});
        }
      }
      let n = 0;
      for (const m of t.matchAll(/<(?:PressableOpacity|TouchableOpacity|Pressable|TouchableHighlight)\b/g)) {
        const end = t.indexOf('>', m.index);
        if (end < 0) continue;
        const tag = t.slice(m.index, end);
        if (/hitSlop/.test(tag)) continue;
        if (Object.keys(short).some(k => new RegExp(`styles\\.${k}\\b`).test(tag))) n++;
        else if (/(?:^|[,{\s])(?:minHeight|height):\s*(\d+)/.test(tag)) {
          const inline = tag.match(/(?:minHeight|height):\s*(\d+)/);
          if (inline && Number(inline[1]) < 44) n++;
        }
      }
      return n;
    },
  },
  'row-density-drift': {
    message: 'A row is Spacing.md (12) tall; a row that is tighter says `compact` (or `grid`, `chip`, `banner`) in its name.',
    extensions: ['.ts', '.tsx'],
    // A printed form is laid out to fit a page, not to match the app's list rhythm.
    skip: f => /(bmrReport|coa)Styles\.ts$/.test(f),
    count: t => sheetEntries(t).filter(({ key, body }) => {
      if (!/row|item|line|entry|tile/i.test(key)) return false;
      // The name has to say what the shape is. A label/value pair, a card footer, a form cell
      // and a stats strip are not rows in a list, and 12 there would loosen a definition list
      // rather than align it.
      if (/compact|dense|grid|matrix|chip|pill|badge|banner|control|button|empty|meta|info|summary|stats|footer|cell|preview|error/i.test(key)) return false;
      // A row that declares its own height is already sized; padding there is decoration.
      if (/minHeight/.test(body)) return false;
      const pad = body.match(/paddingVertical:\s*Spacing\.(\w+)/);
      return !!pad && pad[1] !== 'md';
    }).length,
  },
  // The same gap one level out: `dead-style-key` reads sheets that a screen imports, and a sheet
  // written inline in the screen itself has no importer to attribute through. Here the file is
  // its own importer, so a key nothing in the file mentions is dead on the spot.
  'inline-dead-style-key': {
    message: 'Delete the style key: nothing in this file reads it.',
    extensions: ['.ts', '.tsx'],
    count: (t, rel) => {
      if (rel.endsWith('Styles.ts') || /styles\[/.test(t)) return 0;
      const keys = sheetEntries(t).map(e => e.key);
      if (keys.length === 0) return 0;
      const range = sheetRange(t);
      // Strip the sheet itself, not everything after it: a sheet declared above its component
      // would otherwise delete the very JSX that reads it and report every key dead.
      const rest = range ? t.slice(0, range[0]) + t.slice(range[1]) : t;
      return keys.filter(k => !new RegExp(`\\.${k}\\b`).test(rest) && !new RegExp(`\\b${k}\\b`).test(rest.replace(/\/\*[\s\S]*?\*\//g, ''))).length;
    },
  },
  // Dense-table chrome belongs to components/DetailTable.tsx. A local
  // tableCellContainer/tableBodyRow copy is how nine sheets drifted apart.
  'hand-table-chrome': {
    message: 'Use <TableHeader> for a column-label row, and <DetailRow>/<DetailCell>/<DetailHeaderCell> from components/DetailTable.tsx.',
    count: t => {
      const named = (t.match(/styles\.(tableCellContainer|tableHeaderCellContainer|tableBodyRow|tableHeaderCell)\b/g) || []).length;
      // The four names above only catch a table built from DetailTable's parts. A header row
      // written as a View wrapping two or more Text labels is the same mistake under a local
      // name, and it is the one that kept reappearing (rbac, mrp plan, bom, formulation).
      // Passing row chrome into <TableHeader style={...}> is not a hit: that is a prop, not a wrapper.
      const lines = t.split('\n');
      let built = 0;
      lines.forEach((line, i) => {
        if (!/<View[^>]*style=\{styles\.(?:tableHead|tableHeader|thCell|thRow|colHeader|headerCell)\w*\}/i.test(line)) return;
        const window = lines.slice(i + 1, i + 9).join('\n');
        if ((window.match(/<Text\b/g) || []).length >= 2) built++;
      });
      return named + built;
    },
  },
  // A search box takes its accessible name from accessibilityLabel; the placeholder is a
  // hint, and a hint read as a name is announced as "Search by batch number, edit text".
  // `variant="primary"` plus a danger colour is `variant="danger"` spelled the long way, and a
  // danger variant that repeats the colour says nothing. Soft destructive controls (`tint`,
  // `secondary`) keep their colour because no variant expresses them.
  // A toolbar filter is `FilterDropdown`: trigger, chevron, panel, selected row and the raised
  // anchor all live there. Re-declaring its four style names is how one screen's filter grew a
  // different panel edge, a different active row and its own outside-press scrim.
  'hand-filter-menu': {
    message: 'A toolbar filter is FilterDropdown, not a local trigger and panel pair.',
    extensions: ['.tsx'],
    count: t => (/FilterDropdown|SearchableSelect/.test(t) ? 0
      : (t.match(/\bstyles\.dropdown(Anchor|Trigger|Panel|Item)\b/g) || []).length),
  },
  // A search input with a hand-built panel under it is a picker: the input, the filtering, the
  // empty row and the keyboard handling all get re-decided, and each copy closes on a different
  // event. `SearchableSelect` owns that whole shape.
  'hand-search-panel': {
    message: 'A type-ahead picker is SearchableSelect, not a TextInput with a local dropdown panel.',
    extensions: ['.tsx'],
    count: t => (/SearchableSelect/.test(t) ? 0
      : (/placeholder=\{?[`"'][^"'`]*[Ss]earch/.test(t) && /\bstyles\.\w*(?:[Dd]ropdown|[Rr]esults)\w*/.test(t) ? 1 : 0)),
  },
  // An amount is a figure, not prose: it needs tabular figures so a column lines up, and one place
  // that decides the symbol, the grouping and the decimals. A bare `{formatMoney(...)}` child picks
  // up whatever the parent Text happens to use, which is how two columns of the same list ended up
  // with different digit widths. A string prop (`value={formatMoney(x)}`) is allowed: the row
  // component owns its own figure style.
  'money-in-jsx': {
    message: 'Render an amount with <Money value={...} />; a bare {formatMoney(...)} child loses tabular figures.',
    extensions: ['.tsx'],
    skip: f => f.endsWith('components/Money.tsx'),
    count: t => (t.match(/(?<![$=])\{formatMoney(?:Auto|Compact)?\(/g) || []).length,
  },
  // A selectable chip is `FilterChip`; a row of them is `FilterChipGroup`. Thirteen families of them
  // had been declared across the app — `chip/chipActive/chipText`, `chipPill/…`, `segmentedBtn/…`,
  // `choiceSelected`, `ChipOn` — each deciding its own selected treatment, so the same "choose one"
  // control looked different on four screens and announced itself as a button rather than a radio.
  'hand-chip': {
    message: 'A selectable chip is FilterChip (a row of them is FilterChipGroup), not a local chip/chipActive pair.',
    extensions: ['.tsx', '.ts'],
    skip: f => f.endsWith('components/FilterChip.tsx'),
    count: t => (/FilterChip/.test(t) ? 0
      : (t.match(/(?:chip|Chip|segmented|choice|toggle)\w*(?:Active|Selected|On)\s*:\s*\{/g) || []).length),
  },
  'labelled-action-button': {
    message: 'A pressable whose whole content is a word is an action: use WorkspaceButton, which owns the height, padding, disabled state and busy spinner.',
    extensions: ['.tsx'],
    skip: f => f.endsWith('components/PressableOpacity.tsx'),
    count: t => (t.match(/<TouchableOpacity\b[^>]*>\s*<Text\b[^>]*>[A-Za-z][^<>{}]{1,40}?<\/Text>\s*<\/TouchableOpacity>/g) || []).length,
  },
  'danger-tone': {
    message: 'A destructive button is variant="danger": drop the colour override, and do not spell danger as primary.',
    extensions: ['.tsx'],
    count: t => (t.match(/<WorkspaceButton\b(?:(?!\/>)[\s\S])*?\/>/g) || [])
      .filter(tag => /color=\{colors\.danger\}/.test(tag) && /variant="(primary|danger)"/.test(tag)).length,
  },
  'search-input-unnamed': {
    message: 'A search input needs accessibilityLabel: the placeholder is the hint, not the name.',
    extensions: ['.tsx'],
    count: t => (t.match(/<(?:TextInput|AppTextInput)\b(?:(?!\/>)[\s\S])*?\/>/g) || [])
      .filter(tag => /placeholder="Search/i.test(tag) && !/accessibilityLabel|accessibilityLabelledBy/.test(tag)).length,
  },
  'icon-button-unlabelled': {
    message: 'Give an icon-only control an accessibilityLabel (and accessibilityRole) so it can be announced.',
    count: t => iconButtonsWithoutLabel(t).length,
  },
  'title-case-label': {
    message: 'Write a label in sentence case: capitalise the first word, lower the rest (acronyms and names excepted).',
    count: t => titleCaseLabels(t).length,
  },
  // An amount column reads down: figures end on the same edge, and the header ends with them.
  'money-column-not-right': {
    message: "Give a column that renders <Money> align: 'right' so the figures and its header share an edge.",
    count: t => {
      let hits = 0;
      const starts = [...t.matchAll(/\{ key: '[^']+'/g)].map(m => m.index);
      starts.forEach((at, i) => {
        const block = t.slice(at, starts[i + 1] ?? at + 700);
        if (/<Money\b/.test(block) && !/align: 'right'/.test(block)) hits += 1;
      });
      return hits;
    },
  },
  // AppModal owns the body inset: four named rhythms, one of which matches the footer's
  // horizontal padding so fields and buttons share a left edge. A dialog that writes its
  // own padding is inventing a fifth, and the two dialogs beside it will disagree.
  'hand-modal-body-padding': {
    message: 'Pass bodyPadding="normal" | "compact" | "tight" | "none" to AppModal instead of padding in bodyStyle.',
    count: t => (t.match(/bodyStyle=\{[^}]*\bpadding(?:Horizontal|Vertical|Top|Bottom)?:/g) || []).length,
  },
  // A label Text sitting directly above an input is a hand-built field: no
  // required marker, no error line, no aria-describedby. FormField owns all three.
  'hand-form-label': {
    message: 'Wrap the control in <FormField label="…" /> instead of a label Text above the input.',
    count: t => {
      const lines = t.split('\n');
      let n = 0;
      lines.forEach((line, i) => {
        if (!/styles\.groupLabel/.test(line)) return;
        for (let j = i + 1; j < Math.min(i + 6, lines.length); j += 1) {
          if (/<InputShell/.test(lines[j])) { n += 1; break; }
        }
      });
      return n;
    },
  },
  // A touchable whose container is named like a button and whose only child is a
  // Text label is a button. WorkspaceButton owns height, padding, variants and the
  // busy state; a local copy is how 130 of them drifted apart. Navigation rows,
  // chips, tabs and steppers are not buttons and stay out of scope.
  'hand-action-button': {
    message: 'Use <WorkspaceButton label="…" onPress={…} /> instead of a TouchableOpacity wrapping one Text label.',
    count: (t, rel) => {
      const blocks = t.match(/<TouchableOpacity\b[\s\S]{0,600}?<\/TouchableOpacity>/g) || [];
      const found = blocks.filter(b => /accessibilityRole="button"/.test(b)
        && /<Text\b[^>]*>[^<{]+<\/Text>/.test(b)
        && !/<Text\b[^>]*>[^<{]+<\/Text>[\s\S]*<Text\b/.test(b)
        && /styles\.\w*(?:[Bb]utton|[Bb]tn|[Aa]ction|[Ss]ubmit|[Cc]ancel|[Ss]ave|[Rr]etry|[Rr]efresh|[Ll]ink)\b/.test(b)
        && !/styles\.\w*(?:chip|tab|row|qty|selector|card|icon)/i.test(b)).length;
      return found;
    },
  },
  'concatenated-style-name': {
    message: 'Name a style key after what it is (`logoBadge`), not after the properties it sets (`width140Height140BorderRadius70...`). A key whose name lists padding, gap and margin cannot be read, and two screens that concatenate the same tokens still disagree.',
    extensions: ['.ts', '.tsx'],
    count: t => {
      const layoutToken = /^(Top|Bottom|Left|Right|Row|Col|Gap|Margin|Padding|Xs|Sm|Md|Lg|Xl|Xxl|Xxxl|Huge|Wide|Narrow|Spaced|Loose|Tight|Plain|Soft)$/;
      let n = 0;
      for (const m of t.matchAll(/^[ \t]*([a-z][A-Za-z0-9]*)[ \t]*:[ \t]*\{/gm)) {
        const tokens = m[1].match(/[A-Z][a-z0-9]*/g) || [];
        if (tokens.length >= 3 && tokens.filter(token => layoutToken.test(token)).length >= 2) n += 1;
      }
      return n;
    },
  },
  'bespoke-stat-card': {
    message: 'Build the figure with <MetricTile> from components/WorkspacePrimitives.tsx; a local stat/metric/kpi card drifts from the shared tile on size, tone and padding.',
    extensions: ['.ts', '.tsx'],
    count: t => (t.match(/(?:^|\n)[ \t]*[A-Za-z]*(?:[Ss]tat|[Mm]etric|[Kk]pi)(?:Card|Tile)[ \t]*:[ \t]*\{[^}]*?(?:backgroundColor:[ \t]*colors\.bg\.card|borderWidth:[ \t]*1)/g) || []).length,
  },
  // A list row's divider belongs to ListRow. Re-declaring the hairline on a local row style is
  // how complianceStyles and salesWorkspaceStyles ended up with two rows that differed by a
  // pixel of padding and a key order; both are gone, so this keeps the third copy from landing.
  'hand-row-divider': {
    message: 'Render the row through <ListRow> from components/ListRow.tsx instead of a local style that draws its own hairline divider.',
    extensions: ['.ts'],
    // A printed form is laid out to fit a page, not to match the app's list rhythm.
    skip: f => /(bmrReport|coa)Styles\.ts$/.test(f),
    count: t => sheetEntries(t).filter(({ key, body }) => {
      if (!/row|item|line/i.test(key)) return false;
      if (/compact|dense|grid|matrix|chip|pill|badge|banner|control|button|empty|meta|info|summary|stats|footer|cell|preview|error|card|header|head|track|bar/i.test(key)) return false;
      // A row that declares its own height is a definition line, not a list row.
      if (/minHeight/.test(body)) return false;
      // A 1px rule is the same divider as a hairline; the two only differ by device rounding.
      return /borderBottomWidth:\s*(?:StyleSheet\.hairlineWidth|1)\b/.test(body) && /borderBottomColor/.test(body);
    }).length,
  },
  'dead-style-key': {
    message: 'Delete the style key: no importer of this sheet reads it. Attribution follows imports, so a key another module uses by the same name still counts as dead here.',
    extensions: ['.ts'],
    count: (t, rel) => (STYLE_KEY_INDEX.get(rel) || []).length,
  },
  // A size literal is a typographic decision made per screen. The scale has nine
  // roles; writing 13 or 15 because a role was nearly right is how six sizes became
  // eleven. `ad-hoc-metric-size` already covers 24 and above.
  'raw-font-size': {
    message: 'Spread a role from Typography (display, metric, h1, h2, h3, body, caption, eyebrow) instead of writing fontSize.',
    count: (t, file) => (file.endsWith('constants/theme.ts') ? 0 : (t.match(/fontSize:\s*\d+/g) || []).length),
    skip: f => f.endsWith('constants/theme.ts'),
  },
  // Reading LightColors directly pins a screen to the light palette: the dark theme
  // exists but those surfaces never see it. `typeof LightColors` is only a type, so
  // the annotation stays allowed.
  'direct-palette': {
    message: 'Read colours from useTheme().colors instead of importing LightColors.',
    extensions: ['.tsx', '.ts'],
    count: (t, file) => (file.endsWith('constants/theme.ts') ? 0 : (t.match(/(?<!typeof\s)LightColors\./g) || []).length),
    skip: f => f.endsWith('constants/theme.ts'),
  },
  // Every domain declared its own `screen` + `innerContainer` pair, so the canvas
  // width and page padding were re-decided per folder. components/Screen.tsx owns
  // the frame; a local canvas copy is the reason two pages do not line up.
  // A local frame drops the centred content canvas, and then every screen decides
  // its own background and body sizing.
  'hand-screen-frame': {
    message: 'Render the page through <Screen header={…}> instead of a local screen + innerContainer pair.',
    skip: f => f === 'components/Screen.tsx',
    count: t => (t.match(/styles\.(?:innerContainer|screen)\b/g) || []).length,
  },
  'action-label-case': {
    message: 'Action labels are sentence case: "New customer", not "New Customer". Acronyms keep their capitals.',
    count: t => {
      const titleCase = /['"][A-Z][a-z]+(?: [A-Z][a-z]+)+['"]/g;
      let n = 0;
      for (const m of t.matchAll(/(?:primaryAction=\{\{|emptyStateActionLabel[=:]|actionLabel[=:])/g)) {
        n += (t.slice(m.index, m.index + 280).match(titleCase) || []).length;
      }
      return n;
    },
  },
  'hard-coded-colour': {
    message: 'Use theme tokens from useTheme() instead of hard-coded colours (white/black text, print templates and third-party preview chrome are exempt).',
    count: t => t.split('\n').filter(l => !/<td|<tr|<div style=|font-family:|^\s*(\/\/|\*)|:\s*#[0-9A-Fa-f]{3,6}\s*;|\d+px\s+solid\s+#[0-9A-Fa-f]{3,6}/.test(l)) // CSS declarations end in ';' (print templates)
      .reduce((n, l) => n + (l.match(/#[0-9A-Fa-f]{8}\b|#[0-9A-Fa-f]{6}\b|#[0-9A-Fa-f]{3}\b/g) || []).filter(h => !EXEMPT_COLOURS.includes(h.toUpperCase())).length, 0),
  },
};


// A style key is dead when no module that imports its sheet mentions `.key`. Attribution has to
// follow imports: every *Styles.ts exports the same `createStyles` name, so a corpus-wide scan
// marks a key live as soon as any other module happens to use that word.
const STYLE_KEY_INDEX = new Map();

// The sheet's own keys, at depth 1, whatever the indentation. A `^\s{2}key: {` pattern missed
// every sheet that nests its body one level deeper (rbacStyles, purchaseStyles, formStyles and
// three others), so a rule reading it saw a smaller file than the one that ships.
function sheetRange(text) {
  const at = text.indexOf('StyleSheet.create(');
  if (at === -1) return null;
  const open = text.indexOf('{', at);
  if (open === -1) return null;
  let depth = 0;
  for (let p = open; p < text.length; p++) {
    if (text[p] === '{') depth++;
    else if (text[p] === '}') {
      depth--;
      if (depth === 0) return [at, p + 1];
    }
  }
  return null;
}

function sheetEntries(text) {
  const at = text.indexOf('StyleSheet.create(');
  if (at === -1) return [];
  const open = text.indexOf('{', at);
  if (open === -1) return [];
  const entries = [];
  let depth = 0;
  let key = null;
  let bodyStart = -1;
  for (let p = open; p < text.length; p++) {
    const ch = text[p];
    if (ch === '{') {
      depth++;
      if (depth === 2 && key === null) {
        const m = text.slice(Math.max(open, p - 96), p).match(/([A-Za-z0-9_]+)\s*:\s*$/);
        if (m) { key = m[1]; bodyStart = p + 1; }
      }
    } else if (ch === '}') {
      depth--;
      if (depth === 1 && key !== null) {
        entries.push({ key, body: text.slice(bodyStart, p) });
        key = null;
      }
      if (depth === 0) break;
    }
  }
  return entries;
}

function styleSheetKeys(text) {
  const start = text.indexOf('StyleSheet.create(');
  if (start === -1) return [];
  const body = text.slice(start);
  return [...body.matchAll(/^\s{2}([A-Za-z0-9_]+):\s*\{/gm)].map(m => m[1]);
}

// A control below 44 points is hard to hit with a thumb. The visual can be smaller than the
// target only when the element says so with `hitSlop`, which the rule honours.
const SHORT_HEIGHTS = new Map();

function buildStyleKeyIndex(files, read) {
  STYLE_KEY_INDEX.clear();
  const sheets = files.filter(f => f.endsWith('Styles.ts'));
  const texts = new Map(files.map(f => [f, read(f)]));
  const importers = new Map(sheets.map(f => [f, []]));
  for (const [file, text] of texts) {
    for (const m of text.matchAll(/from\s+'(\.[^']+)'/g)) {
      const target = path.resolve(path.dirname(file), m[1]);
      for (const ext of ['', '.ts', '.tsx']) {
        const candidate = target + ext;
        if (importers.has(candidate)) importers.get(candidate).push(text);
      }
    }
  }
  // A composed sheet owns no keys of its own: it spreads the per-surface modules. Its importers
  // are therefore readers of those modules, and without this a barrel would report every key in
  // every module it composes as dead.
  for (const sheet of sheets) {
    if (texts.get(sheet).includes('StyleSheet.create(')) continue;
    for (const m of texts.get(sheet).matchAll(/from\s+'(\.[^']+)'/g)) {
      const target = path.resolve(path.dirname(sheet), m[1]);
      for (const ext of ['', '.ts', '.tsx']) {
        const candidate = target + ext;
        if (importers.has(candidate) && candidate !== sheet) importers.get(candidate).push(...importers.get(sheet));
      }
    }
  }

  // Some files read `styles.foo` without importing the sheet: it arrives as an `any` prop or as a
  // field of a hook's return value. Their text counts as a consumer of every sheet, which trades a
  // few missed keys for never reporting a key that is in use.
  // A file that reads `styles.foo` without importing a sheet gets its styles from an `any` prop or
  // a hook's return value, so its text counts as a consumer of every sheet.
  const opaque = [...texts.values()]
    .filter(t => /\bstyles\./.test(t) && !/from\s+['"][^'"]*Styles['"]/.test(t))
    .join('\n');
  for (const sheet of sheets) {
    const short = {};
    for (const { key, body } of sheetEntries(texts.get(sheet))) {
      const m = body.match(/(?:^|[,{\s])(?:minHeight|height):\s*(\d+)/);
      if (m && Number(m[1]) < 44) short[key] = Number(m[1]);
    }
    SHORT_HEIGHTS.set(path.relative(ROOT, sheet).split(path.sep).join('/'), short);
  }
  for (const sheet of sheets) {
    const used = importers.get(sheet).join('\n') + opaque;
    STYLE_KEY_INDEX.set(
      path.relative(ROOT, sheet).split(path.sep).join('/'),
      // A quoted mention counts too: `styles[GROW_STYLE[grow]]` reaches its keys through strings.
      styleSheetKeys(texts.get(sheet)).filter(key => !new RegExp(`[.'"]${key}['"]?\\b`).test(used)),
    );
  }
}

// Routes live in app/, extracted sections and hooks in features/, and the lazy route
// targets in screens/, so all three trees are in scope.
// The shared components are in scope too: they are the surfaces every screen inherits, so a raw
// control or an off-scale value there spreads to the whole app instead of staying local.
const SOURCE_ROOTS = ['app', 'features', 'screens', 'components'].map(dir => path.join(ROOT, dir));

function listScreens(dir = path.join(ROOT, 'app')) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return listScreens(p);
    return e.name.endsWith('.tsx') || e.name.endsWith('.ts') ? [p] : [];
  });
}

function measure() {
  const result = {};
  for (const rule of Object.keys(RULES)) result[rule] = {};
  const files = SOURCE_ROOTS.filter(dir => fs.existsSync(dir)).flatMap(dir => listScreens(dir));
  buildStyleKeyIndex(files, file => fs.readFileSync(file, 'utf8'));
  for (const file of files) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    const text = fs.readFileSync(file, 'utf8');
    for (const [rule, def] of Object.entries(RULES)) {
      if (!(def.extensions || ['.tsx']).some(ext => rel.endsWith(ext))) continue;
      // `skip` was declared by three rules and never consulted, so a rule that named an exempt
      // file still counted it. Read it here, once, for every rule.
      if (def.skip && def.skip(rel)) continue;
      const n = def.count(text, rel) - (PRIMITIVE_ALLOWANCE[rule]?.[rel] ?? 0);
      if (n > 0) result[rule][rel] = n;
    }
  }
  return result;
}

if (require.main === module) {
  const current = measure();
  if (process.argv.includes('--update')) {
    fs.writeFileSync(BASELINE, JSON.stringify(current, null, 2) + '\n');
    console.log('Baseline updated.');
  }
  for (const rule of Object.keys(RULES)) console.log(rule.padEnd(20), Object.values(current[rule]).reduce((a, b) => a + b, 0), 'in', Object.keys(current[rule]).length, 'files');
}

module.exports = { RULES, measure, BASELINE, STYLE_KEY_INDEX, SOURCE_ROOTS, PRIMITIVE_ALLOWANCE, sentenceCase, titleCaseLabels, iconButtonsWithoutLabel, CASE_LABEL, CASE_ALLOW };

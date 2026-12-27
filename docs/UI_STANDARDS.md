# UI standards (admin app)

One way to build each part of a screen, and one place to put it. These rules describe how the
app already works at its best; `admin-crm/scripts/ui-conformance.cjs` enforces them so new work
cannot drift. Roadmap reference: Phase 2, "Remove duplicated UI patterns".

The scan reads `app/`, `features/`, `screens/` and `components/`. A primitive that owns the raw
control a rule forbids — the `<Modal>` inside `AppModal`, the `<TextInput>` inside `AppTextInput`,
the `<select>` inside `ResponsiveSelect` — declares it in `PRIMITIVE_ALLOWANCE`, per file and per
rule, with the reason next to the entry. An allowance is a claim that the file *is* the component
the rule points at, not a place to park a deviation.

## Page anatomy (top to bottom)
1. **Page title** comes from the layout. Do not add a second header that repeats it.
   Use `PageHeader` only when a page needs breadcrumbs, a back button or page-level actions
   (`actions` / `renderActions`, right-aligned).
2. **Workspace tabs** (`WorkspaceTabs`) sit directly under the header. One row, never hand-built.
3. **List toolbar** (`ListToolbar`): search on the left, filters in the middle, and the screen's
   **primary create action on the right via `primaryAction`**. A list screen has exactly one primary action.
4. **Content**: `DataTable` or cards inside `InfiniteScrollList` for long lists (keep infinite scrolling).
5. **States**: loading = `WorkspaceLoading`/`Skeleton`; empty = `EmptyState`; failure = `WorkspaceError`.
   A bare spinner is only for a button that is saving.

## Where things go
| Thing | Place | Component |
|---|---|---|
| Create / add for a list | right end of the toolbar | `ListToolbar.primaryAction` |
| Create / add where there is no toolbar (a tab with cards, an empty state) | one right-aligned row at the top of the content, or centred in the empty state | `WorkspaceButton` (primary) |
| Add a row inside a form (item, ingredient, stage) | directly under the rows, left-aligned | `WorkspaceButton` (secondary) |
| Page-level action (export, refresh) | right end of the page header | `PageHeader.actions` |
| Row action (view, edit, delete) | end of the row, icon buttons | `WorkspaceButton` (ghost) |
| Dialog buttons | footer: Cancel (left, secondary), main action (right, primary), destructive = danger | `AppModal.footer` |
| Field label | above the control; red asterisk when required; error text below | `FormField` |
| Status | inline in the row or header | `StatusPill` (never a hand-built badge) |
| Confirm a destructive action | centred confirmation | `useConfirm` / `ConfirmDialog` |
| Success / error message | toast | `useToast` (never `alert()`) |
| Money, counts, dates | `utils/format` | `formatMoney`, `formatNumber`, `formatDate` |

## Wording

Sentence case for every label, button, column header, metric and page title: "New customer", "Phone
number", "Sales invoices". Capitals go only to the first word, to proper nouns and to acronyms the
trade already uses in capitals (GST, MR, HSN, BMR, CoA, UPI, AYUSH). The `title-case-label` rule
holds this for every `title`, `label`, `placeholder`, `subtitle`, `sectionTitle`, `panelTitle` and
action label in `app/`, `screens/`, `features/` and `components/`; `action-label-case` holds the
create-action label to the same shape. It reads one label at a time and
knows the exceptions: an arrow, a bullet or a list number is not a word ("← Back to login", "01 -
Sales return"); a word after a real full stop starts a new sentence; `e.g.` examples and product names
("Sales Intelligence") keep their own capitals. Prose — `message`, `description`, `caption` — is not a
label and keeps its grammar.

An action label names the thing it creates, in the same words the destination uses: the Sales list
says "New sale" because the page is Sales, and the sidebar says Sales too. One vocabulary per
destination, and the sidebar word is the short one.

An action label never changes into its opposite in the same slot. `primaryAction` is the create
action; a panel that opens gets its own close control (the `action` slot on `Panel`), so the create
button stays a create button.

### Message severity
`window.alert` is gone from the app; every message is a toast with a severity.
- `error`: the action failed (network, validation server-side, permission).
- `warning`: the action was blocked by a prerequisite the user can fix ("Invoice number is mandatory for GST purchases").
- `success`: the action completed ("Dispatch deleted successfully").
- `info`: guidance with no failure ("Print is available on web only").
Never invent a fifth style, and never show several toasts for one action.

## Components to use
- Frame: `Screen` owns the page background, the centred canvas at `Layout.contentMaxWidth` and the
  `header` / `toolbar` / `footer` slots. A screen renders `<Screen header={<PageHeader … />}>` and never
  declares its own `screen` + `innerContainer` pair — that duplication is how two pages stopped lining up.
  `padding="normal"` is for a form; a list manages its own insets and keeps the default `none`.
  A page that scrolls as a whole puts one `ScrollView` **inside** `Screen` (`style={styles.flexFill}`), so
  the canvas still centres the content; the element outside the frame is never a `View`, `ScrollView` or
  `KeyboardAvoidingView` carrying a local `screen` style. `hand-screen-frame` fails the build when one
  reappears.
- Danger: a destructive control is `variant="danger"`, not `variant="primary"` with a red `color`. A
  soft destructive control (`variant="tint"` or `"secondary"`) keeps `color={colors.danger}` because no
  variant expresses it. `danger-tone` counts the first two spellings and is at **0**.
- Search: a search box is named by `accessibilityLabel` (`ListToolbar` takes `searchLabel`, default
  "Search") and the placeholder is the `accessibilityHint`. A placeholder read as a name announces as
  "Search by batch number, edit text", which tells the user nothing about what the field searches;
  `search-input-unnamed` fails the build on one. Form fields are named by their `FormField` label, so the
  rule reads only inputs that carry a `Search…` placeholder and no label of their own.
- Row actions: one visible verb and `RowActionMenu` for the rest. The trigger is a 44-point `⋯` whose
  name says which row it belongs to ("Actions for order #1042"), and the menu is an `AppModal` sheet, so
  it inherits the backdrop, Escape and the focus trap instead of inventing a second overlay. An action
  that closes over a row and cannot run says so in its `hint` and takes `disabled`, rather than
  disappearing.
- Notes: where an action exists but is unavailable, the line is `StatusNote` (icon + muted sentence, no border
  or fill). A `View` styled as a button is inert — it looks like a control that ignored the tap, and
  `inert-button` fails the build on one.
- Dialogs: `AppModal`. It owns the overlay, backdrop dismissal, Escape handling, header, the labelled close
  control and an optional footer (`footer` takes an action array or any node). Sizes: `sm | md | lg | xl | full`.
  The body inset is `bodyPadding`: `normal` (32, matches the footer's horizontal padding so fields and buttons
  share a left edge), `compact` (24 / 16 / 24), `tight` (16) or `none` (default). Pick one; do not write padding
  into `bodyStyle`, which stays for layout that is not inset — `flex: 1` for a body that scrolls itself, `gap`
  for a stack. `toolbar` is a strip that must stay pinned above the scrolling body, and `scrollable={false}` is
  for bodies that manage their own scrolling.
  Full-screen sheets, print previews and forms whose buttons depend on approval rules may still use a raw `Modal`.
- Formatting: `utils/format` is the only place that formats money, quantities, percentages and dates.
  `formatMoney` prints `-₹250.00` (sign before the symbol) with Indian digit grouping and two decimals;
  `formatDate` takes a named style (`numeric`, `day`, `long`, `dateTime`, `time`, ...). Blanks render an em dash,
  never `NaN` or `undefined`. Do not call `toLocaleString`/`toLocaleDateString` in a screen; the conformance
  check fails on it.
  `formatMoney` already carries the symbol, so never prefix it: `₹{formatMoney(x)}` renders `₹₹1,250.00`.
  A bare `₹` in copy — a column header such as `MRP (₹)` or the prefix glyph beside an amount input — is a unit
  label, not a formatted amount, and stays literal.
- Inputs: `AppTextInput` inside `FormField`. Do not import `TextInput` from `react-native` in screens.
- Buttons: `WorkspaceButton` (variants: primary, secondary, ghost). Never hand-build a button from `TouchableOpacity` + icon + text;
  toggle/segmented controls that show a selected state are the only exception. A danger style exists only for `AppModal` footer actions.
- Tabs: `WorkspaceTabs`. Selects: `ResponsiveSelect`. Dates: `CustomDatePicker`.
- A toolbar filter is `FilterDropdown`: trigger, chevron, panel, selected row, raised anchor and the
  optional leading icon. A screen that re-declares `dropdownAnchor`/`dropdownTrigger`/`dropdownPanel`
  /`dropdownItem` has copied the control, and the copy drifts: one panel closes on outside press, the
  next one does not. `hand-filter-menu` counts them.
- A picker that filters as you type is `SearchableSelect`: it owns the input, the panel, the row, the
  selected marker and the empty line. A `TextInput` with a hand-built panel under it re-decides all five,
  and the copies disagree about when they close. `hand-search-panel` counts them; two per-row table
  pickers remain and sit in the baseline, because a table cell is not a form field.
- A selectable chip is `FilterChip`; a row of them is `FilterChipGroup` with `options`, `selectedIds`
  and `onSelect`. One component decides the selected treatment (`tone="solid"` fills, `tone="tint"`
  outlines), the 44-point target, the pill shape and the radio/checkbox role. A local
  `chip`/`chipActive`/`chipTextActive` pair is a copy, and the copies drifted: the same "choose one" row
  filled on four screens, outlined on three, and announced itself as a button everywhere. `hand-chip`
  counts them and reads 0.
  `tone="success"` and `tone="danger"` colour the selected state for a value that carries a verdict, and
  a single option can override the group's tone (`tone` on `FilterChipOption`), which is how the pass/fail
  pair stays green-and-red inside one radio group. A selectable *card* — a title line plus a detail line
  in a bordered box — is not a chip: name it `optionCard`/`optionCardSelected` so the rule does not
  mistake it for one. `ToggleChip` remains the separate two-state switch.
- A text style is a *role*, not a per-screen decoration. `constants/commonStyles.ts` holds one name
  per body (`bodyStrong`, `bodySemibold`, `captionSecondary`, `captionMuted`, `captionPrimary`, …), and
  `useStyles` merges it under every screen sheet. Two consequences: a sheet must not re-declare a common
  style verbatim (the local copy only shadows it), and a second name for an existing body is a defect —
  that is how two screens drift. Two tests fail on either.
- A pressable whose whole content is a word is an action, and an action is `WorkspaceButton`: it owns
  the height, the padding, the disabled state and the busy spinner. A pressable whose content is a row of
  data is a row, and a row stays a `PressableOpacity` — `labelled-action-button` counts the first shape
  and ignores the second. The variants cover the cases that used to be hand-rolled: `secondary` for a
  field-level save, `tint` for an inline action beside a `TextInput`, `danger` for a destructive one.
- An amount is `<Money value={x} />` (`components/Money.tsx`): the symbol, Indian grouping, the sign
  before the symbol and `tabular-nums`, so a column of figures lines up. `compact` is
  `formatMoneyAuto`, `abbreviate` is `formatMoneyCompact`, `tone` colours a ledger delta, and
  `decimals` sets the range. A bare `{formatMoney(x)}` child inherits whatever the parent `Text` uses,
  which is how two columns of the same list ended up with different digit widths; `money-in-jsx`
  counts them. A string prop (`value={formatMoney(x)}` on `InfoRow`, `MetricTile`) is allowed and not
  counted: those components set their own figure style, and `MetricTile` builds its accessibility
  label from the string.
- Figures: `MetricTile` is the only stat card. It fixes the tile's minimum width, height, label case, value
  size, tone and helper line, so a row of numbers lines up across screens. A local `statCard` / `metricCard` /
  `kpiCard` style drifts from it on every one of those, and the `bespoke-stat-card` check counts a bordered
  card by those names. A flat strip of label-and-value with no card (`borderWidth: 0`) is not a stat card and
  does not count: that is a deliberate lighter treatment, not a copy of the tile.
- List rows: `ListRow` from `components/ListRow.tsx` — title, one meta line, optional second meta line,
  leading glyph, trailing status or amount, and one hairline divider that the last row of a group does not
  draw. It fixes the row's height, the divider and the two text roles (`body`, `caption`), so a register
  cannot drift from the row next to it. A row that carries two or three secondary verbs puts them in a
  `RowActionMenu` and keeps one visible action. `hand-row-divider` fails the build on a local style that
  draws its own divider under a row-shaped name, hairline or one pixel — a table body row takes that
  hairline from `DetailRow` instead; a definition list that declares `minHeight`, or a card, header,
  chip, track or bar, is not a list row and keeps its own divider.
  `ListSkeleton` is the matching loading state, so a list keeps its height while it loads. `children` are
  the content under the head: they always show, unless the row is `expandable`, where they wait for the
  chevron.
- Tables: `DetailRow` / `DetailHeaderCell` / `DetailCell` / `DetailText` for a fixed set of columns, and
  `DataTable` when the list scrolls, pages or needs a mobile card. A summary table of six rows inside a
  `Panel` uses the detail primitives directly; the panel supplies the card, the row supplies the rule.
  A table that sits inside a page which already scrolls passes `embedded`: it takes its height from its
  rows and leaves the scrollbar to the page, so one screen never shows two.
- Amount columns are `align: 'right'`. Figures are read down a column, so their right edges line up and
  the header ends on the same edge; `Money` already prints tabular figures, so the digits line up too.
- Empty lists: every list says what is missing. `EmptyState` inside the screen's own card, with the reason
  rather than "No data".

## Colour and type
- Use tokens from `useTheme()` and `constants/theme`; no hex colours in screens. `direct-palette` fails the
  suite on a direct `LightColors.` read, because that pins a surface to the light palette and the dark theme
  never reaches it.
  White text on a primary fill is not a literal: use `colors.onPrimary` (white in the light palette, dark ink
  in the dark palette). Exempt: third-party brand colours and print/PDF HTML templates (these stay black on white).
- Every text node is `AppText` (imported as `Text`). It resolves the bundled face: it clamps a weight
  request to the faces that ship and falls back to Noto for Devanagari on web, neither of which a React
  Native `Text` does. `raw-text` fails the suite on a `<Text>` in a file that never imported `AppText`.
- Compact type scale only (`Typography.*`); do not set ad-hoc font sizes. `raw-font-size` fails the suite on
  any `fontSize` literal outside `constants/theme.ts`. A figure that is the point of the
  surface (a KPI tile) uses `Typography.metric`; `ad-hoc-metric-size` fails the suite on a `fontSize` of 24
  or more outside `constants/theme.ts`.

## Known exceptions (tracked, not hidden)
- Every rule reads zero, and `tests/ui-conformance-baseline.json` is empty. A new deviation fails the
  suite on the pull request that introduces it instead of joining a list.
- Six hand-built dividers remain, and none of them is a table body row. Each is allowed by number in
  `PRIMITIVE_ALLOWANCE` in `scripts/ui-conformance.cjs`, because the rule cannot tell a row from a card:
  - `purchaseStyles.itemRow` — an editable data-entry grid: zebra stripes, two dropdowns with their own
    stacking order, a per-row background. `DetailRow` supplies one background and one hairline, which
    would flatten the stripes. Retired by a `DataTable` with a row renderer.
  - `sharedStyles.rmRowDivider` — the raw-material grid, where each row is a rounded, tinted block inside
    a padded outer row. `DetailRow` centres its children, so the block would stop filling the row.
    Retired by `DataTable`.
  - `campaignStyles.detailRow` — a label/value definition line with no header row.
  - `customerStyles.cdTimelineBody` — a timeline entry under its own rail.
  - `rbacStyles.userRow` — a directory card with an avatar column that wraps to two columns on desktop.
  - `purchaseStyles.rowGstDropdownItem` — a picker option, not a row.
- Six sheets used to draw their own table hairline and now render `DetailRow`: `accountingStyles.lineRow`
  (six screens), `inventoryStyles.ledgerBodyRow`, `purchaseStyles.detailTableRow`, `rbacStyles.tableRow`,
  and `customerStyles.ledgerRow` / `vendorStyles.ledgerRow`, whose opening and closing bands moved to
  `ledgerSummaryBand` so the body rows could hand their hairline over. `ageingStyles.allocRow` lost its
  divider instead: it is a tinted card with a margin and a radius, so the hairline was a third separator
  on a block that already had two.
- Three files still use a raw `Modal`: the customer and vendor full-screen sheets (three each) and the product
  editor. These are page-level surfaces with their own breadcrumb header, not dialogs, so `AppModal` would
  regress them; the seven deviations sit in `tests/ui-conformance-baseline.json` and may only go down.
- Everything else uses `AppModal`: contacts, campaigns, quotations, payments, medical reps, profile (manufacturing
  unit, MFA setup and disable), the four inventory stock dialogs plus purchase-cost, the manufacturing stage
  sheet and the BMR report, the finished-product QC sheet, the manufacturing dialogs (BOM, CoA, LaunchBatch,
  Pharmacopoeia, QC sign-off, Raw material, Stock trace), the orders detail/edit dialogs, the quality-approval
  dialogs (`grn` four, `incoming-qc` three), the purchase-requisition dialogs, the compliance dialogs (category
  panel, machine registration, calibration certificate, deviation CAPA) and both invoice screens (sale: detail,
  challan notice, edit; purchase: detail, edit).
- `colors.purple` appears once outside the theme, at
  `features/dashboard/DashboardMarketingAnalyticsTab.tsx:29`, and it stays: it is the
  accent for the email channel in a per-platform marketing chart, which is exactly the
  chart-series job the token is documented for. The `second-accent` rule counts it as
  **1** and `tests/ui-conformance-baseline.json` records that file. It is not fixed by
  moving the colour into `PLATFORM_ACCENT`, because that map holds fixed third-party
  brand hexes that are identical in both themes, and `#6B5A7E` (light) against a dark
  canvas is the only one of the two values that reads; a static hex would break the
  dark theme. Any second site fails the rule.
- A tinted surface is down from 158 to **0**. A state is a pill, an icon or a border: the fill became
  `colors.bg.secondary` and the tone moved onto a one-pixel border, which is the same signal in both themes
  and no longer asks the reader to decode a wash. The last one, the highlight on a row with unsaved edits in
  `app/pricing/index.tsx`, turned out to have a slot after all: the page renders its own column cells, so an
  `Unsaved` pill sits next to the category and size pills in the product cell, and the row wash is gone. A
  coloured left bar would still be forbidden by `accent-bar`. Zebra striping was not a state wash and did not
  disappear with the rest — those rows now use the flat `colors.bg.primary` token.
- The scale is nine roles. `eyebrow` was `caption` plus 0.1 of tracking — invisible at 11 points, and a
  second name for one body. It is gone; a surface that wants the uppercase label treatment says so in its
  own style (`textTransform: 'uppercase'` plus tracking), which is where `TableHeader` keeps it. The
  scale test now fails on any two roles that render identically.
- `bodyStrong` and `captionStrong` are the two emphasised roles (Inter 600, same size and line height as
  the role they emphasise). Emphasis was previously a `...Semibold` spread over whatever body the screen
  happened to be using, which is how two screens end up bolding the same sentence at different sizes.
  A text role is composed with the role that carries it; `{ ...Typography.h3, ...Semibold }` — a heading
  at 600 rather than the role's 700 — remains allowed and counted, because that is a per-heading house
  decision rather than an emphasis pattern.
- A column-label row is `TableHeader`, and it now carries the two things that kept a screen building its own:
  a per-column inset (`columnStyle`) and sorting (`onPress` with `sortDirection`, rendered as a pressable label
  with the arrow). The MRP plan, the RBAC permission matrix and both accounting tables pass row chrome and
  per-column widths into it; `DataTable` marks a column `sortable` and takes `sortField`, `sortDirection` and
  `onSort`, which retired the audit log's `renderTableHeader`. `hand-table-chrome` now also catches the shape —
  a `<View style={styles.*tableHead*}>` wrapping two or more `<Text>` — so the next hand-built header fails on
  the commit that adds it. A label strip over a form's inputs is not a table header: it is `columnLabelRow`,
  with no background rule and no column widths, because the inputs beneath it own the geometry.
- The type scale is two weights. Manrope 700 carries the display roles; Inter 500 carries every text role,
  including `caption`, which used to be 600. Hierarchy comes from size, colour and
  letter-spacing, so an 11-point label no longer outranks the 14-point sentence beneath it.
- Colour with transparency goes through `withAlpha(colour, alpha)`, never `colour + '20'`. The suffix trick
  works only while every token is six-digit hex; one `rgba()` token turns it into an invalid colour that fails
  silently at runtime. `alpha-concat` is at zero.
- Every padding, margin and gap value comes from `Spacing`, which is eight steps on a 4-point grid:
  `xs` 4, `sm` 8, `md` 12, `lg` 16, `xl` 24, `xxl` 32, `xxxl` 48, `huge` 64. Fifteen steps named by feel
  (`tight`, `snug`, `airy`, `comfortable`, `wide`) made every screen a fresh decision; eight sizes end that.
  `off-scale-spacing` counts literals above 6px that fall outside the scale, and it is at zero: pick a step, or
  change the scale, but do not type a number. Print CSS lengths (`gap: 12px`, `margin: 10mm` in a template) are
  not spacing and are not counted.
- The scale is a ladder, not a licence: two of its steps carry the vertical rhythm. A row in a table or list is
  `md` (12); the gap between page sections is `xl` (24). `row-density-drift` counts a row whose `paddingVertical`
  is anything else, and it is at zero across the 30 row styles that carry one — the ledger lines, the purchase
  item rows, the MRP rows, the RBAC matrix rows and the audit rows all sat at 4, 8 or 16 and now sit at 12.
  Three exemptions, each stated at the definition rather than inferred from the value: a row that is
  deliberately tighter says so in its name (`compactRow`, `compactEventRow`, `compactCockpitLine`); a row that
  declares a `minHeight` is already sized, so its padding is decoration; and a name that says it is not a list
  row (`*MetaRow`, `*SummaryRow`, `*FooterRow`, `*Cell`, `*Banner`, `*Chip`, `*GridItem`) is left alone, because
  12 there loosens a definition list rather than aligning it. Printed forms (`bmrReportStyles`, `coaStyles`)
  are skipped: the page sets their rhythm.
- `bespoke-stat-card` is at **0**: no module keeps a bordered figure card of its own. The last five families
  went in one pass — the trial balance, the balance sheet and the GST books shared `statCard` in
  `accountingStyles`, the payments screen and the credit-notes screen each had their own, and the raw-materials
  tab had `rmStatTile` with two width variants. The count reached zero rather than a baseline, so the rule has
  nothing to allow: a new local card fails on the first commit.
  The check counts a base key only. `statCardPrimary` is the same family as `statCard`, `statusCard` is a
  different thing entirely, and `metricDictionaryCard` is a dictionary — all three are asserted to zero in
  `tests/uiConformance.test.cjs` so the matcher cannot quietly widen.
- A style key is named after what it is, not after the properties it sets. `logoBadge` reads at the call site;
  `cardWidth140Height140BorderRadius70BackgroundColorCardCenterCenterMarginBottomLgBorderWidth3BorderColorRgba255`
  does not, and two screens that concatenate the same tokens still disagree about the margin. `concatenated-style-name`
  counts a key with three or more capitalised tokens, two of them layout words (`Top`, `Row`, `Gap`, `Padding`,
  `Xs`, `Lg`, `Wide`…), and it is at **0**: the 43 that were left were renamed to intent in one pass
  (`paddingHorizontalLgPaddingTopMd` → `definitionsSection`, `rowGapTightMarginTopXxs` → `planPriceRow`) and
  seven more were unused and deleted. A single qualifier — `sectionTitleSpaced` — is still a name, so one layout
  token is allowed.
- No screen may grow past 600 lines; `screen-too-long` is at **0** and the largest file is 576. Split one screen per
  change rather than editing a monolith in place; the compiler and `npm test` are the only safety net, so do not
  batch them.

Converting a dialog is mechanical: keep the body, move the title to `title`, the header subtitle to `subtitle`,
the footer buttons to `footer`, and delete the local `modalOverlay`/`modalContent`/`modalHeader` markup
together with the now-unused styles. Form dialogs use `keyboardAvoiding` and `size="full"`; page-sheet
breadcrumbs are dropped because the header's close control is the way back, and the module's list is one screen
behind it.

## Modern visual direction

- Standard interactive controls, standard buttons, inputs, table rows that are actionable, and pagination controls should provide at least a 44px touch target; small utility icon controls must use an equivalent hit area or explicit hitSlop.
- A control that shows only an icon carries an `accessibilityLabel` and an `accessibilityRole`, because the icon
  is the whole of what a screen reader has to announce. A toggle or checkbox also carries `accessibilityState`.
  The `icon-button-unlabelled` rule counts one without a name; a container that only swallows a tap (a
  backdrop, a popover body) is not a control and is not counted.

- Light mode uses a neutral, low-contrast slate canvas with white content surfaces; dark mode uses layered charcoal/slate surfaces. Brand colour is reserved for primary actions, active navigation and selected states.
- Use semantic tokens for success, warning, danger and information; do not use status colours as decorative card borders.
- One primary action per view: the `primary` variant marks what the screen exists to do. A second action that
  also matters is `secondary`, so a reader scanning the page finds one obvious next step. This is guidance, not
  a check — a screen that renders its buttons per row or per tab branch cannot be counted by a regex without
  inventing violations.
- Prefer restrained one-pixel separators and consistent shared radii over heavy shadows, nested borders or decorative card chrome.
- One surface is one border. Do not stack a shadow and a border, do not nest a card in a card, and do not add an
  accent bar to a row that already carries a tint — pick the signal, not both. Alpha borders (`colors.border + '30'`)
  count as a second border colour and are not allowed.
- Repeated actions share one button base plus tone variants (`rmActionBtn` + `rmActionPrimary|Success|Danger|Disabled`)
  rather than four near-identical literals; the tint says what the action does, the shape says it is the same control.
- An empty result is `EmptyState`, never a bare line of text: one icon, one sentence, one action. When the
  state has a resolving action — create the first record, or clear the search that hid the rows — pass it as
  `actionLabel`/`onAction` instead of leaving the reader to find the control that already exists.
- Keep spacing compact but preserve readable line height, 44-point interactive targets, keyboard focus and accessible labels.
- Dialogs own the keyboard: `AppModal` focuses the first control, wraps Tab and Shift+Tab inside the panel, closes on
  Escape and returns focus to the trigger. `FormField` links the label, description and error to the input and
  announces the error politely.
- Dashboard and list workspaces should expose the most actionable information first. Do not remove metrics, data, actions or workflow controls solely to make a page look sparse.
- Shared visual changes must be checked in both light and dark themes and at desktop, tablet and mobile widths.
- Motion is state, not decoration. There are two durations — `Motion.fast` (160ms) for a state that changes
  under the pointer, `Motion.base` (240ms) for a surface that arrives — and nothing in between. Animate
  `opacity` and `transform` only, on the UI thread, so the change never waits on a JS frame.
- Every animation honours the operating system. `useReducedMotion` (Reanimated) or
  `useReducedMotionPreference` (React Native `Animated`) must be read in the same file, and the reduced path
  is no animation, not a shorter one. The `motion-without-reduced-motion` rule counts a file that animates
  without reading either.
- Do not animate a virtualised row. A `FlatList` row mounts again as the reader scrolls back, so a per-row
  entrance replays on every pass. Animate the surface that holds the list, or the state change that
  replaced its contents.

## The visual refresh (W18), and what it changed

The direction above was already written down; the tokens did not match it. The canvas was warm
paper (`#FAF9F7`) with warm borders, which reads as beige next to a white card and makes the brand
accent the second warmest thing on the page. This pass moved the palette onto the neutral slate the
standard already asked for, and left the accent as the only warm colour.

What changed, all of it in shared tokens and primitives, so every screen inherits it:

- **Canvas and ink.** Light: canvas `#F6F6F7`, card `#FFFFFF`, hairline `#E3E3E7`, ink `#18181B` /
  `#52525B` / `#6B6B73`. Dark: `#0F1113` / `#1B1F23` / `rgba(255,255,255,0.10)`. The brand accent is
  `#9E3B2C` in light and `#E87C6B` in dark; status tones moved to their accessible equivalents
  (`#1F7A4D`, `#96650F`, `#B42318`, `#2F5D8A`). `tests/themeContrast.test.cjs` holds every text role
  at WCAG AA against both surfaces and caught `text.muted` at `#71717A` on the first attempt, which
  is why it is `#6B6B73`.
- **Radius.** `sm 8`, `md 14`, `pill`. At the sizes this app uses, a 12-point corner on a 124-point
  tile reads as a rectangle with rounded ends. The `radius-literal` allow-list moved with the tokens.
- **Type.** Display and heading roles carry slightly tighter tracking (`-0.4` on `display` and `h1`,
  `-0.2` on `h2`); `metric` is 34/40 with `-0.8`, so a KPI figure is the one focal point in its tile.
  Body and caption sizes are unchanged — dense tables are where the app is read.
- **MetricTile** is 124 tall with a 16-point inset and a 28-point icon chip. The label keeps its
  uppercase treatment at `0.6` tracking.
- **Panel** insets at 24 (it was 20, which was the only 20 in the app).
- **StatusPill** is a capsule with a hairline border instead of a 6%-alpha tint of its own tone. The
  colour still lives in the dot and the label; the border stopped being a second, invisible signal.
- **Navigation.** An active item is a raised card with a hairline, in both the dashboard slot and the
  section list. It used to be an accent wash that also shifted the label 3px sideways, which made the
  column twitch as the cursor moved down it. The accent stays on the icon and on the active tab
  underline.
- **Buttons.** `secondary` sits on the card tone with a hairline rather than on a filled grey, so a
  row of actions reads as one weight instead of two.
- **Tables.** Column titles are uppercase caption-size labels in `text.muted` with `0.6` tracking, in
  a slightly taller header row. Data rows carry the ink; the header stops competing with them.

Checked in both themes at desktop width, light and dark, on the dashboard and the inventory list.
`npm test`, `tsc --noEmit` and `npm run lint` are clean, and the conformance baseline did not move:
every rule above is still at zero.

## Figures come in two tiers

A dashboard that gives six numbers the same size and the same card has not ranked them; it has asked
the reader to. `MetricTile` therefore takes `quiet`:

- **Lead tiles** (default) carry a 34-point figure and a 124-point card. Use them for the two or
  three numbers that answer the question the screen exists for — on the dashboard, what we sold, what
  we collected, and what we are still owed.
- **Quiet tiles** (`quiet`) carry a 20-point figure in a 96-point card with a smaller icon chip. Use
  them for supporting figures that belong on the same surface but not at the same volume — vendor
  payments, payables, order counts.

The two rows share columns, so the difference reads as rank rather than as two different components.
Three lead figures is the ceiling: a fourth starts the wall again.

The period selector belongs to the figures it scopes, so it sits in a section header beside them
("Sales & payments this period"), not as a loose row of chips above them. And a panel subtitle
describes the data, never the layout — "Secondary signals kept compact so the dashboard stays easy to
scan" is a note to the designer, not to the reader.

## The brand has a field, not just an accent

`primary` is an accent: it is sized for a button, a link, an icon. Used as a full-bleed panel it
glares — and in the dark theme the accent is deliberately light so it can be read on near-black, so a
wall of it is the brightest thing in the product.

The login art panel therefore uses `brandSurface` (a deeper tone in both themes) with `onBrand` as its
only ink. Both pairs are held to WCAG AA by `tests/themeContrast.test.cjs`, and a second test fails if
the panel goes back to `colors.primary`. Any future full-bleed brand block uses the same pair.

## A panel is the card

A bordered tile inside a bordered panel is a card in a card: two frames around one number, and the
inner frame adds nothing. `MetricTile` therefore has three states.

| Where | State | Looks like |
|---|---|---|
| Page level, answering the screen's question | default | 34pt figure, tall bordered card |
| Page level, supporting the answer | `quiet` | 20pt figure, short bordered card |
| Inside a `Panel` | `quiet flat` | 20pt figure, no border, no fill — the panel is the card |

The figure scale has exactly two sizes, 34 and 20. A third size for "smaller numbers" is how a
dashboard ends up with three ranks nobody can name.

Two more rules follow from the same idea. A filter belongs to a heading — if a chip row has a label
like "Performance Window:" in front of it, the label is a section header and the chips go on its right
(`sectionHeaderRow` + `periodTitle`). And a row of figures inside a panel is a set of facets of one
thing, so they carry no rank; the panel's title carries it.

## Where the interface stands, measured

A direction nobody measures is a mood. These numbers come from the checks that run on every
pull request, not from an impression:

| Measure | Command | Result (2026-12-21) |
|---|---|---|
| Conformance rules with a deviation | `node admin-crm/scripts/ui-conformance.cjs` | 0 of 61; the six remaining dividers are allowed one by one in the known exceptions above |
| Literal font sizes outside the type scale | `grep -rn 'fontSize: *[0-9]' admin-crm/{app,components,features}` | 0 |
| Off-scale spacing, radius or shadow literals | the same script | 0 |
| Screens with a skeleton instead of a spinner | `grep -rln 'Skeleton' admin-crm/{app,features}` | 27 files; the branded loader appears only in `app/_layout.tsx` |
| Icon-only controls without a name | the same script | 0 |
| Modal that owns the keyboard (focus, Escape, Tab trap) | `components/AppModal.tsx` | every dialog, because no screen may use a raw `Modal` |
| Theme and density toggles | `components/Sidebar.tsx` | both, persisted |
| Reduced motion | `utils/useReducedMotionPreference.ts` | `matchMedia` on web, `AccessibilityInfo` on native |

That is why the answer to "make it more modern" is not a restyle. The vocabulary — neutral
canvas, one accent, three radii, two motion steps, no shadow on a card — is already the
minimal one, and it is enforced by rules rather than by habit.

## The changes still worth making, in order

1. **Retire the 13 hand-drawn row dividers.** They are the last baselined deviation:
   `features/invoices/purchase/purchaseStyles.ts` (3), `features/parties/customers/customerStyles.ts`
   and `screens/integrated/rbac/rbacStyles.ts` (2 each), and one each in accounting, ageing,
   campaigns, inventories, manufacturing and vendors. Each is a `borderBottomWidth` a shared
   list row already draws, so removing them is a deletion, not a redesign — and the baseline
   can then be emptied and the rule turned from a ratchet into a gate.
2. **Give the two bootstrap-only spinner uses a skeleton.** `app/_layout.tsx` uses the branded
   loader for the first paint, which is right, and for the workspace load after sign-in, which
   is a data wait: a skeleton there would remove the only place the app still says "waiting"
   instead of "here is the shape of what is coming".
3. **A real 404.** Done in this workstream: `app/+not-found.tsx` plus `screens/NotFoundScreen.tsx`.
   Before it, an unknown URL rendered expo-router's development page, and a static export shipped
   that page to production.
4. **Decide the table density question once.** The app ships a density toggle; the default is
   comfortable. Nothing measures whether the dense setting is actually used. If nobody uses it,
   remove it — a control that changes nothing for anybody is furniture.
5. **Nothing else.** No gradients, no second accent, no shadows on cards, no decorative status
   borders, no illustrations. Every one of those is already a rule, and adding one would cost
   more than it returns.

## Adding a screen, in order

1. `app/<domain>/index.tsx` is a lazy wrapper; the screen lives in `screens/` or `features/<domain>/`.
2. Compose with `Screen`, `PageHeader`, `Panel`, `ListRow`, `EmptyState`, `WorkspaceButton`, `AppModal`.
   A raw `Modal`, `Text`, `TextInput` or `Alert` is a conformance failure, not a style preference.
3. Loading is a `Skeleton` shaped like the content. Empty is `EmptyState` with one action. A failed
   load is `InlineAlert` with `onRetry`. A screen with none of the three is unfinished.
4. Money goes through `Money`, dates through `formatDate`, counts through `NumericText`.
5. Run `npm run typecheck`, `npm run lint`, `npm test` and `node scripts/ui-conformance.cjs`
   before opening the pull request. The last one prints a count per rule; a non-zero count that
   is not in `tests/ui-conformance-baseline.json` fails the suite.

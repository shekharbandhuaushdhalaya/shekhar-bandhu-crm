# UI standards (admin app)

One way to build each part of a screen, and one place to put it. These rules describe how the
app already works at its best; `admin-crm/scripts/ui-conformance.cjs` enforces them so new work
cannot drift. Roadmap reference: Phase 2, "Remove duplicated UI patterns".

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

### Message severity
`window.alert` is gone from the app; every message is a toast with a severity.
- `error`: the action failed (network, validation server-side, permission).
- `warning`: the action was blocked by a prerequisite the user can fix ("Invoice number is mandatory for GST purchases").
- `success`: the action completed ("Dispatch deleted successfully").
- `info`: guidance with no failure ("Print is available on web only").
Never invent a fifth style, and never show several toasts for one action.

## Components to use
- Dialogs: `AppModal`. It owns the overlay, backdrop dismissal, Escape handling, header, the labelled close
  control and an optional footer (`footer` takes an action array or any node). Sizes: `sm | md | lg | xl | full`.
  Use `bodyStyle` when the body needs its own padding, `toolbar` for a tab strip that must stay pinned above the
  scrolling body, and `scrollable={false}` for bodies that manage their own scrolling.
  Full-screen sheets, print previews and forms whose buttons depend on approval rules may still use a raw `Modal`.
- Formatting: `utils/format` is the only place that formats money, quantities, percentages and dates.
  `formatMoney` prints `-₹250.00` (sign before the symbol) with Indian digit grouping and two decimals;
  `formatDate` takes a named style (`numeric`, `day`, `long`, `dateTime`, `time`, ...). Blanks render an em dash,
  never `NaN` or `undefined`. Do not call `toLocaleString`/`toLocaleDateString` in a screen; the conformance
  check fails on it.
- Inputs: `AppTextInput` inside `FormField`. Do not import `TextInput` from `react-native` in screens.
- Buttons: `WorkspaceButton` (variants: primary, secondary, ghost). Never hand-build a button from `TouchableOpacity` + icon + text;
  toggle/segmented controls that show a selected state are the only exception. A danger style exists only for `AppModal` footer actions.
- Tabs: `WorkspaceTabs`. Selects: `ResponsiveSelect`. Dates: `CustomDatePicker`.

## Colour and type
- Use tokens from `useTheme()` and `constants/theme`; no hex colours in screens.
  White text on a primary fill is not a literal: use `colors.onPrimary` (white in the light palette, dark ink
  in the dark palette). Exempt: third-party brand colours and print/PDF HTML templates (these stay black on white).
- Compact type scale only (`Typography.*`); do not set ad-hoc font sizes.

## Known exceptions (tracked, not hidden)
- Large full-screen sheets (products, customers, vendors) and the BMR print preview still use a raw `Modal`.
  30 raw-dialog deviations remain in `tests/ui-conformance-baseline.json` and may only go down; the
  manufacturing dialogs (BOM, CoA, LaunchBatch, Pharmacopoeia, QC sign-off, Raw material, Stock trace), the
  orders detail/edit dialogs, the quality-approval dialogs (`grn` four, `incoming-qc` three), the
  purchase-requisition dialogs, the compliance dialogs (category panel, machine registration, calibration
  certificate, deviation CAPA) and both invoice screens (sale: detail, challan notice, edit; purchase: detail,
  edit) are converted.
- Twelve screens are over 1200 lines; `screen-too-long` records them so the number cannot grow. Split one screen
  per change, starting with the largest (`inventories`, `medicalreps`, `manufacturing`), rather than editing the
  monolith in place.

Converting a dialog is mechanical: keep the body, move the title to `title`, the header subtitle to `subtitle`,
the footer buttons to `footer`, and delete the local `modalOverlay`/`modalContent`/`modalHeader` markup
together with the now-unused styles. Form dialogs use `keyboardAvoiding` and `size="full"`; page-sheet
breadcrumbs are dropped because the header's close control is the way back, and the module's list is one screen
behind it.

## Accessibility
- Icon-only controls carry `accessibilityLabel` (and `accessibilityRole="button"`). The label names the action,
  not the glyph: `Close`, `Delete`, `Edit`, `More actions`. Controls with visible text do not need a label.
- `AppModal` labels its own close control; a converted dialog inherits that for free.

## How it is enforced
`tests/uiConformance.test.cjs` compares each screen with `tests/ui-conformance-baseline.json`.
Rules: `raw-modal`, `raw-textinput`, `hand-label`, `bare-alert`, `alert-alert`, `inline-locale-format`,
`hand-tabs`, `own-status-badge`, `hand-built-add-button`, `hard-coded-colour`, `screen-too-long`,
`unlabelled-icon-control`, `stray-console-log`.

## Failure reporting
A failed lookup that the user can work around (PIN to city/state, IFSC to bank branch) still reports through
`useToast` at `warning`, because a silent `console.log` leaves the user staring at an empty field. Failures the
user cannot work around use `error`.
- A **new** deviation fails the test with a message saying which shared component to use.
- Fixing a deviation lowers the count: run `node scripts/ui-conformance.cjs --update` to shrink the baseline
  (the test also fails if a fixed item is left in the baseline, so it can only ever go down).


## Modern visual direction

- Standard interactive controls, standard buttons, inputs, table rows that are actionable, and pagination controls should provide at least a 44px touch target; small utility icon controls must use an equivalent hit area or explicit hitSlop.

- Light mode uses a neutral, low-contrast slate canvas with white content surfaces; dark mode uses layered charcoal/slate surfaces. Brand colour is reserved for primary actions, active navigation and selected states.
- Use semantic tokens for success, warning, danger and information; do not use status colours as decorative card borders.
- Prefer restrained one-pixel separators and consistent shared radii over heavy shadows, nested borders or decorative card chrome.
- Keep spacing compact but preserve readable line height, 44-point interactive targets, keyboard focus and accessible labels.
- Dashboard and list workspaces should expose the most actionable information first. Do not remove metrics, data, actions or workflow controls solely to make a page look sparse.
- Shared visual changes must be checked in both light and dark themes and at desktop, tablet and mobile widths.

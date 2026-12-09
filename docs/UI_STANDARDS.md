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
| Success / error message | toast | `useToast` (not `Alert.alert`) |

## Components to use
- Dialogs: `AppModal`. Full-screen sheets for very large forms are the only reason to use a raw `Modal`.
- Inputs: `AppTextInput` inside `FormField`. Do not import `TextInput` from `react-native` in screens.
- Buttons: `WorkspaceButton` (variants: primary, secondary, ghost). Never hand-build a button from `TouchableOpacity` + icon + text;
  toggle/segmented controls that show a selected state are the only exception. A danger style exists only for `AppModal` footer actions.
- Tabs: `WorkspaceTabs`. Selects: `ResponsiveSelect`. Dates: `CustomDatePicker`.

## Colour and type
- Use tokens from `useTheme()` and `constants/theme`; no hex colours in screens.
  Exempt: white/black text on coloured buttons, third-party brand colours, and print/PDF HTML templates
  (these must stay black on white).
- Compact type scale only (`Typography.*`); do not set ad-hoc font sizes.

## Known exceptions (tracked, not hidden)
- Quality-approval forms (`grn`, `incoming-qc`, QC sign-off) are intentionally not yet migrated; they need
  a reviewed, hand-made conversion because their buttons depend on approval rules.
- Large full-screen sheets (invoices, products, customers, vendors) still use a raw `Modal`.

## How it is enforced
`tests/uiConformance.test.cjs` compares each screen with `tests/ui-conformance-baseline.json`.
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

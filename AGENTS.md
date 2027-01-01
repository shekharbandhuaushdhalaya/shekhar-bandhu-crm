# Working notes for agents

Two apps: `admin-crm/` (Expo / React Native, shipped as web) and `server/` (Express + Mongoose 9).

## Commands
- Frontend typecheck: `cd admin-crm && npx tsc --noEmit`
- Frontend tests: `cd admin-crm && node scripts/test-frontend.cjs` (compiles the files it needs into `.test-dist/`; do not `require` those files directly without a build)
- Frontend web bundle: `cd admin-crm && npx expo export --platform web`
- UI conformance: `cd admin-crm && node scripts/ui-conformance.cjs` (`--update` rewrites `tests/ui-conformance-baseline.json`; the counts are a ratchet and may only go down). It reads `app/`, `features/`, `screens/` and `components/` — the shared components were outside the scan until 2026-12-10, so an all-zero reading before that said nothing about them.
- Server tests: `cd server && npx jest <path>` for a single suite, `npx jest --forceExit` for all

## Gotchas
- The suites that start `mongodb-memory-server` (the `mr*` ones, `*integration`, `challanConcurrency`) need a Mongo binary. `MONGOMS_SYSTEM_BINARY=/workspace/.qa/mongodb-linux-x86_64-debian12-7.0.14/bin/mongod` uses the unpacked one and is the form that works here; `MONGOMS_DOWNLOAD_DIR` alone still fails with `MongoServerSelectionError: Missing required sub-document 'driver'` when the cached download is a build that rejects that option. With the system binary all 466 suites pass (~200s).
- A test fixture dated with a literal expires with it. Two suites broke on 2027-01-01 with no
  code change: `dashboardFinancialsParity`'s route test asserted a quarterly revenue the fixture
  no longer held on the first day of a quarter (compare the route against `revenueFor` with the
  real clock; the fixture-dated parity test is the one that pins the number), and
  `mrSampleExpiryRecallEligibility` compared a `2027-01-01` expiry against `$gte: new Date()`.
  Date a fixture from `Date.now()`; a literal is safe only when the suite also pins the clock it
  is measured against.
- The e2e gate reads *this* month — the dashboard's revenue and collections tiles and the sales
  list all open on it — so `run-local` reseeds with `--force` and `demoDataset` fills calendar
  months rather than 30-day steps from the seed day. A dataset seeded in an earlier month made
  `npm run e2e` fail on the calendar; `demoDataset.test.js` holds it on the first of a month.
- Mongoose 9: `schema._indexes` is an array of `[fields, options]`, so `schema.removeIndex('name_1')` silently does nothing. Pass the field spec (`schema.removeIndex({ a: 1 })`). Inline `unique: true` is synthesised from the path and is only retired by clearing `schema.path(name)._index`.
- `utils/tenantPlugin.js` rewrites unique indexes to `firmId + fields`; `__tests__/tenantIndexScope.test.js` fails if a global unique business index reappears.
- All money/date formatting goes through `admin-crm/utils/format.ts`; a `toLocale*` call in a screen fails the conformance test.
- UI conventions (page anatomy, dialogs, toasts, tokens) are in `docs/UI_STANDARDS.md`. Read it before touching a screen's chrome.
- Table body text is `Typography.body` at 14/21 — there is one body role, and `tests/typographyScale.test.cjs` fails if a second name, a size one point away, or a role that renders identically to another reappears (`eyebrow` was `caption` with 0.1 of tracking; it is gone). A fixed column therefore needs ~130 for a date, ~140 for money, ~160 for a batch number; anything else belongs in a `flex` column. Sizing a numeric column to 13-point text truncates the last digits, and a clipped amount is worse than a wrapped name.
- A table's column labels come from `components/TableHeader.tsx`; `DataTable` and `TraceTable` both render it, so a header change lands once. The row's padding and rule go in `style`, the label treatment in `textStyle`, and the cell inset in `cellStyle` — a table whose rows carry no inset passes `cellStyle={{ paddingHorizontal: 0 }}` or its header drifts a few pixels off its columns. `DataTable embedded` sizes to its content, so the parent page owns the scrolling; on web that means `flex-basis: auto`, never `flex: 0`, which collapses the table to nothing.
- A rule's `skip` predicate was declared by three rules and never called: `measure()` only consulted `extensions`. It is read once, before `count`, so a rule that names an exempt file now honours it.
- `PRIMITIVE_ALLOWANCE` in `scripts/ui-conformance.cjs` is how a component that *is* the thing a rule forbids stays clean: `AppModal` owns one `<Modal>`, `AppTextInput` owns two `<TextInput>`, `ResponsiveSelect` owns the `<select>`. The allowance is per file and per rule, so a second raw control in the same file still trips. Adding an entry means the file *is* the component the rule points at; parking a deviation there is what the ratchet exists to prevent.
- Printing has one writer. A surface builds HTML with `buildPrintDocument` and hands it to `openPrintDocument(html)`; a surface that must open its window inside the tap gesture (to beat the pop-up blocker) passes that window to `renderPrintDocument(win, html)` instead. `renderPrintDocument` is the only code that may call `document.write`, because it is also what waits for the images and calls `print()` — a surface that writes its own HTML gets a tab and no dialog. `tests/printTheme.test.cjs` enforces this.
- A row in a table or list is `Spacing.md` (12) tall; `row-density-drift` counts any other value on a style whose name says `row|item|line|entry|tile`. It read zero for two passes while 30 row styles sat at 4, 8 or 16, because its first version parsed sheets with the two-space pattern above. Exempt: a name carrying `compact|dense|grid|matrix|chip|pill|badge|banner|control|button|empty|meta|info|summary|stats|footer|cell|preview|error`, a row that declares `minHeight` (already sized), and the printed forms (`bmrReportStyles`, `coaStyles`).
- `ui-conformance.cjs` fails any screen over 600 lines and scores 1,000 as a second point. The one-off extraction scripts that used to automate the split (`extract-step`, `wire-props`, `extract-hook`, `prune-imports`) are gone; split by hand. Two traps they used to absorb: type a setter as `(value: T) => void` only when the JSX never calls it with an updater — otherwise widen to `Dispatch<SetStateAction<T>>` — and check any prop whose name collides with a DOM global (`name`, `title`, `status`), which silently resolves to the global instead of erroring.

## Known drift (audited 2026-12-10)
- `Customer.tradeCategory` is derived from `partySubType` by a `pre('validate')` hook (`utils/partyTaxonomy.js`) and must not be set by callers; `npm run migrate:trade-categories` backfills documents written before that hook existed.
- `validate()` returns `code: 'VALIDATION_ERROR'`; hand-rolled 400s mostly return only `error`. No screen branches on `code` yet, so add one where a screen needs it rather than backfilling ~180 handlers.
- Web auth: the access token is an in-memory Map entry (`utils/storage.ts`); the refresh token is an httpOnly `sb_rt` cookie scoped to `/api/auth` (`server/utils/refreshCookie.js`), set on login, MFA verify and rotation. Boot trades the cookie for an access token and rebuilds the profile from `/auth/me`. Native keeps the body token in AsyncStorage. Never write the refresh token to web storage.
- Page content uses `Layout.contentMaxWidth` (1440) from `constants/theme`; the dashboard is the only full-bleed screen.
- Pagination is consistently bounded (`limit` 1..100, or 1..500 for batch productions); `?limit=` is not an unbounded lever anywhere I checked.
- Zod 4 `.partial()` still materialises `.default()` values, so a `PUT` that re-parses `req.body` with `schema.partial()` overwrites every omitted field with its default. `validate()` already strips unsupplied keys; handlers must then apply only those keys (`Object.fromEntries(Object.entries(parsed.data).filter(([k]) => supplied.has(k)))`, as `routes/inventory/products.js` does). Fixed in customers, vendors, warehouses, complaints and medicalReps; `__tests__/partialUpdateFieldPreservation.test.js` guards it.

## Web tab shell

`app/_layout.tsx` calls `enableScreens(true)` at module scope. Off native,
`react-native-screens` reports `screensEnabled()` as false, so the tabs'
`MaybeScreen` falls back to a plain `View` and parks every blurred scene at
`zIndex: -1` **without** hiding it. Scenes are centred 1440px canvases, so the
previous page stays painted at both edges and its header text bleeds into the
active one. Do not remove the call; with it the web shim sets `display: none`
on blurred scenes while keeping them mounted, which is what `freezeOnBlur`
assumes.

## UI consistency

`components/FilterChip.tsx` is the only chip. Its default tone is `tint`, so
filled red stays reserved for the one primary action of a screen; pass
`tone="solid"` only where a chip really is the action. `WorkspacePrimitives`
re-exports it — it used to carry a second implementation that drifted.

`utils/focusRing.ts` exposes `focusRingVisible()`: buttons draw the ring only
when the last input was the keyboard, so a mouse click no longer leaves a 2px
red outline on the thing you pressed. Text fields keep theirs on click.

A list screen owns exactly one empty state, and it belongs to `DataTable` via
`ListEmptyComponent` — not to a sibling block with its own CTA.

One primary action per screen: if the toolbar carries the action (`primaryAction`),
no floating button repeats it. Two red buttons for the same job read as two different jobs.

`scripts/ui-conformance.cjs` carries two copy/accessibility rules. `title-case-label` reads the
label props (`title`, `label`, `placeholder`, `subtitle`, `sectionTitle`, `panelTitle`, action
labels) one label at a time; prose (`message`, `description`, `caption`) is out of scope, and an
arrow, bullet or list number is not a word, so `← Back to login` and `01 - Sales return` keep the
capital on the first real word. Acronyms, `No.`, brands and product names (`Sales Intelligence`)
are exempt through `CASE_ALLOW` / `CASE_NAMES`. `icon-button-unlabelled` counts a pressable whose
body is an `Ionicons` and no `Text`; give it `accessibilityLabel` and `accessibilityRole`, plus
`accessibilityState` when it toggles. A pressable that only swallows a tap is not counted.

`hand-screen-frame` now counts `styles.screen` as well as `styles.innerContainer`: the page frame is
`<Screen>`, and a page that scrolls as a whole puts its single `ScrollView` inside it
(`style={styles.flexFill}`) so the centred canvas still applies. 36 screens that opened with their own
`<View style={styles.screen}>` were converted in one pass; a page-level `ScrollView` or
`KeyboardAvoidingView` outside the frame is the same violation. `components/Screen.tsx` is skipped
because it owns the key.

A table row carries one visible verb and `components/RowActionMenu.tsx` for the rest. The menu is an
`AppModal` with `size="sm"`, not a fourth overlay: it inherits the backdrop, Escape, the focus trap and
the mobile sheet layout, and it closes before running the action so a navigation does not leave a modal
behind it.

A toolbar filter is `FilterDropdown` — it takes `label`, `options`, `selectedId`, `onSelect`, `open`,
`onToggle`, an optional `icon`/`iconColor`, `width` and `maxHeight`. `hand-filter-menu` counts a screen
that declares its own `dropdownAnchor`/`Trigger`/`Panel`/`Item`.

A type-ahead picker is `SearchableSelect`, including the panel: `sublabel` carries the second line
("Outstanding balance: ₹1,200"), `footer` carries a trailing row, and the panel closes through the
`open` / `onToggleOpen` pair the caller owns. `hand-search-panel` counts a `TextInput` with a local
`styles.*dropdown*` panel; the invoice line-item picker and the sample product picker stay in the
baseline because they live inside a table cell.

A selectable chip is `FilterChip` (`components/FilterChip.tsx`); a row of them is `FilterChipGroup` with
`options` / `selectedIds` / `onSelect`. One component owns the selected treatment (`tone="solid"` fills,
`tone="tint"` outlines), the 44-point target, `size`, `shape` (`rounded` / `pill`), an optional leading
`icon`, `disabled`, and the `radio` / `checkbox` role (`multiple`). `hand-chip` counts a local
`chip`/`chipActive`/`chipTextActive` family outside that file; the 21 declarations left in 8 files are
the ones whose colour the component cannot express (QC pass/fail borders) or that are list rows rather
than chips. `ToggleChip` is the separate two-state switch and stays.

A search box is named by `accessibilityLabel` (`ListToolbar` takes `searchLabel`, default "Search") and
its placeholder is the `accessibilityHint`; `search-input-unnamed` reads one `TextInput` tag at a time and
only counts a `Search…` placeholder, because a form field takes its name from `FormField` and the rule
cannot see that nesting.

A destructive control is `variant="danger"`; `color={colors.danger}` is only for the soft
`tint`/`secondary` shape that no variant expresses. `danger-tone` counts the other two spellings.

`inert-button` counts a `<View>` styled with a `…Btn` key. An action that exists but is unavailable is
a `StatusNote` (icon + muted sentence, no border or fill), never a button-shaped box that ignores the
tap. `StatusNote` takes `text`, not `label`, because it holds prose and `title-case-label` treats a
`label` as a control's name.

A form object from a `use*Form` hook can be passed whole to the pieces of its JSX
(`<PurchaseInvoiceItemsCard form={form} />`) instead of threading a twenty-prop list; the hook exports
its own state type as `ReturnType<typeof useXForm>`, so the child types against exactly what the parent
destructures. That is how `AddInvoiceModal` went 598 → 369 lines without moving a line of logic.

`components/ResponsiveSelect.tsx` renders a native `<select>` on web for non-searchable
choices. The browser paints that control's text with form-control styling, which came out
blank on the light theme — the visible value is therefore drawn as an absolutely
positioned `Text` over the transparent select. Keep the overlay when touching that branch;
the select itself only handles clicks and keyboard.

## Role workspaces
- One Expo app, four shells. `RolePermission.workspaceProfile` (`office|mr|factory|accounts`) picks the shell; `Firm.settings.workspaces.enabled` gates the whole thing and defaults off, in which case every caller resolves to `office`.
- Resolve the profile only through `server/utils/workspaceProfiles.js#resolveWorkspaceProfile` and `admin-crm/utils/workspaceProfile.ts`. Do not read the stored value directly: the flag-off fallback and the unknown-value fallback live there.
- `APP_ROUTES` entries without `profiles` are office-only. Adding a route to an MR/factory shell means adding `profiles` plus a permission guard; `tests/workspaceProfile.test.cjs` asserts the registry only names known profiles.
- Cost fields are stripped server-side by `utils/valueVisibility.js` for roles without `inventory:viewValue`. It fails closed when `getRolePermissions` is absent, so middleware stubs in tests cannot leak values.
- Role bundles are seeded by `server/scripts/seed-workspace-roles.js` (dry-run unless `--apply`). Design notes and the deferred row-scoping work are in `docs/ROLE_WORKSPACES.md`; the wider gap list is `docs/archive/PROJECT_GAP_ANALYSIS.md`.

## Client structure (2026-12)
- `admin-crm/utils/api.ts` is a barrel. Transport lives in `utils/api/client.ts`, shared helpers in `utils/api/core.ts`, and each surface in `utils/api/domains/*.ts`. A domain file both exports `this: ApiClient` functions and augments the `ApiClient` interface at the bottom; adding a method means editing both, and `tests/apiRegistry.test.cjs` fails if a domain method bypasses the shared `request`.
- Screens must call the API through that client. `node scripts/ui-conformance.cjs` has a `direct-fetch` rule; the two public verification screens are the only place raw `fetch` is allowed (they are unauthenticated by design and live in `components/`).
- Invoice maths (line amounts, GST split, freight/cartage, round-off) lives in `admin-crm/utils/invoiceMath.ts` and renders through `components/InvoiceTotals.tsx`. Do not re-derive totals inside a screen or modal.
- Offline writes go through `utils/offlineQueue.ts` + `utils/useOfflineWrites.ts`; MR visits and factory stage completion both enqueue on a retryable failure. Reuse `isRetryableWrite` rather than inventing a new predicate.
- Every `utils/api` return is typed; `tests/apiTypingRatchet.test.cjs` caps `Promise<any>` at 0. Payload types live in `utils/api/types/*.ts`, split by domain. Request-body params stay `any` on `.passthrough()` endpoints — a closed interface would misstate the contract.
- `server/__tests__/routeAuthCoverage.test.js` fails when a route registration has neither a permission/identity guard in its own middleware chain nor an entry in `__tests__/routeAuthAllowlist.json` (30 entries, each stating why it is public — mount-level `authenticateJWT`, `publicTenant`, portal token, pre-session credential routes, HMAC webhooks). It also fails on an allowlist entry that has since gained a guard, so regenerate with `node scripts/route-auth-allowlist.js` after touching a router.
- `docs/PERFORMANCE_QUERY_INVENTORY.md` is generated: CI runs `node scripts/performance-query-inventory.js --check` and the suite asserts the committed copy matches the tree, so regenerate with `--write` in the same commit as any change to an awaited `Model.find`.
- `server/__tests__/queryBoundsRatchet.test.js` pins the awaited `Model.find` calls with no `limit()` at 172 (`node scripts/performance-query-inventory.js` counts them). It fails in both directions: a new unbounded read, and a paydown whose constant was not lowered in the same commit.
- `server/__tests__/routeValidationCoverage.test.js` ratchets mutation routes that read `req.body` without `validate(schema)` at 0. It skips routes with no body, handler-level `safeParse`, and retired/`410` endpoints. Never raise the constant.
- Route schemas are shape-only and `passthrough()`: they type known fields and leave business rules (and their domain codes) in the handler. Do not "simplify" a handler's checks into a schema — clients and tests assert codes like `RECALL_INITIATION_EVIDENCE_REQUIRED`.
- `routes/procurement/purchaseOrders.js` used to register every path twice behind a stray `module.exports`; Express serves the first match, so a second `router.<verb>` for an existing path is dead code. Check with `grep -c "module.exports = router" <file>` before adding routes.
- Signature-verified webhooks (`/finance/payment-gateway/webhook`, `/operations/courier-tracking/webhook`) HMAC `req.rawBody`, captured by the `verify` hook on `express.json` in `server.js`. Their schemas stay open (`z.object({}).passthrough()`); a schema that rewrites the body cannot break the signature, but never compute the HMAC from `JSON.stringify(req.body)`.

## Style extraction workflow (2026-12)
- Inline-style work goes file by file, and each file ends with the same three steps: `node scripts/ui-conformance.cjs --update`, `npx eslint .`, `npm test`. The conformance suite asserts the baseline only shrinks, so a file that is not re-baselined fails `npm test` with "Fixed violations still in the baseline".
- Extracting a literal to `styles.*` can orphan a binding that only the removed JSX used (a computed margin, a `productPrice`, a prop). `tsc --noEmit` catches the types but not unused destructuring, so run `npx eslint .` as well: it reports every unused binding, because there is no suppression file left to hide one.
- Prefer a component over a style file when the repetition carries logic. The eight QC cells in `BatchProductionsTab` became `QcParam` because the pass/fail tint was duplicated per batch; `RawMaterialModal`'s section wrappers only needed names in `manufacturingStyles.ts`.
- One metric idiom and one chip idiom: `MetricTile` for every headline number, `FilterChip` for every date/snapshot selector, `Panel` for every section. Both analytics tabs were rebuilt on these; a new dashboard surface should start from them rather than from a hand-built card.
- `components/Surface.tsx` is the bare container under `Panel`. Its three tones encode the standard's "one surface is one border": `card` (hairline), `raised` (overlay shadow), `muted` (page tone). A new card starts from `Surface`, not from a style object with `bg.card` + `borderWidth`.
- When a component's props are a flat bag of fields the parent already holds, type them as `ReturnType<typeof useTheHook>` rather than declaring each one. `ManufacturingModals` took 250 hand-written props (38 of them `any`) and now takes the intersection of the seven hooks the screen spreads into it; a wrong handler signature is a compile error.
- Naming a label (`styles.fieldLabel` / `styles.inputLabel`) next to an input trips the `hand-label` conformance rule. That is the intended signal: wrap the pair in `FormField` instead of naming the label.
- Extracting a dialog into its own file moves its structural tests with it. `tests/workspaceAccessibility.test.cjs` matches `<AppModal ... onClose={...}` by path, so `StageActionModal.tsx` had to be added to that case list; a stale path fails `npm test` even though the behaviour is unchanged.
- When a new dialog needs props that the parent types loosely (`any[]`), type the child properly and cast once at the read site (`batch as unknown as BatchBasisView`) rather than repeating `any`. `@typescript-eslint/no-explicit-any` is an error, not a warning.
- One border colour per surface. `colors.border + '30'`, `borderLeftWidth: 4` accent bars and shadow-plus-border cards are what make a dense table look busy; the inventory row, its expanded breakdown and the error box each lost one of these.
- Theme colours must arrive through `useStyles(createStyles)`. A module-level `StyleSheet.create` that reads `LightColors` freezes light mode, and a class component cannot call hooks at all: export `ThemeContext` from `utils/themeContext` and read it with `static contextType = ThemeContext; declare context: ThemeContextValue | undefined` (see `components/ErrorBoundary.tsx`).
- Alpha comes from `withAlpha(color, alpha)`, never `colors.x + '14'`: 302 sites still concatenate, and the suffix breaks as soon as a token is an `rgba()` string or a dark-mode value that is not six-digit hex.
- A nested table renders `DetailRow` / `DetailCell` / `DetailHeaderCell` / `DetailText` from `components/DetailTable.tsx`. Those four own the header fill, the row divider, the padding and the number alignment; a local `tableCellContainer`-style key is what `hand-table-chrome` counts, and 44 of them have been deleted. `DataTable` stays the paged ledger.
- Every `fontWeight` comes from `constants/theme.ts`: spread `Regular`, `Medium`, `Semibold`, `Bold` or `Heavy`, or use a `Typography` role that already carries the weight. `font-weight-literal` counts a literal outside the theme, and 993 sites were converted. `Bold`/`Heavy` are display-only — 600 stays the working ceiling for UI text.
- `touch-target-small` in `scripts/ui-conformance.cjs` is the gate behind `docs/TOUCH_TARGETS.md`. It
  resolves `styles.*` through the file's own sheet and every sheet it imports and fails a pressable
  whose own height is fixed below 44 — inline or by key — unless the tag declares `hitSlop`. The
  document had been the only audit, and six controls (two 30×30 `iconBtn` families, a 40-point GPS
  button, a 42-point upload, a 40-point remove, a 34-point category selector) had drifted under it.
  The 24-point MR stepper stays 24 and carries `hitSlop={10}`: three sit in one row of a dense card.
- A labelled action is `<WorkspaceButton label="…" onPress={…} variant="…" />`, never a `TouchableOpacity` plus two style keys.
Two sales-workspace row actions sat outside that rule for exactly the reason it is easy to miss: the
`hand-action-button` count requires the block to declare `accessibilityRole="button"`, and a bare
`PressableOpacity` does not, so the rule read zero while `Finalize` and `Create Invoice` were
hand-built. Converting them also surfaced what the hand-built pair hid — `title-case-label` only
reads `label` props, so the label came out `Create Invoice` and had to become `Create invoice`, and
`dead-style-key` caught `primarySmallButton` the moment nothing rendered it. A rule that reads zero is
not proof when the element it looks for was never there. Variants are `primary`, `secondary`, `ghost`, `danger` and `tint`; `size="sm"` is the inline row action, `icon` prefixes a glyph, `labelStyle` overrides the label colour, `loading` shows the busy state. `size="icon"` plus `accessibilityLabel` is the icon-only form for a header that collapses on phones, so the rule now has no allowance at all. Rows, chips, tabs and steppers are *not* buttons and stay as they are.
- `screen`, `flexFill`, `cardTitle`, `sectionTitle`, `emptyText`, `emptyContainer`, `searchInput` and `searchBar` come from `constants/commonStyles.ts`, which `useStyles()` merges *under* the screen's own sheet. A local definition still wins while it exists, so delete a copy only when it is byte-identical to the shared one.
- A dialog that collects values is `<ModalFormDialog title fields footer busy error note />`; the shell owns the two-column grid, the error strip and the explanatory note. `ModalForm` alone is the body if the dialog already renders its own `AppModal`. `columns` forces one or two; `wide` makes a field span both; `section` starts a titled group above that field; `error` is the field-level message; `layer` is the stacking order a field needs when its control opens an absolutely positioned panel (`AddStockModal` has three, at 1010/1000/990). All five inventory dialogs and the vendor dialog are converted.
- Row height is a preference, not a decision: `useTheme().density` is `comfortable` or `compact`, persisted under `vp_crm_density`, and `DetailCell` and `DataTable`'s row already honour it. Do not add a third row height to a new table.
- A dialog body's inset is `bodyPadding`, never padding inside `bodyStyle`: `normal` (32, matching the footer's horizontal padding so a field and the button under it share a left edge), `compact` (24/16/24), `tight` (16), `none` (default). `bodyStyle` stays for layout that is not an inset — `flex: 1` for a body that scrolls itself, `gap` for a stack. `hand-modal-body-padding` counts the violation.
- A dialog footer is an `AppModalAction[]`, never a hand-built row: `AppModal` decides the order (secondary left, primary right), the spinner, the disabled treatment and the icon. `hand-modal-footer` counts the node form. Extract a multi-step handler into `handleAdvance` rather than inlining the branch inside the footer.
- Screen- and component-level `any` is ratcheted per file by `tests/anyRatchet.test.cjs` against `tests/any-baseline.json`, written by `node scripts/any-baseline.cjs`; the count covers annotations, casts and generic arguments, and `components/` is included because an `any` prop there is inherited by every caller. One ratchet, one baseline — a second, unrunnable copy of this test has since been deleted. Type the file you are touching; a file that grows fails, and a file that improves must have its baseline lowered in the same commit. The baseline is now empty: any new `any` in `app`, `features`, `screens` or `components` fails the test. `eslint-suppressions.json` is gone as well — the 443 messages it parked were fixed at the source, so `npm run lint` runs at `--max-warnings 0` with no allowance and `tests/lintGate.test.cjs` fails on the first new warning.
- A certificate of analysis states only what was recorded: `features/manufacturing/coaResults.ts` turns a missing reading into `Not tested` and gives a row a `PASS`/`FAIL` only when a reading exists. `x || 5.2` in a print template is a fabricated measurement on a controlled document, not a default. `tests/coaResults.test.cjs` holds that shape.
- `FormField` owns every control label, its required marker and its `aria-describedby`. A label above a *group* of controls (a segmented selector, a gallery) stays plain text under `groupLabel`; the two names must not merge. `tight` drops the field's own bottom margin inside a spaced row, `layer` sets the stacking order a dropdown needs, and the shared row shims live in `constants/layout.ts` as `FieldLayout`.
- Amounts render `<Money value={…} />`, never `{formatMoney(x)}` in JSX; `hand-money-node` counts the latter, and `money-format-import` ratchets the files that still import a formatter for a string context (print HTML, toast copy, `<option>` text, chart labels, `value` props). `Money` prints tabular figures, so it is also what makes a column of amounts line up; `signed` adds the leading `+` a ledger's debit/credit column needs. `InvoiceTotals` takes numbers, not formatted strings, so both invoice dialogs get the node for free.
- Dead style keys cannot be found by name alone: every `*Styles.ts` module exports the generic `createStyles`, so a corpus-wide `.key` scan marks a key live if *any* module's copy is used. `scripts/ui-conformance.cjs` attributes per sheet by following imports, and treats a file that reads `styles.foo` without importing a sheet as a consumer of all of them — its styles arrive as an `any` prop or from a hook's return value (`AddInvoiceModal` gets them from `useAddPurchaseInvoiceForm`). That rule is now a gate and reads zero. `styles[GROW_STYLE[grow]]` in `CompanySettingsTab` is the one string-indexed access, so a quoted mention counts as a use.
- The detector is a filter, not a proof. Delete a batch of keys, run `tsc`: it names every property still read, so restore what it lists and what remains is provably unused. 237 keys went that way, and the inline sheet in `app/_layout.tsx` — invisible to a rule that only scans `*Styles.ts` — gave up 14 more after the split into `features/shell`.
- One row answers "which page inside this workspace": `components/WorkspaceSwitcher.tsx`, mounted by
  `app/_layout.tsx` and folding its tail into "More" on a phone. A `SectionNav` component was a
  second copy inside `Screen`, so every office page drew its siblings twice (both resolved
  `APP_NAV_GROUPS` for the same path). It, `Screen`'s `sectionNav` prop and `findNavigationGroup`
  are gone; a page's own tabs (`WorkspaceTabs` for Overview / Orders / Challans) are a different
  question and stay.
- `app/_layout.tsx` owns the provider stack and the desktop/mobile shell only. The header is `features/shell/TopHeader.tsx`, the phone tab bar `features/shell/MobileTabBar.tsx`, and their sheet `features/shell/shellStyles.ts`; `tests/layoutShell.test.cjs` reads all three. Header props are `UserProfile` and `BottomTabBarProps`, not `any`.
- `DataTable` already renders `TableSkeleton` when `isLoading && !isRefreshing`; a screen does not import the skeleton itself, it passes `isLoading` and avoids an early return above the table.
- A filter panel over a table is `<FilterDropdown icon label options onSelect />` (`components/FilterDropdown.tsx`), not a hand-built `position: absolute` panel. Two panels in the inventories screen had drifted to 250 and 280 points wide with different right offsets; the shared one anchors to its trigger.
- A picker inside a form is one of three shared controls, never a local panel: `InlineSelect` for a fixed list, `SearchableSelect` (`components/SearchableSelect.tsx`) for a type-to-filter list, and `FilterDropdown` over a table. `SearchableSelect` owns the input, the filtered panel, the empty row and the optional `footer` row ("use the typed name", "close list"); the caller passes `options`, `query`, `onSelect`, `open` and `onToggleOpen`, so the screen keeps only its side effects. The eight panels it replaced in the invoice, quotation and stock forms each carried their own `customSelectPanel`/`customSelectItem*` keys, and those keys are gone — a new one fails `dead-style-key`.
- Splitting a file that is over the ceiling: take the cohesive sub-block with its own name — a report view (`DeadStockTable`), an address group (`CustomerAddressFields`), a terms override (`InvoiceTermsOverride`) — not an arbitrary line range. `RouteScreen_inventories` went 914 → 717, `AddEditCustomerModal` 623 → 591 and `AddInvoiceModal` 619 → 553 that way.
- A ternary chain that ends in a final `: ( <View/> )` cannot lose that branch without also losing its `? (`: `a ? x : b ? y : c ? z` is a syntax error, so the merged branch becomes the `else`. Check the paren count after deleting a branch — `tsc` reports `':' expected` at the closing line, which reads as the wrong line.
- A `<select>` on web is a DOM node, so CSS-only properties (`outlineWidth`, `cursor`) belong in a style factory exported from the feature style module (`webSelectStyle(colors)`), not in a `StyleSheet.create` entry and not in an array style, which does not type-check against `CSSProperties`.
- A count beside a noun goes through `formatCount(n, 'item')` (`utils/format.ts`), not
  `` `${n} items` ``: "1 items" read in the challan row, the order row, the returns panel and the raw
  material report.
- A `key={index}` in a mapped row is replaced with `key={rowKey(item, index)}` from `utils/listKey.ts`: it reads `id`/`_id`/`key` off the row and falls back to the position, so local editor rows keep today's behaviour while fetched rows stop re-associating state when the list reorders. 60 sites converted; a new `.map` starts from `rowKey`.
- `parseInt` always takes the radix. 18 sites had none, and `parseInt('08')`-style input is a real risk on a numeric text field.
- A hook dep array may only gain a *provably stable* value (`showToast`/`hideToast` are `useCallback([])`, `set*` is a React setter, `*Ref` is a ref). That fixed 25 `react-hooks/exhaustive-deps` warnings without a single behaviour change; the last 48 were stale-closure decisions that needed the call site read, and all of them are now fixed. `npm run lint` runs at `--max-warnings 0` with no suppressions file, and `tests/lintGate.test.cjs` fails on the first new warning.
- Native tokens live in `expo-secure-store`, web tokens stay in a module-scoped `Map` (`utils/storage.ts`). The keychain module is loaded lazily so a build or a Node test without it falls back to `AsyncStorage` instead of crashing, and a first read migrates a token left in `AsyncStorage` by an older build so the upgrade does not sign everyone out.
- `API_BASE` in `utils/api/core.ts` resolves inside a try/catch: a build that cannot infer a host keeps the module graph alive and the first request reports the same "set a server URL" message the old import-time throw did.
- Scheduled work is elected, not assumed single-instance: `withSchedulerLock(name, ttlMs, task)` (`utils/schedulerLock.js`) takes a conditional-upsert lease in `schedulerlocks` and the loser skips the tick. Overdue reminders, expiry alerts and the daily digest all run through it, so a second instance or a rolling deploy does not double-send. `INSTANCE_ID` names the holder in `.env.example`.
- `authenticateJWT` caches the user document and the firm membership for 5s keyed `userId|firmId`, which collapses the three reads a page-load burst used to repeat. Anything that revokes access calls `invalidateAuthCache(userId)` — role change, removal from a firm, password change, profile update, and a role deletion (which clears the whole cache). A new revocation path must call it too, or the cache keeps the old answer for up to 5s.
- `utils/api/types/session.ts` holds the shapes `routes/auth/*` and `routes/system/*` return: `AuthUser`, `MeProfile`, `LoginResponse`, `FirmSummary`, `SystemSettings`, `AuditLogPage`. Field optionality mirrors the route, not the screen — `canAccessCash` is optional because `GET /auth/users` may omit it, and a screen that assumed otherwise now has to narrow.
- A screen-local duplicate of an API shape is drift waiting to happen: `screens/integrated/rbac/types.ts` declared its own `UserItem` with a required `canAccessCash` and two fields the route never sends. Import the API type instead.
- `Radius` is three steps: `sm` (6, controls), `md` (12, surfaces), `pill`. A literal radius is either 0 (a square edge) or above 20 (a circle, which is `Radius.pill`); everything else was drift, and `radius-literal` in `scripts/ui-conformance.cjs` now exempts only 0, 6 and 12.
- A stage in a sequence carries no hue. `getStageColors` returns `text.secondary` for lead/contacted/proposal/negotiation and only `success`/`danger` for won/lost, so the palette no longer has a `pipeline` block: column order and the label say which stage a card is in, and the two outcomes are the only stages a reader acts on.
- Numerals align with `NumericText` (`fontVariant: ['tabular-nums']`), spread into the cell style rather than wrapped per call site — `DataTable` applies it to every `align: 'right'` column, `Money` and the metric tiles carry it, and the ledger print templates set `font-variant-numeric: tabular-nums` on `td`. Proportional digits in a money column are the most dated-looking detail in the app.
- Print and HTML templates (`printInvoiceTemplate`, `printQuotation`, the BMR/CoA reports, the ledger printouts) keep their own literal palette on purpose: paper does not follow the app theme, and `#15803d` on a GST certificate is a document colour, not a UI token. The hex-literal rule applies to React Native styles only.
- `getAvatarColor` draws its five tints from `primary`/`success`/`warning`/`danger`/`info` with `withAlpha(token, 0.08)`; the two extra hues (blueviolet, magenta) were drift and are gone, so an avatar can never introduce a colour the theme does not own.
- Server logging goes through `utils/logger.js` (`info`/`warn`/`error`/`debug`, gated by `LOG_LEVEL`). Two sites stay on `console.error` on purpose: the JSON line in `src/app.js` and the one in `utils/sendInternalError.js` are parsed by a collector and the logger's `[error]` prefix would break the parse.
- A style sheet may be composed: `manufacturingStyles.ts` is a barrel that spreads `features/manufacturing/styles/*.ts`. `dead-style-key` follows the imports of a sheet that has no `StyleSheet.create` of its own. It read entries with `^\s{2}key: {` until 2026-12-10, so six sheets that indent their body four spaces (`rbacStyles`, `purchaseStyles`, `formStyles`, `bmrReportStyles`, `campaignStyles`, `packSerialisationStyles`) were invisible to it and to any other rule built on the same pattern. `sheetEntries()` now walks the braces and reads depth-1 keys at any indentation.
- A sheet written inside the screen has no importer to attribute through, so `dead-style-key` could not see it: 83 keys sat unread in 17 screens and components (`WorkspacePrimitives` alone had 14, `queries` 13, `ai-analytics` 12). `inline-dead-style-key` treats the file as its own importer and strips only the sheet's own span before looking for `.key` — stripping to end-of-file reported every key dead in the files that declare the sheet above the component. A file with a string-indexed access (`styles[tone]` in `Surface`, `styles[GROW_STYLE[grow]]` in `CompanyField`) is skipped whole, because the index makes every key live.
- The client test suite is `tests/*.test.cjs`, run by `node --test`. Any corpus scan (dead exports, conventions) must include `.cjs` or it will report most of `utils/` as dead — the first dead-export pass did exactly that and broke 44 tests.
- `scripts/dead-exports.cjs` fails the lint task when a module exports a value nothing reads. The fix is to drop the `export` keyword when the module still uses it, and delete only when nothing does.
- `runWithTenant(ctx, () => Model.find({}))` returns the query and awaits it outside the context, where `tenantPlugin` sees no firm and filters nothing. The callback must be `async` so the await stays inside. `__tests__/tenantPluginCoverage.test.js` pins this, plus the invariant that 103 of 110 models register the plugin and the other seven (`Firm`, `User`, `UserFirm`, `Otp`, `RefreshSession`, `Job`, `SchedulerLock`) are global by design.
- Splitting an Express router: extract a group into `routes/<area>/<router>/<group>.js`, export a `Router` whose routes keep their full paths, and mount it with `router.use(...)` at the position it occupied so registration order is preserved (count `router.stack` before and after). `node --check` is not enough — it stays quiet on undefined identifiers; run `npx eslint --rule '{"no-undef":"error"}' <new dir>` before trusting the extraction, and repoint any test that slices the old file's source text. Two things `no-undef` will not catch: a `require('../../models/X')` written inside a handler body resolves against the new depth and only fails when that route is called (grep the extracted files for `require('..` and add a level), and the audit baselines (`massAssignmentBaseline.json`, `unboundedReadBaseline.json`) key on file path, so the old file's counts have to be split across the new modules with the total unchanged.
- The ledger is idempotent by `(sourceType, sourceId)`: `ledgerService.postJournal` *replays* the existing entry instead of throwing when that pair repeats. A document that is replaced (opening balances, a re-finalised note) therefore needs a fresh `sourceId`, or the new values silently disappear into a replay of the old ones. Reversals are `sourceType: 'reversal'` with `sourceId` = the original entry id, so they never collide with the document's own key.
- Cost of goods sold posts through `services/cogsService.js` and only when `LEDGER_COGS_ENABLED` is on (default off, read through `utils/featureFlags.js`). The cost of a dispatch is the **issued lot's** recorded rate (`InventoryEntry.purchaseRate` copied onto the Challan item with its `purchaseRateBasis`), never an average and never a fallback to a selling price: a line whose basis is `unknown` is left out of the journal and counted in `uncosted`. `GET /api/accounting/cogs/shadow-report` projects what the flag would post without writing anything, and `GET /api/accounting/cogs/summary` answers from the ledger when the flag is on and from the projection when it is off. Design and the accountant's open questions: `docs/LEDGER_COSTING_DESIGN.md`.
- Every document that moves money posts through `services/documentPostingService.js` inside the same transaction that writes the document, and `services/ledgerReconciliationService.js` reads each measure twice (journals vs documents) to prove it. A new document type that skips posting shows up there as a permanent delta, which is the intended alarm — not a bug in the reconciliation.
- A test that must exercise a real transaction uses `MongoMemoryReplSet.create({ replSet: { count: 1 } })`, not `MongoMemoryServer` — a standalone instance refuses transaction numbers. `__tests__/stockDisposal.test.js` is the smallest example.
- Route tests that mock models must also mock `services/documentPostingService` (it reaches for a real Mongo and hangs the test), and `utils/withTransaction` must be mocked to `fn => fn(null)` because a standalone `mongodb-memory-server` cannot run transactions. Real transaction behaviour belongs in `__tests__/documentPosting.test.js`, which runs under `runWithTenant`.
- A Books view loads through `useRetainedQuery(key, load, fallback)` (`utils/useRetainedQuery.ts`): it repaints the last answer on remount, refreshes on focus, and treats `loading` as "nothing to show yet" so a refetch never blanks the table. The retained value is keyed by the question (`trial-balance:<from>:<to>`), not the URL, and it is discarded when `api.cacheEpoch()` moves — any `clearCache`, which includes every mutation, socket invalidation and sign-out. Do not add a second cache with its own lifetime; the epoch is the one invalidation story. `OpeningBalancesView` is the deliberate exception: it hydrates an editable grid from the server, so it keeps its own load.
- `react-hooks/set-state-in-effect` does not distinguish "synchronously" from "after an await": `useEffect(() => { void load(); }, [load])` is flagged whenever `load` calls any setter, even one reached only after `await`. A `fetch().then(setState)` written inline in the effect is not flagged. That is why the migration queue in `eslint.config.mjs` (now empty) was never a pile of one-line mistakes — most are ordinary fetch-on-mount screens, and the honest fix is to move them onto a shared query hook (the `useRetainedQuery` family) in batches, not to wrap the call in a timer to silence the rule. What is left sorts into three families: a screen that asks one question per key (`gst-returns`, `payments`, `compliance`, the factory batch detail) moves straight onto `useRetainedQuery`; a screen with several paged sources (sales workspace, incoming QC, sales CRM, the doctors and MR workspaces) gets one `useRetainedList` per source and picks the active one; a form that hydrates editable state from the server (`useAddSaleInvoiceForm`, the customer/vendor/product modals, `useProfileWorkspace`, RBAC's permission grid) is the one case the hook cannot take as-is — the keyed body moves into a child component keyed by the record id, so a different record mounts a different form instead of overwriting one. The queue emptied by moving each screen onto the retained sources, and by deriving cross-tab errors and flags (`activityErrors`, `hasLoaded*`, `expiryAlertsLoading`) from the query that owns the data instead of mirroring them in state. The three that were fixed early are the shapes that really were wrong: `usePermission` reset its own state on sign-out and kept the previous firm's rights across `switchFirm`; `GlobalSearchModal` cleared the last search in an effect (adjust during render instead); `WorkspaceProfilePanel` fetched through a helper it did not need.

## The landing screen's numbers come from the server

`GET /api/dashboard/summary` (`routes/analytics/dashboard.js`) answers the dashboard's counts,
party balances (one `$sum` over `regularBalance + cashBalance`), the challan total and at most 20
low-stock rows. Each block is gated by the permission the screen gates the tile with, and a block
the caller may not see is `null`, not `0` — the screen has to narrow it, and `LowStockAlerts` takes
the summary's row type rather than `Product`, because the summary carries only the five fields the
widget prints. The two invoice books are still read whole: the revenue KPI and the twelve-month
chart are computed from them, so that aggregate has to land before the screen can stop.

## List screens: `useRetainedList`

Paginated lists (leads board, deals board, customers, vendors, and the doctors and MR
workspaces) follow `useRetainedQuery`: the key names the question
(`customers:<search>:<tab>:<segment>`), focus refetches page one, and the pages read so far
survive a remount. `utils/useRetainedList.ts` adds appending and de-duplication on top; a
screen keeps only its filters, its modals and its local edit handlers. Do not rebuild page
state with `useEffect(() => setPage(1), [...])` — a new key already means a new question.

`useRetainedQuery` reads its loader through `useLatestRef`, so an inline loader no longer
re-arms the focus effect on every render; `key` is the only thing that changes the question.

A screen with several paged sources (the sales workspace's orders, challans and returns) holds
one `useRetainedList` per source and picks the active one for the scroll trigger. Rows edited
locally — a record verified, launched or deleted in place — go through `replaceRows`, so the
list keeps its position instead of refetching page one. An endpoint that answers with a bare
array reports `totalPages: 1`; one that pages by "a short page means the end" reports
`totalPages: page` for the last page, which is what `hasMore` reads.

`ListPage.extras` is `Partial<E>`: the first page carries what later pages may omit (the
pickers behind a modal, the server `total`), and `loadMore` merges each page over the last, so
a page-two answer without those fields does not erase them. `ListToolbar` takes `itemCount`
(rows on screen) and `totalCount` (the server's `total`); pass `totalCount` only while
`hasMore`, otherwise the chip reads "25 of 25 results" once everything is loaded. Never pass
`totalCount={rows.length}` — that is the same number twice.

## Local QA environment

`/tmp` is reaped during long sessions. Keep the Mongo binary, data dir, web export and
server logs under `/workspace/.qa` and point `server/.env` at them (`NODE_ENV=development`,
`MONGODB_URI=mongodb://127.0.0.1:27017/...`, `PORT=12000`). The dev server only accepts the
browser origins listed in `ALLOWED_ORIGINS`, so add the `*.prod-runtime.all-hands.dev`
origins there or the app shows "Failed to fetch" at sign-in.

The refresh cookie is set on the API origin with `path=/api/auth`, so a browser on a
different origin (the static export on `127.0.0.1:12001`, say) never sends it back. Every
hard page load therefore lands on the sign-in form and the session lives only in memory —
sign in once and move between screens with in-app links, not the address bar.

The Playwright browser cache under `/home/openhands/.cache` is reaped too, so run the flows with
`PLAYWRIGHT_BROWSERS_PATH=/workspace/.qa/pw` (`npx playwright install` writes there). `mongod` must
already be a one-node replica set on 27017; `node e2e/scripts/run-local.cjs` seeds, starts the API
on 5000 and the export on 12001, runs the flows and kills both. It refuses to seed over existing
data, so `dropDatabase()` on `sb_crm_e2e` first when a flow should start from the fixture. The
export must be rebuilt (`cd admin-crm && npm run build`) after any client change, or the flows read
the previous bundle and pass on code that no longer exists.

A money figure on screen has no fixed shape: `₹0` prints without decimals, so a total is parsed
with `\D*([\d,]+(?:\.\d{1,2})?)`, never with a `₹([\d,]+\.\d{2})` that assumes two of them.

`mongodb-memory-server` works here once it has a binary: it downloads one when the network is
up, and `MONGOMS_SYSTEM_BINARY=/workspace/.qa/mongodb-linux-x86_64-debian12-7.0.14/bin/mongod`
makes it use the one already unpacked. With either, the DB-backed suites run and the full
server suite is green in ~200s; the "Missing required sub-document 'driver'" failures in older
notes were a missing binary, not a code problem.

## End-to-end flows

`e2e/` drives the Expo web export with Playwright (`npx playwright test` there; `npm run e2e`
from the root). Setup, what each flow asserts and what it does not cover are in `e2e/README.md`;
CI runs it in the `e2e` job. Three things bite:

- The export must be rebuilt (`cd admin-crm && npm run build`) before a run: Playwright reads
  `admin-crm/dist`, so a stale export tests the code you already fixed.
- Navigate with clicks, never `page.goto` — the access token is in memory, so a hard load is a
  sign-out. `innerText` of `body` is the honest "what is painted" read, because blurred tab
  scenes stay mounted and a locator that never asked about visibility will match their text.
- `server/scripts/seed-e2e.js` is the fixture: demo dataset plus one admin with a known password
  and `mustChangePassword: false`. It refuses any non-loopback `MONGODB_URI`. `--force` re-runs the
  demo dataset over an existing one.
- The mongod must be a **replica set**, even one node (`--replSet rs0` + `rs.initiate`): a challan
  finalize posts stock, ledger and order link in one transaction, and a standalone mongod answers
  `Transaction numbers are only allowed on a replica set member or mongos`. The flow then fails at
  finalize with a `500` that looks like a code bug.
- Address a row by its own id, not by a text filter. `locator('div', { hasText: 'CH-00016' })`
  matches every ancestor, and `.last()` picks whichever ancestor happens to hold one copy of the
  label — with two posted challans on the page that is the panel, so the assertion reads
  "Ready for invoice" off a *different* row and passes while the row under test never moved. The
  challan rows carry `testID={'challan-row-' + challanNo}`; a text-filter locator here hid a real
  bug for a whole pass.

## The demo dataset and the books

`services/demoDataset.js` writes invoices with `isFinalized: true` and applies the balances they
imply through `paymentPostingService.adjustPartyBalance`, the same function the posting services
use — otherwise a seeded firm shows 53 invoices and `₹0` receivables. It still posts no
journals, so P&L and trial balance read zero on demo data. That is the fixture, not the ledger:
an invoice created through the UI posts through `documentPostingService` on the way.

`Product.stockLevel` is a pieces cache and the lots are the record, so the demo dataset computes the
cache from the lots it just inserted (`approved` only). Seeded at `0` it disagreed with 45 boxes on
the shelf: the dashboard's reorder panel said "0 in stock, min 5" for every product, and the first
challan dispatch died on the dispatcher's non-negative guard (`PRODUCT_STOCK_CONFLICT`). `minReorder`
is in pieces too, so the demo states it in packing sizes (`packing * 10`), and one product keeps a
point above its stock so the panel has a real row.

`/api/dashboard/summary` was the one low-stock reader that still read the cache: W17 moved the
reorder rule, the compliance dashboard, the digest and `/inventories/alerts/reorder` onto
`productStockService#lowStockProducts` and missed it. It now calls the same helper, so the panel and
the alerts endpoint cannot disagree; the payload dropped `packing`, which no product has.

The dataset carries the buying side too: two vendors, four raw materials (`DEMO-RM-001..004`) and
one manufacturing unit with its production house. Without them the purchase form's pickers are
empty and a bill cannot be filled at all. `manufacturingUnitSetupService` creates that unit and
warehouse in a transaction, so the seed writes the two documents directly rather than borrowing the
request path it is meant to exercise.

A purchase bill's destination is a manufacturing unit, but `Invoice.warehouseId` must name a
warehouse: finalization posts stock against it, and a unit id there answered `WAREHOUSE_NOT_FOUND`
for every bill the app wrote. `utils/purchaseDestination.ts` resolves the choice to the unit's
production house (`warehouse.manufacturingUnitId === unit._id`) and refuses a unit that has none
before the draft is written; `resolvePurchaseWarehouse` repeats the same resolution so bills
already stored with a unit id stay finalizable. Do not "fix" either half alone.

A dashboard query whose loader reads `can*` permissions must key on the permission status
(`utils/dashboardQueryKeys.ts`). A retained query only re-runs when its key moves, so a literal
key keeps the answer the loader gave before permissions arrived — the first paint read `₹0`
revenue beside `₹5.75L` of receivables until the screen was re-entered.

## The invoice a challan creates is a draft

`Create invoice` on a finalized sale challan writes an invoice with `status: 'draft'` and
`isFinalized: false`, inheriting the challan's `mode` — a quick sale is `pakka`. The invoice book
must therefore ask for every mode: it once pinned `mode=regular` and hid every invoice the app
itself produced, along with the detail dialog that owns the only Finalize control
(`tests/invoiceTypeFilter.test.cjs` holds the default). Nothing posts until **Finalize invoice** is chosen from the invoice row's
menu, which is also what adds the amount to the customer's balance — so between the two actions the
goods have left and the books have noticed neither the revenue nor the receivable. `e2e/tests/04-*`
asserts the ledger on a receipt (which posts on save) for that reason. Auto-finalizing on create
would post a journal for every mis-click, so this is a workflow choice to keep, not a bug to fix.

## Feature flags and credit control

`server/utils/featureFlags.js` reads each switch from the environment. A boolean switch is on
only for the exact value `true` — a typo leaves the feature off rather than half on. The six
ledger switches (`LEDGER_COGS_ENABLED`, `LEDGER_PRODUCTION_POSTING_ENABLED`,
`LEDGER_STOCKTAKE_POSTING_ENABLED`, `LEDGER_GRN_ACCRUAL_ENABLED`,
`LEDGER_MR_INCENTIVE_ENABLED`, `LEDGER_CAMPAIGN_SPEND_POSTING_ENABLED`) and
`PAYMENT_RUN_ENABLED` all default off; `ledgerSafety()` names the one unsafe combination
(COGS on without production) and the production preflight refuses it. The mode switches
(`CREDIT_CONTROL_MODE`, `CONSENT_ENFORCEMENT_MODE`, `THREE_WAY_MATCH_MODE`, `DLT_TEMPLATE_MODE`,
`MFA_ENFORCEMENT`, `DOCUMENT_TOTALS_MODE`) each state their default and their fallback for an
unrecognised value, and the fallbacks differ on purpose: a typo must not remove a control, and
must not start refusing documents either. `CLIENT_ERROR_REPORTING` is the exception — on
unless the value is exactly `false`, because it is the only crash signal in the field.

Credit control has three entry points that must stay in step: challan creation, the Sales
Workspace fulfil path (`salesOrderService.createDraftFulfillment`), and challan finalize —
the last is the one that moves stock, so it re-checks even when the draft passed. All three
call `creditControlService.assessDispatch`; none of them re-implements the rules. A blocked
dispatch answers `409` with `code: 'CREDIT_BLOCKED'` and a `reasons` array; the client turns
that into one sentence through `admin-crm/utils/creditBlock.ts` rather than showing
"Request failed".

## The dashboard's money is one request

`GET /api/dashboard/financials` (`services/dashboardFinancialsService.js`) answers the period
revenue, the financial-year monthly series, the stock-value estimate and `hasSales`. Before it
existed the screen read both invoice books and the credit-note register and reduced them in the
browser, so the first paint cost grew with history.

- Revenue and the monthly series are aggregates. The stock-value estimate is not: it prices each
  sale line at the most recent purchase rate on or before that sale — an as-of join on
  `(date, createdAt)` per product. That reduction stays in JS over `_id`-cursor pages (see
  `eachPage`), so peak memory is one page. An `$lookup` per sale line would express it and be far
  harder to keep equal to the rule.
- The rules were frozen before the move: `__tests__/fixtures/dashboardFinancials.fixture.js` holds
  the documents, and the expected numbers in `__tests__/dashboardFinancialsParity.test.js` were
  produced by running the retired client helpers over it. Do not "simplify" the fixture.
- Period bounds are IST calendar months via `utils/istDate`. The retired browser rule used the
  browser's local month, which put an invoice at 00:30 IST on the 1st in the previous month
  whenever the browser ran in UTC. A test pins that boundary.
- The monthly chart deliberately does not net credit notes; revenue does. That asymmetry is
  pinned by the fixture, not an oversight.

## Reading less: the two read ratchets

`server/scripts/measure-unbounded-reads.js` counts `find()` calls on collections that grow with
every transaction. The count is split in two because the fixes are not interchangeable: a read
that **returns a list** is fixed by a cap, a read whose rows the handler **sums** is not — a cap
there returns a smaller, correct-looking, wrong number with no error. 25 list / 59 totals at the
time of writing, with separate baselines in `__tests__/unboundedReadBaseline.json`. Capping a
totals read does not make its number fall; the sum has to move into the database first.

The pattern for that move, from the party statement (`services/partyLedgerPipeline.js`):

1. **Freeze first.** `__tests__/partyLedgerCharacterisation.test.js` captured the money rules
   before anything changed. It found one rule I had backwards — on a vendor statement a debit
   note is a debit, the opposite column from the customer side.
2. **Rewrite, then prove equality.** `__tests__/partyLedgerPipelineParity.test.js` runs the JS
   implementation and the aggregation over the same documents in a real in-memory MongoDB and
   fails on any difference. The JS version stays as the executable specification until the
   parity test has earned its retirement.
3. **`$unionWith` is not tenant-scoped.** The tenant plugin only scopes the outer aggregate, so
   every unioned sub-pipeline carries its own `firmId` match. `$lookup` needs the same
   treatment. A test that seeds a second firm is the only thing that catches this.
4. **A lookup that feeds a rule must not inherit the rule's own filter.** The note lookup had
   to resolve against the full invoice set, not the cash-filtered one, or the cash-exclusion
   rule could not see the note it was supposed to hide.

## Forwarding a payload into a model

`validate()` sets `req.validatedBody` as well as `req.body`. A handler that spreads a whole
payload into a model reads `req.validatedBody`; a handler that reads individual fields keeps
using `req.body`. The mass-assignment ratchet (`__tests__/massAssignmentRatchet.test.js`) flags
any `...req.body` reaching a model and has no exemption for validated routes, so provenance has
to be visible in the code.

## Gates

Run the full server suite, not a handful of suites: `npx jest --silent` (~175s, 463 suites).
`__tests__/massAssignmentRatchet.test.js` failed on a phase whose gates ran four suites and
passed, and only surfaced when the full run happened two phases later.

## Listing rows

`utils/listWindow.js` is the only way to answer a list. The window is not opt-in: a caller that omits
`page`/`limit` still gets one page, plus `X-Total-Count`, and the paging envelope appears only when the caller
asked for it. Screens that page use `useRetainedList` and pass `page`/`limit`; screens that do not get a bare
array and no count, so migrate them rather than widening the default.

A page that feeds a firm-wide tile must carry that total in its envelope. The dashboard's
marketing tab prints budget, spend and a campaign count for the whole firm, so
`GET /campaigns?page=1&limit=50` answers `totals: { campaigns, budget, spent }` summed in the
database over the same filter; the client prints `items` and reads the tiles from `totals`, and
`tests/listWindowAudit.test.cjs` fails if the tab reduces the page it was given. A number summed
from a page is right until the firm has 51 campaigns and wrong after that, with nothing to
report it. Revenue, leads and the per-channel block come from `GET /campaigns/analytics`, which
needs `campaign:analytics`; the list route strips `analytics` from every row, so a
`campaign:view`-only reader sees those figures as a `StatusNote`, not as zeroes.

Put the window on the `find` statement. `let q = X.find(f); if (paged) q = q.skip().limit()` is windowed, but
the ratchet cannot see it, and the version with an `if (!paged) return res.json(await q.lean())` branch is
genuinely unbounded. `.limit()` before `.skip()` is fine - Mongo applies them as separate fields.

Never cap a list that a client sums. The dashboard derives purchase and sales totals from
`/invoices/sales` and `/invoices/purchases`, so both still answer in full; the fix is a summary endpoint that
sums in the database, not a smaller page.

An endpoint that both returns rows and reports a total over them needs both halves moved at once:
`GET /api/sample-conversions` pages the list (`readListWindow`, sort ends with `_id`) and answers the
four summary numbers from one `$group` over the same filter, so the conversion rate reads "25 of 80"
while page one draws two rows. The client then reads the denominator from `total`, never from
`records.length` — `headline()` in `features/sampleConversions/sampleCopy.ts` is the place that rule
is written down, and `tests/sampleConversions.test.cjs` holds it.

## Unbounded reads

`scripts/measure-unbounded-reads.js` counts `.find()` on collections that grow with every transaction. Run it
with `--list` to see each site. Two buckets, and they are not interchangeable:

- **list** — the endpoint returns the rows, so a cap is the fix. This bucket is empty and a test asserts it
  stays empty: window the read, do not add a baseline entry.
- **totals** — the handler reduces the rows, so a cap returns a smaller, wrong number with no error. The fix is
  to move the sum into the database, as `partyLedgerPipeline` and `invoiceAgingPipeline` do.

Markers, on the line above the `find`:

- `// unbounded-ok: <reason>` — not actually unbounded (ids from the page above, a single document's children).
  Leaves the count entirely.
- `// totals-ok: <reason>` — a totals read whose reduction happens in a service, so the shape test cannot see
  it. Keeps it in the totals count.

`admin-crm/scripts/list-window-audit.cjs` reads each call's arguments by name, so a site that windows
with positional literals — `getRawMaterials(undefined, true, search, 1, 50)` — still counts as
unbounded. Move its row from the unbounded table to the bounded one with the reason written down;
deleting the row fails `tests/listWindowAudit.test.cjs`, which compares the doc against the scan.

A read that must see every row (`/payments/reconciliation`, the party-balance check) is not a list
read, so it is not capped — it is paged: `utils/pageThrough.eachPage` pulls 1000 at a time and the
reducer folds each page and drops it (`createPaymentAllocationReconciler` in
`services/paymentAllocationReconciliation.js`, `createPartyBalanceReconciler` next to it). The
measurer counts a cursor handed to `eachPage` as bounded, so a site that really is paged leaves the
count; `__tests__/paymentAllocationReconciliationPaging.test.js` is the parity proof across page
boundaries.

A report whose *rows* are the payload is a list, even when it also states a total: the commission
ledger (`services/commissionLedger.js`) windows the orders with `readListWindow` and sums the period's
money in the aggregation, so a page never changes what `total` means. The per-order rate is built
into the pipeline as one `$switch` over the rules in the order the query returned them, which is how
the JS mapper picked a rule ("first match wins", global before personal) — `__tests__/commissionLedgerParity.test.js`
holds the mapper as the specification, including a slab boundary at exactly `min`.

When a list is windowed, its sort must end with `_id`. Sorting by a non-unique key lets `$skip`/`$limit` put a
row on two pages or on none, and nothing reports it.


## Permissions: the catalogue is a claim, not a fact
- `server/utils/permissions.js` is the single catalogue; `admin-crm/utils/permissionKeys.ts` is generated from it (`node scripts/generate-permissions.cjs`). Never hand-edit the client file.
- `server/__tests__/permissionEnforcement.test.js` fails when a catalogued permission is read by no file under `routes/`, `middleware/`, `services/`, `utils/` or `src/`. Seeds and scripts are excluded on purpose: a bundle is a grant, not a check.
- A permission can be enforced by omission rather than by `authorize(...)`. `inventory:viewValue` works by stripping cost fields in `utils/valueVisibility.js`; `campaign:analytics` works by deleting the `analytics` block from campaign responses. Grep for the string, not for the middleware.
- When you strip a field server-side, make the client read it as optional (`campaign.analytics?`) and gate the block on the same permission, or the hidden field becomes a render crash.
- Cash is not a role permission. `canAccessCash` is a per-user flag on the token, set from the staff screen, and no bundle can grant it. Do not add `cash:access` back.
- Client-side, `tests/permissionUsage.test.cjs` scans `app/`, `features/`, `screens/`, `components/`, `utils/` and `constants/`. Its unreferenced list may only shrink; gating a screen means removing the entry, not leaving it.

## Consent
- Marketing messages resolve the recipient through `services/consentService.js` before sending: `resolvePartyByPhone` in `utils/whatsappService.js` (and therefore the SMS fallback behind it), `resolvePartyByEmail` in `services/emailService.js`. Pass `purpose: 'transactional'` for service mail (password reset); a missing or withdrawn grant refuses anything else, and a refusal writes no message log because nothing was sent.

## Branches: cut before the first edit
The stack is one PR per workstream, each cut from the previous one. `git switch -c ws/t<N>-<slug>` **before**
touching a file: twice a workstream was committed onto the parent branch, which silently rewrites an open PR.
Recovery is `git branch ws/tN-<slug>` at the new commit, `git reset --hard <parent>`, then
`git push --force-with-lease` for both branches.

## Two generated files fail late
Both are checked by client tests, so the server suite stays green while they rot:
- `admin-crm/utils/permissionKeys.ts` — regenerate with `node scripts/generate-permissions.cjs` **from `admin-crm/`**
  after editing `server/utils/permissions.js`. A new catalogue permission also needs a bucket in
  `admin-crm/tests/permissionUsage.test.cjs` (`ENDPOINT_ONLY` when no screen reaches it yet).
- The README count block — `node scripts/update-readme-counts.js` **from the repo root** after any test count moves.

## The financial year has one owner, and every read is bounded
Two ratchets catch a new service that looks reasonable:
- `__tests__/financialYearOwnership.test.js` fails on `getMonth() >= 3` (or `month >= 3`, `fyStartYear`…)
  anywhere outside `server/utils/istDate.js`. Use `financialYearIST(value)` for the label and
  `financialYearBoundsIST(value)` for the bounds; a local copy puts 00:00–05:30 IST documents in the
  wrong year.
- `__tests__/queryBoundsRatchet.test.js` counts `Model.find` calls with neither `limit()` nor a
  bounded filter. A per-vendor loop that reads two collections is fine, but the vendor list that
  feeds it still needs `.limit(...)` — 500 is the house number for "all of a master".

`npm test` in `server/` takes about nine minutes; run it in the background
(`npx jest > /tmp/log 2>&1 &`) and poll, rather than blocking the terminal.

## A write invalidates its own router, and that is not enough

`ApiClient.invalidateMutation` keys on the first URL segment, so a `POST /sales-workflow/quick-sale`
dropped the `sales-workflow` and dashboard entries and left `/challans?...` cached for the rest of
its 45 s TTL. The Sales workspace reloaded after the sale and repainted the pre-sale list: the
document it had just created was missing from its own screen, and the tab badge disagreed with the
"n results" chip beside it. `RELATED_CACHE_DOMAINS` in `utils/api/client.ts` now names the read
routers each write router makes stale, and `tests/apiCache.test.cjs` pins the cross-router case.
A new write path that lands a document in another router's list belongs in that map.

Corollary: `useRetainedQuery.reload()` does not bypass the transport cache. A screen that writes and
then reloads only sees its own document if the write invalidated the key it reloads.

## A bounded read is bounded at the query, not at the reduce

`resolveIssuePacking` picked the FEFO lot with `InventoryEntry.find(filter).lean()` and sorted in
JS. Correct, and `queryBoundsRatchet` still counted it: the ratchet reads the `find` call, not the
intent. `.sort({ expiryDate: 1, mfgDate: 1, _id: 1 }).limit(50)` keeps the same answer — the
earliest lot is inside any window of the soonest-expiring ones — and the count stays at 156.
Regenerate `docs/PERFORMANCE_QUERY_INVENTORY.md` with `--write` in the same commit.

## e2e: one command for the environment

`node e2e/scripts/run-local.cjs` seeds, starts the API and the export server on 5000/12001, runs
Playwright and kills both. It refuses to run while either port is busy, so stop the dev API first.
`e2e/tests/03-quick-sale.spec.ts` is the write flow: it asserts the `201`, the toast's challan number,
and that the challan is in the Challans tab afterwards — the assertion that catches the stale-cache
bug above.

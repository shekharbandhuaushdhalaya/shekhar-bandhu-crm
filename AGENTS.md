# Working notes for agents

Two apps: `admin-crm/` (Expo / React Native, shipped as web) and `server/` (Express + Mongoose 9).

## Commands
- Frontend typecheck: `cd admin-crm && npx tsc --noEmit`
- Frontend tests: `cd admin-crm && node scripts/test-frontend.cjs` (compiles the files it needs into `.test-dist/`; do not `require` those files directly without a build)
- Frontend web bundle: `cd admin-crm && npx expo export --platform web`
- UI conformance: `cd admin-crm && node scripts/ui-conformance.cjs` (`--update` rewrites `tests/ui-conformance-baseline.json`; the counts are a ratchet and may only go down)
- Server tests: `cd server && npx jest <path>` for a single suite, `npx jest --forceExit` for all

## Gotchas
- About nine server suites (`mr*`, `*integration`, `challanConcurrency`) start `mongodb-memory-server`, which fails in this sandbox with `MongoServerSelectionError: Missing required sub-document 'driver'`. Those failures are environmental, not code.
- Mongoose 9: `schema._indexes` is an array of `[fields, options]`, so `schema.removeIndex('name_1')` silently does nothing. Pass the field spec (`schema.removeIndex({ a: 1 })`). Inline `unique: true` is synthesised from the path and is only retired by clearing `schema.path(name)._index`.
- `utils/tenantPlugin.js` rewrites unique indexes to `firmId + fields`; `__tests__/tenantIndexScope.test.js` fails if a global unique business index reappears.
- All money/date formatting goes through `admin-crm/utils/format.ts`; a `toLocale*` call in a screen fails the conformance test.
- UI conventions (page anatomy, dialogs, toasts, tokens) are in `docs/UI_STANDARDS.md`. Read it before touching a screen's chrome.
- `ui-conformance.cjs` fails any screen over 1,200 lines. Splitting one: `scripts/extract-step.cjs` lifts an `{activeStep === 'stepN' && (...)}` block out, `scripts/wire-props.cjs <screen> <component> <Name>` then fills the new component's Props from tsc diagnostics and rewrites the call site. wire-props types setters as `(value: T) => void`; widen to `Dispatch<SetStateAction<T>>` when the JSX uses updater functions, and check any prop whose name collides with a DOM global (`name`, `title`, `status`) — it silently resolves to the global instead of erroring.

## Known drift (audited 2026-12-10)
- `Customer.tradeCategory` is derived from `partySubType` by a `pre('validate')` hook (`utils/partyTaxonomy.js`) and must not be set by callers; `npm run migrate:trade-categories` backfills documents written before that hook existed.
- `validate()` returns `code: 'VALIDATION_ERROR'`; hand-rolled 400s mostly return only `error`. No screen branches on `code` yet, so add one where a screen needs it rather than backfilling ~180 handlers.
- Web auth: the access token is an in-memory Map entry (`utils/storage.ts`); the refresh token is an httpOnly `sb_rt` cookie scoped to `/api/auth` (`server/utils/refreshCookie.js`), set on login, MFA verify and rotation. Boot trades the cookie for an access token and rebuilds the profile from `/auth/me`. Native keeps the body token in AsyncStorage. Never write the refresh token to web storage.
- Page content uses `Layout.contentMaxWidth` (1440) from `constants/theme`; the dashboard is the only full-bleed screen.
- Pagination is consistently bounded (`limit` 1..100, or 1..500 for batch productions); `?limit=` is not an unbounded lever anywhere I checked.
- Zod 4 `.partial()` still materialises `.default()` values, so a `PUT` that re-parses `req.body` with `schema.partial()` overwrites every omitted field with its default. `validate()` already strips unsupplied keys; handlers must then apply only those keys (`Object.fromEntries(Object.entries(parsed.data).filter(([k]) => supplied.has(k)))`, as `routes/inventory/products.js` does). Fixed in customers, vendors, warehouses, complaints and medicalReps; `__tests__/partialUpdateFieldPreservation.test.js` guards it.

## Role workspaces
- One Expo app, four shells. `RolePermission.workspaceProfile` (`office|mr|factory|accounts`) picks the shell; `Firm.settings.workspaces.enabled` gates the whole thing and defaults off, in which case every caller resolves to `office`.
- Resolve the profile only through `server/utils/workspaceProfiles.js#resolveWorkspaceProfile` and `admin-crm/utils/workspaceProfile.ts`. Do not read the stored value directly: the flag-off fallback and the unknown-value fallback live there.
- `APP_ROUTES` entries without `profiles` are office-only. Adding a route to an MR/factory shell means adding `profiles` plus a permission guard; `tests/workspaceProfile.test.cjs` asserts the registry only names known profiles.
- Cost fields are stripped server-side by `utils/valueVisibility.js` for roles without `inventory:viewValue`. It fails closed when `getRolePermissions` is absent, so middleware stubs in tests cannot leak values.
- Role bundles are seeded by `server/scripts/seed-workspace-roles.js` (dry-run unless `--apply`). Design notes and the deferred row-scoping work are in `docs/ROLE_WORKSPACES.md`; the wider gap list is `docs/PROJECT_GAP_ANALYSIS.md`.

## Client structure (2026-12)
- `admin-crm/utils/api.ts` is a barrel. Transport lives in `utils/api/client.ts`, shared helpers in `utils/api/core.ts`, and each surface in `utils/api/domains/*.ts`. A domain file both exports `this: ApiClient` functions and augments the `ApiClient` interface at the bottom; adding a method means editing both, and `tests/apiRegistry.test.cjs` fails if a domain method bypasses the shared `request`.
- Screens must call the API through that client. `node scripts/ui-conformance.cjs` has a `direct-fetch` rule; the two public verification screens are the only place raw `fetch` is allowed (they are unauthenticated by design and live in `components/`).
- Invoice maths (line amounts, GST split, freight/cartage, round-off) lives in `admin-crm/utils/invoiceMath.ts` and renders through `components/InvoiceTotals.tsx`. Do not re-derive totals inside a screen or modal.
- Offline writes go through `utils/offlineQueue.ts` + `utils/useOfflineWrites.ts`; MR visits and factory stage completion both enqueue on a retryable failure. Reuse `isRetryableWrite` rather than inventing a new predicate.
- `server/__tests__/routeValidationCoverage.test.js` ratchets mutation routes that read `req.body` without `validate(schema)` at 0. It skips routes with no body, handler-level `safeParse`, and retired/`410` endpoints. Never raise the constant.
- Route schemas are shape-only and `passthrough()`: they type known fields and leave business rules (and their domain codes) in the handler. Do not "simplify" a handler's checks into a schema — clients and tests assert codes like `RECALL_INITIATION_EVIDENCE_REQUIRED`.
- `routes/procurement/purchaseOrders.js` used to register every path twice behind a stray `module.exports`; Express serves the first match, so a second `router.<verb>` for an existing path is dead code. Check with `grep -c "module.exports = router" <file>` before adding routes.
- Signature-verified webhooks (`/finance/payment-gateway/webhook`, `/operations/courier-tracking/webhook`) HMAC `req.rawBody`, captured by the `verify` hook on `express.json` in `server.js`. Their schemas stay open (`z.object({}).passthrough()`); a schema that rewrites the body cannot break the signature, but never compute the HMAC from `JSON.stringify(req.body)`.

## Style extraction workflow (2026-12)
- Inline-style work goes file by file, and each file ends with the same three steps: `node scripts/ui-conformance.cjs --update`, `npx eslint . --prune-suppressions`, `npm test`. The conformance suite asserts the baseline only shrinks, so a file that is not re-baselined fails `npm test` with "Fixed violations still in the baseline".
- Extracting a literal to `styles.*` can orphan a binding that only the removed JSX used (a computed margin, a `productPrice`, a prop). `tsc --noEmit` catches the types but not unused destructuring; `npx eslint .` reports `no-unused-vars` only once the file's suppression count is exceeded, so read the count in `eslint-suppressions.json` before assuming a clean file.
- Prefer a component over a style file when the repetition carries logic. The eight QC cells in `BatchProductionsTab` became `QcParam` because the pass/fail tint was duplicated per batch; `RawMaterialModal`'s section wrappers only needed names in `manufacturingStyles.ts`.
- One metric idiom and one chip idiom: `MetricTile` for every headline number, `FilterChip` for every date/snapshot selector, `Panel` for every section. Both analytics tabs were rebuilt on these; a new dashboard surface should start from them rather than from a hand-built card.
- Naming a label (`styles.fieldLabel` / `styles.inputLabel`) next to an input trips the `hand-label` conformance rule. That is the intended signal: wrap the pair in `FormField` instead of naming the label.
- Extracting a dialog into its own file moves its structural tests with it. `tests/workspaceAccessibility.test.cjs` matches `<AppModal ... onClose={...}` by path, so `StageActionModal.tsx` had to be added to that case list; a stale path fails `npm test` even though the behaviour is unchanged.
- When a new dialog needs props that the parent types loosely (`any[]`), type the child properly and cast once at the read site (`batch as unknown as BatchBasisView`) rather than repeating `any`. `@typescript-eslint/no-explicit-any` is an error, not a warning.
- One border colour per surface. `colors.border + '30'`, `borderLeftWidth: 4` accent bars and shadow-plus-border cards are what make a dense table look busy; the inventory row, its expanded breakdown and the error box each lost one of these.
- Theme colours must arrive through `useStyles(createStyles)`. A module-level `StyleSheet.create` that reads `LightColors` freezes light mode, and a class component cannot call hooks at all: export `ThemeContext` from `utils/themeContext` and read it with `static contextType = ThemeContext; declare context: ThemeContextValue | undefined` (see `components/ErrorBoundary.tsx`).
- Alpha comes from `withAlpha(color, alpha)`, never `colors.x + '14'`: 302 sites still concatenate, and the suffix breaks as soon as a token is an `rgba()` string or a dark-mode value that is not six-digit hex.
- There is no shared *dense* table yet. `DataTable` is the paged ledger; a small nested table currently copies `tableCellContainer`/`tableHeaderCellContainer`, which are byte-identical in eight `*Styles.ts` files. Do not add a tenth copy — `DetailTable` is the planned primitive.
- `FormField` owns every control label, its required marker and its `aria-describedby`. A label above a *group* of controls (a segmented selector, a gallery) stays plain text under `groupLabel`; the two names must not merge. `tight` drops the field's own bottom margin inside a spaced row, `layer` sets the stacking order a dropdown needs, and the shared row shims live in `constants/layout.ts` as `FieldLayout`.
- Amounts render `<Money value={…} />`, never `{formatMoney(x)}` in JSX; `hand-money-node` counts the latter. `formatMoney` stays for strings — print HTML, chart labels, `value` props.
- Dead style keys cannot be found by name alone: every `*Styles.ts` module exports the generic `createStyles`, so a corpus-wide `.key` scan marks a key live if *any* module's copy is used. Attribution needs the module's importers (or an AST pass). `styles[GROW_STYLE[grow]]` in `CompanySettingsTab` is the one string-indexed access — protect those four keys.
- A `<select>` on web is a DOM node, so CSS-only properties (`outlineWidth`, `cursor`) belong in a style factory exported from the feature style module (`webSelectStyle(colors)`), not in a `StyleSheet.create` entry and not in an array style, which does not type-check against `CSSProperties`.

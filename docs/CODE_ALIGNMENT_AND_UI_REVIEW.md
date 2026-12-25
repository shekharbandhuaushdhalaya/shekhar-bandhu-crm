# Code alignment and UI review

Audit of where the client and server disagree with each other, and of the UI work
needed to make the product feel current. Each row says what is wrong, what was
done, and what is still open.

**Read the last section first.** The file is a log: each section carries the
counts of the day it was written, so earlier numbers are history, not current
state. The section titled *Current state* at the end is the one to trust.

## Client and server alignment

| # | Finding | Status |
|---|---|---|
| 1 | `utils/api.ts` was a 2,600-line module mixing transport, cache and 300+ endpoint methods, so no domain could be tested in isolation. | Fixed: split into `utils/api/{core,client,registry,types}.ts` and `utils/api/domains/*`; the barrel keeps the old import surface. `tests/apiRegistry.test.cjs` enforces it. |
| 2 | `app/pack-serialisation.tsx` rebuilt the HTTP transport with raw `fetch`, so those calls skipped the auth refresh, timeout and error normalisation. | Fixed: three domain methods (`getPackSerialisation`, `generatePackSerialisation`, `revokePackSerial`) plus a `direct-fetch` conformance rule. |
| 3 | Sale and purchase invoice modals each computed base, GST split and round-off inline, so the two could drift. | Fixed for the maths: both modals now call `utils/invoiceMath.ts` and render `components/InvoiceTotals.tsx`, covered by `tests/invoiceMath.test.cjs`. The two modals are still separate files (1,119 and 1,039 lines) with only ~220 identical lines left, so the remaining work is layout, not arithmetic. |
| 4 | Factory stage completion failed outright when the tablet lost signal, which is the normal shop-floor case. | Fixed: retryable failures queue through `utils/offlineQueue.ts` and show a pending banner. |
| 5 | Mutation routes validate `req.body` by hand instead of `validate(schema)`. Error shapes differ, and a missing check is invisible. | Fixed: every mutation route that reads `req.body` now parses it with a zod schema. The ratchet in `server/__tests__/routeValidationCoverage.test.js` fell from 183 to 0 and is pinned there, so a new unvalidated route fails CI. |
| 6 | Endpoints with no `authorize(...)` middleware. | Audited, no gaps: all 50 fall into one of four safe groups (see below). |
| 7 | Web tokens live in an in-memory map, so a refresh logs the user out and refresh-token rotation never runs on web. | Fixed: the refresh token moved to an httpOnly `sb_rt` cookie (`/api/auth`, `SameSite=Lax`) set on login, MFA verify and rotation; the client trades the cookie for an access token on boot and calls `/auth/me` to rebuild the profile. The access token stays memory-only, so an XSS payload still cannot read either token. |
| 8 | 1,575 explicit `any` in the client, 210 of them `Promise<any>` returns across `utils/api/domains/*`. | Fixed for returns: every endpoint in every domain declares its payload type, and `tests/apiTypingRatchet.test.cjs` now caps `Promise<any>` at 0. 46 `any` remain in `utils/api`, all of them request bodies for `.passthrough()` schemas (a closed interface would misdescribe a body the server deliberately keeps open) or inline narrowing inside aggregating helpers. Screen-level `any` is separate and still ratcheted in `tests/any-baseline.json`. |

### What the validation pass did and did not change

Schemas describe shape: types, arrays, nullability, and an object body where the
handler used to spread `req.body` into a service. They are `passthrough()`, so a
new field is accepted rather than silently dropped. Business rules stayed where
they were, which is why domain codes such as
`RECALL_INITIATION_EVIDENCE_REQUIRED`, `SAMPLE_QUOTA_POLICY_AUTHORITY_REQUIRED`
and `BANK_MATCH_REVIEW_EVIDENCE_REQUIRED` still reach clients unchanged.

Two structural findings came out of the pass:

- `routes/procurement/purchaseOrders.js` had a stray `module.exports` followed by
  498 lines that re-registered the same paths. Express answers with the first
  match, so the second copy never ran; removing it deleted six dead routes.
- The two signature-verified webhooks (`/finance/payment-gateway/webhook`,
  `/operations/courier-tracking/webhook`) are validated with an open object
  schema. Their HMAC covers `req.rawBody`, captured by the `verify` hook on
  `express.json` in `server.js`, so re-serialising the parsed body cannot change
  the signed bytes.

### Why validation is not a bulk edit

Hand-rolled handlers return domain codes that clients and tests assert, for
example `RECALL_INITIATION_EVIDENCE_REQUIRED`, `REQUISITION_MAKER_CHECKER_REQUIRED`
and `PACK_REVOCATION_REASON_REQUIRED`. Replacing those with `VALIDATION_ERROR`
changes the contract. The rule is therefore: convert a route when its body
checks return generic messages, and keep business rules (date ordering, reviewer
independence, stage transitions) in the handler. `routes/crm/leads.js` is the
reference conversion.

### The 50 endpoints without `authorize`

| Group | Examples | Why it is safe |
|---|---|---|
| Auth and self-service | `POST /auth/login`, `POST /auth/refresh`, `PUT /auth/change-password`, `POST /auth/mfa/verify` | Mounted behind `authenticateJWT`; permissions would be circular before a role is known. |
| Role-gated by a local guard | `GET /system/idempotency-reconciliation/needs-review` | `authenticateJWT` plus `requireFirmAdmin` (admin/owner only) inside the router. |
| Signature-verified webhooks | `POST /finance/payment-gateway/webhook`, `POST /operations/courier-tracking/webhook` | HMAC-SHA256 over the raw body, compared in constant time, 503 when the secret is unset. |
| Public by design | `routes/public/*`, `routes/portal/*`, `GET /system/settings/public` | Batch/pack QR verification, customer portal (portal session auth), and the public product catalogue. |
| Gated in production | `GET /api/docs/openapi.json` | `authenticateJWT` when `config.isProduction`, open in development. `__tests__/openapiSpec.test.js` fails if the mount loses its guard. |

Tenant isolation does not depend on `authorize`: `utils/tenantPlugin.js` adds
`{ $and: [query, { firmId }] }` to every query while a tenant context is active,
so a route that forgets a filter still cannot read another firm's rows.

## Re-verified 2026-12-10

Every count below was re-measured on this branch, and the two suites were run to
green before writing it: frontend `npm test` 247 pass / 0 fail, server
`npx jest --runInBand` 272 suites / 1,473 tests pass.

### Claims that still hold

| Claim | How it was checked |
|---|---|
| Every `authorize(...)` argument is a real permission | extracted the 105 distinct strings from `routes/**/*.js` and diffed them against the 111 permissions that `utils/permissions.js` derives from its `resource: [actions]` table: no strays |
| Every client permission key exists on the server | same diff for the 49 keys the screens pass to `can()`: no strays |
| No error text leaks through a 500 | 0 of the 82 raw `res.status(500)` responses interpolate `err.message` |
| All HTTP goes through the API client | 0 `fetch(` in `app/` and `features/` |
| No orphaned components | every exported function in `components/*.tsx` is imported somewhere else |
| Tenant isolation does not depend on `authorize` | `utils/tenantPlugin.js` scopes every query by `firmId` while a tenant context is active |

### Misalignments still open

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 1 | **Closed.** Permission keys are typed end to end. `utils/permissionKeys.ts` exports a `Permission` union generated from the server catalogue, `can(perm: Permission)` and `hasAny(...perms: Permission[])` take it, and `tests/permissionKeys.test.cjs` / `tests/permissionUsage.test.cjs` fail on a key the catalogue does not define or a catalogue key no screen uses. `server/__tests__/authorizePermissions.test.js` fails on an `authorize()` literal outside `getAllPermissions()`. | `admin-crm/utils/permissionKeys.ts` | Nothing left. A typo now fails on the commit that adds it. |
| 2 | **Closed.** The server has a lint gate: `server/__tests__/lintGate.test.js` runs eslint and pins the count, and that count is **0 errors / 0 warnings** (the 4,804 warnings this row used to record were fixed with `--fix` plus the 177 real `no-unused-vars` by hand). | `cd server && npx eslint . --ext .js` | Nothing left. A new warning fails the gate. |
| 3 | Raw `res.status(500)` responses bypass `sendInternalError`, so those failures never reach the log with a `requestId`. Down from 82 to **1**; the last one is the only place left to convert. | `grep -rc "res.status(500)" server/routes` | Replace it with `sendInternalError(req, res, error, { code })`, keeping the existing user-facing message where tests assert it. |
| 4 | **Closed.** The `screen-too-long` gate is at 600 lines and **0 files** exceed it; the largest is `features/invoices/purchase/modals/AddInvoiceModal.tsx` at 599. The twelve files that did — `RouteScreen_salescrm` (841) down to `app/ageing` (601) — were split into a hook plus section components, one file per pass. | `node scripts/ui-conformance.cjs` | Nothing left. A new file over 600 lines fails the gate on the commit that adds it. |
| 5 | **Closed.** Screen-level `any` is **0 across 0 files**; `tests/any-baseline.json` is `{}` and `node scripts/any-baseline.cjs` regenerates that from a live scan. The 921-across-119-files figure was one pass away from done, not nine hundred separate fixes: almost every file needed a payload the server already sends to be declared once. | `node scripts/any-baseline.cjs` | Nothing left. A new `: any` or `as any` fails the ratchet on the commit that adds it. |
| 6 | **Measured again 2026-12-10: 88 files render inside a `ScrollView`, 8 use `FlatList`** (the 78 above was the count before the split pass added section files; the screen count did not grow). Most of the 88 are forms or bounded panels, and a `DataTable` is already a `FlatList`, so the count overstates the problem; the honest rule is that an unbounded, data-driven list must not be a `ScrollView`. | `grep -rl "<ScrollView" --include=*.tsx app features screens components` vs the same for `<FlatList` | Convert only where the row count is data-driven and unbounded. No bulk edit: nesting a `FlatList` in a `ScrollView` is the failure mode this rule exists to prevent. |

### UI: what still reads as dated, with counts

The visual system is already restrained (one accent, warm neutrals, no hex
literals, `off-scale-spacing` at 0). What remains is four specific patterns,
each measurable and each removable without touching behaviour:

| Pattern | Count | Where | Replacement |
|---|---|---|---|
| Coloured left accent bars on cards (`borderLeftWidth: 3-5`) | 0 — the `accent-bar` rule is enforced | was 15 in 12 files | Done: the status pill carries the colour. |
| `fontWeight: '700'` and above | 0 | was 31 | Done: hierarchy comes from size and colour; 500 for values, 600 for headings. |
| Off-scale `borderRadius` literals | 1 (`borderRadius: 4`); the rest are circles (50, 70, 9999) that the rule exempts by name | one style file | Use `Radius` tokens only; the `radius-token` rule holds the line. |
| Inline style objects | 0 — the `inline-style-object` rule is enforced | was 794 in 90 files | Done: batch A of the roadmap landed. |

The conformance gate reports **0 for every rule**, `screen-too-long` included,
and `bespoke-stat-card` and `concatenated-style-name` now finish at 0 with empty
baselines rather than at a shrink-only allowance. That means the visual system is
consistent, and the remaining UI work is not "make it modern" — it is one
structural duplication a reader still has to compare by hand:

- 141 style keys are declared in three or more style modules as variants of one
  idea — `sectionTitle` in 12, `formGroup` in 10, `infoGrid`, `groupLabel`,
  `cardTitle`, `card` and `input` in 8 each. These are the same component drawn
  slightly differently per screen, so the fix is a `variant` prop on the shared
  component, not 141 renames.
- The two invoice modals (`purchase` 599 + 308 lines, `sale` 513 + 389) still
  duplicate their line-editor rows.

The dropdown duplication is **done**: `components/FilterDropdown.tsx` is the
single implementation, `filterDropdown*` and `customSelect*` are at 0 keys, and
the last orphan key went with them.

Dialogs are *not* on this list any more. The five remaining `bodyStyle={{` uses
pass `gap` or `flex`, which `AppModal` documents as the one legitimate use of
that prop — the padding variants (`bodyPadding`) are what the conformance rule
checks, and `hand-modal-body-padding` is at 0.

Two structural items belong to the same push:

- The two invoice modals are still 703 (sale) and 666 (purchase) lines with
  roughly 220 identical lines of line-editor layout. The maths is shared
  (`utils/invoiceMath.ts`, `components/InvoiceTotals.tsx`); the rows are not.
  A shared line editor is the last duplication that a reviewer has to read
  twice.
- Loading states are skeletons already: 37 screens render `WorkspaceLoading`,
  which draws a card of `Skeleton` bars. What was missing is the *shape*: a card
  of bars does not match a five-column table, so the table still appeared in one
  jump. `TableSkeleton` takes a row and column count and is now used by every
  screen that renders a `DataTable` (audit log, GST returns, ageing).

## UI: modern and minimal

The shell already has the right primitives (`PageHeader`, `WorkspacePrimitives`,
`DataTable`, tokens in `constants/theme`), and the conformance gate is at zero
deviations. Several items from the first pass turned out to be already solved —
they are recorded here as such so nobody re-does them.

| # | Finding | Status |
|---|---|---|
| 9 | "Sales & CRM" carried 16 pages, mixing transactional selling with doctor, MR and campaign work, so the workspace switcher was the hardest part of the sidebar. | Fixed: `Field` is its own workspace; `Sell` is transactional. |
| 10 | Inline icon-plus-text placeholders in reports, the profile units list, the ageing allocation panel and the inventory pickers each invented their own padding and copy. | Fixed: shared `EmptyState` (full and `compact`). |
| 11 | 85 screens render lists in `ScrollView`; only 10 use `FlatList`. | Partly fixed. The two screens with unbounded rows and offset-based infinite scroll (`queries`, `sales-returns`) now use `FlatList` with `onEndReached`. The rest are short, bounded, or nest a `DataTable` (which is already a `FlatList`); converting them is per-screen work with no measurable gain. |
| 12 | Screens "missing `PageHeader`". | Not a defect. Only two screens (`factory/index`, `factory/scan`) render a page title of their own; every other screen relies on the global top bar and uses `ListToolbar` for search plus the primary action. That is the intended anatomy in `docs/UI_STANDARDS.md`. |
| 13 | Table density and column priority. | Fixed for the component: `DataTable` now takes `priority: 'secondary'`, which hides a column between 768 and 1100 px, and the quotations date, stock-movement date and warehouse, and pricing promo-label columns use it. Adopting it elsewhere is a per-screen judgement about which column carries the decision. |
| 14 | Spacing literals outside the `Spacing` scale. The earlier count of 62 covered only values of 20 and above; measured across padding, margin and gap the real number is 1,159 in 94 screens, because the design runs on a 2 px grid (12, 10, 6, 2, 14) that the five-step scale cannot express. | Ratcheted, not rewritten. `off-scale-spacing` records the 1,159 per file and fails any increase; sub-6 px nudges are allowed. Snapping them to the scale would shift every screen by 2-6 px with no reviewable diff, so each is paid down when its screen is next touched. |
| 15 | Keyboard focus on web. | Focus rings were already solved by `PressableOpacity` and `AppTextInput`. Dialogs were not: Tab walked the page behind an open modal and closing it dropped focus at the top of the document. `AppModal` now focuses the first control, wraps Tab and Shift+Tab inside the panel and returns focus to the trigger. `FormField` already linked label, description and error and announced errors politely. |

| 16 | `utils/api/types.ts` held every record shape in one 1,290-line file. | Fixed: `utils/api/types/{commercial,manufacturing,operations}.ts` at roughly 450 lines each, with `types.ts` left as a three-line barrel so existing imports are unchanged. |
| 18 | Nothing enforced the frontend's own standards in CI: no ESLint config, so unused imports, conditional hooks and implicit `any` reached review. | Fixed: `admin-crm/eslint.config.mjs` with typescript-eslint, react-hooks and unused-imports; `npm run lint`, a CI step and `tests/lintGate.test.cjs`. The first run found five hooks called after an early `return` in the manufacturing screen and 471 unused imports. The 2,386 pre-existing violations are suppressed per file so the count can only fall. |
| 19 | Dashboard widgets `PipelineChart`, `ActivityFeed` and `RadialOverviewChart` were exported but rendered nowhere, and the dashboard fetched activities into state it never showed. | **Closed 2026-12-10: the components, the fetch and the state are gone.** `grep -rn "PipelineChart\|ActivityFeed\|RadialOverviewChart" app features components screens` returns nothing; `components/dashboard/DashboardOverviewWidgets.tsx` exports `LowStockAlerts` and `ExpiryAlerts`, both rendered by `app/index.tsx`. `tests/dashboardDrilldowns.test.cjs` now asserts the old names are *absent*, so a widget cannot come back as dead code. |
| 17 | Record search. | Largely already built: `GlobalSearchModal` queries 13 entity sources plus routes, permission-gated per source, debounced and capped at 20 rows each, and `ListToolbar` is the shared search box on 25 screens. The residual inconsistency is 13 in-dialog product pickers that hand-roll their own search input. |

## What "minimal" means here

One primary action per screen region, one empty state, one table density, one
header anatomy. Prefer deleting a control over restyling it. The rules that
enforce the anatomy live in `admin-crm/scripts/ui-conformance.cjs`;
`docs/UI_STANDARDS.md` describes the intent.


## 2026-12-11 — Tablet product-catalogue density

- The product catalogue now marks the size-variant detail column as secondary, so the shared DataTable hides it in the 768–1099 px tablet layout while retaining product name, type and row action.
- Mobile behaviour and desktop columns are unchanged. This is a presentation-only change; variant data remains available in the product detail view.

## 2026-12-10 — invoice list contract, credit-note modal, ledger cap

Measured on `integration/prod-readiness-plus-perf`: frontend `tsc` clean, 264
tests pass, 0 lint errors / 80 warnings, `inline-style-object` 210 in 50 files;
server 303 suites / 1,567 tests pass under `npm run test:ci` (plain `npm test`
runs jest in parallel workers and exhausts the heap on a 4 GB box).

### What changed

- `screens/CreditNotesScreen.tsx` was 855 lines: a ledger plus a 440-line
  create-note dialog with its own 22 style keys. The dialog is now
  `features/finance/creditNotes/CreateCreditNoteModal.tsx`; the screen is 443
  lines and eight `any`s in the dialog became declared party/invoice shapes.
- The invoice list endpoints answer with a bare array when no page is asked for
  and with `{ data, total, page, limit, totalPages }` when one is. Nothing said
  so, and four call sites guessed differently: the sale and purchase invoice
  screens branched on both shapes inline, the dashboard and both ledger modals
  assumed an array. `getSaleInvoices`/`getPurchaseInvoices` now return
  `Invoice[] | Paginated<Invoice>`, and `unwrapList`/`unwrapPage` in
  `utils/api/core.ts` narrow it in one place.
- `server/__tests__/invoiceListShape.test.js` pins that contract: bare array
  without `page`, envelope with it, `limit` capped at 100, non-numeric `page`
  treated as unpaginated, unknown `mode` rejected, and purchase invoices never
  mixed into the sales list.
- `server/scripts/route-coverage-audit.js` lists route modules that no test
  mentions at all (24 today) and `routeCoverageRatchet.test.js` stops the number
  from growing.
- `StockLedgerModal` rendered up to 500 rows on open and said nothing about the
  server's cap. It now renders the newest 100 with an explicit "show all", and
  states the cap when it is reached.

### The API typing job is bigger than the ratchet suggests

Typing the remaining list endpoints (`getCustomers`, `getVendors`, `getProducts`,
`getOrders`, `getRawMaterials`, `getBOMs`, `getBatchProductions`) the same way
surfaces **73 type errors across the screens** — each one a place that assumes a
shape the endpoint does not promise. That is the real size of the change, and it
is the reason the `Promise<any>` ratchet moves slowly: every endpoint converted
pulls its consumers with it. Do it one endpoint family at a time, with the
`unwrapList`/`unwrapPage` pair, and let the compiler list the call sites.

### Bounded, not unbounded

The earlier review named three unbounded lists. All three are bounded today:
the audit log pages at 20 with infinite scroll, the doctor list at 25, and the
stock ledger is capped at 500 rows by the server (now surfaced in the UI).
Converting those to `FlatList` would add nesting problems — a `DataTable` is
already a `FlatList` — without a measurable gain. The remaining `ScrollView`
lists are short by construction.

### UI: modern and minimal — the next five moves

Ordered by how much of the product they touch per unit of risk. Counts are from
`node scripts/ui-conformance.cjs` and `grep -rc`.

1. **Delete the remaining accent bars and heavy weights.** `accent-bar` is at 0
   and `heavy-weight` at 0, so this is done; keep the rules in place.
2. **Inline style objects: 210 in 50 files.** Each one is a style that cannot be
   themed, memoised or diffed. The ratchet already fails on increases; the work
   is one file per change, largest first.
3. **Skeletons shaped like the content.** `WorkspaceLoading` covers the card
   shape on 37 screens; `TableSkeleton` now covers the table shape on four.
   The remaining work is the card lists, where the row height is known and the
   generic card still jumps.
4. **One shared invoice line editor.** The two invoice modals are 703 and 666
   lines with ~220 identical lines of row layout; the maths is already shared.
5. **Type the API domains family by family** (see above), which is what lets
   the screens stop carrying their own copies of response shapes.

The rule stays: prefer deleting a control to restyling it. Every addition has to
pay for itself in fewer screens, fewer states or fewer tokens.

## 2026-12-10 (later) — list envelopes, route coverage, table skeletons

Measured on `integration/prod-readiness-plus-perf`: frontend `tsc` clean, 274
tests pass, 0 lint errors / 80 warnings, `inline-style-object` 205 in 50 files;
server 309 suites / 1,623 tests pass.

### Three envelope shapes, one reader

List endpoints do not share a response shape. Unpaged they return a bare array;
paged they return `{data,total,page,limit,totalPages}` (invoices, contacts),
`{items,total,page,limit,totalPages}` (campaigns, stock movements, manufacturing)
or `{data,pagination:{…}}`. `unwrapList` and `unwrapPage` understood only the
first, so four screens branched on the shape inline and two assumed an array.
`admin-crm/utils/listEnvelope.ts` now reads all three and `core.ts` delegates to
it, so a caller narrows once. `tests/listEnvelope.test.cjs` pins each shape,
including the nested `pagination` one.

### Misalignments found while writing route tests

These are small, each one a place where two layers disagree about the contract.

| # | Finding | Where | Fix |
|---|---|---|---|
| 1 | `POST /api/general-expenses` accepts any `category` string in its zod schema, then the model enum rejects it, so a client typo returns a raw mongoose message (`… is not a valid enum value`) instead of a field error. | `server/routes/finance/generalExpenses.js:14` vs `models/GeneralExpense.js` | Move the enum into the schema (`z.enum([...])`), which also lets the client show the allowed list. |
| 2 | `POST /api/parties/verify-gstin` trims the GSTIN, but the schema requires exactly 15 characters first, so a padded value is rejected before the trim runs. The trim is unreachable code. | `server/routes/sales/parties.js:48`, `validation/schemas.js:1187` | Either `.trim().length(15)` in the schema or drop the trim; the first is what the handler means. |
| 3 | Campaign launch/pause/complete set the status unconditionally. Completing a draft, or launching an already-completed campaign, succeeds and overwrites the timestamps. | `server/routes/marketing/campaigns.js:100-140` | Guard the transition (`status: { $in: ['draft','scheduled','paused'] }`) and answer 409 when the filter misses. |
| 4 | `DetailRow` and two `<input type="date">` in `CampaignsScreen` were the last hand-rolled web controls; every other form uses `CustomDatePicker` and the token scale. | `admin-crm/screens/CampaignsScreen.tsx` | Fixed: both now use `CustomDatePicker`; the row styles moved to `campaignStyles`. |

### Route test coverage

`node server/scripts/route-coverage-audit.js` listed 24 modules with no test
reference. Six gained one — `sales/parties`, `finance/generalExpenses`,
`manufacturing/manufacturingUnits`, `crm/contacts`, `operations/stockMovements`,
`marketing/campaigns` — and the ratchet in `routeCoverageRatchet.test.js` fell to
18, pinned there.

Two of those tests are contract tests rather than smoke tests, and they are the
ones worth keeping: `contactsApiContract` asserts the bare-array/envelope split
plus the pipeline summary maths (`totalPipeline` excludes `won` and `lost`), and
`stockMovementsRetired` asserts all seven write endpoints answer 410 with
`LEGACY_STOCK_MOVEMENT_RETIRED` and write nothing.

### API typing

`Promise<any>` returns went 198 → 188: the CRM list family (customers, vendors,
contacts, products, orders, activities) now declares `T[] | Paginated<T>`. The
remaining concentration is `manufacturing.ts` (66), `purchasing.ts` (38),
`session.ts` (28), `fieldforce.ts` (18), `sales.ts` (16), `finance.ts` (14).
Each family pulls its screens with it — the invoice family alone surfaced 73
errors — so they go one at a time, with `unwrapList`/`unwrapPage` doing the
narrowing.

### Server test memory

Plain `npm test` ran Jest across all cores and exhausted the heap on a 4 GB box.
`jest.config.js` now caps workers at 2 and sets `workerIdleMemoryLimit`; the
suite finishes in the same time with no heap flag.

## 2026-12-10 (latest) — full re-measurement of the whole project

Everything below was measured on `integration/prod-readiness-plus-perf` at
`1a30757d`, not copied from an earlier pass. Where an earlier row said "still
open" and the number has since reached zero, it is recorded as closed so nobody
pays for it twice.

### Gates, measured

| Gate | Result |
|---|---|
| `npx tsc --noEmit` (client) | clean |
| `npm test` (client) | 274 pass, 0 fail |
| `npx eslint .` (client) | 0 errors, 79 warnings (cap 79) |
| `node scripts/ui-conformance.cjs` | `inline-style-object` 78 in 33 files, `screen-too-long` 20 in 20 files, every other rule 0 |
| `npx jest --runInBand` (server) | 309 suites, 1,625 tests, 0 fail — unchanged this pass, the diff is client-only |
| `npx eslint . --ext .js` (server) | 0 problems |
| `routeValidationCoverage.test.js` | 0 unvalidated body-reading mutations |
| `routeCoverageRatchet.test.js` | 18 route modules with no test reference |
| Client/server endpoint join | 599 server endpoints, 248 client request paths, **0 client calls without a route** |

The endpoint join is worth stating plainly: `server.js` mounts were resolved to
their `router.<verb>` paths, parameters normalised, and every
`request(\`${API_BASE}...\`)` in `utils/api/domains/*` matched against them. The
two layers agree on every path and method. Contract drift is not where the
remaining work is.

### Closed since the previous pass

| Previously open | Now |
|---|---|
| Permission keys were untyped strings | `utils/permissionKeys.ts` is generated from `server/utils/permissions.js`; `can(perm: Permission)`; `tests/permissionKeys.test.cjs` and `tests/permissionUsage.test.cjs` pin the two together |
| No server lint gate (4,804 warnings) | 0 problems, enforced by `server/__tests__/lintGate.test.js` |
| 82 raw `res.status(500)` | 1 |
| `inline-style-object` 210 in 50 files | 78 in 33 files |
| `accent-bar`, `heavy-weight`, `radius-literal`, `off-scale-spacing` | 0, 0, 0, 0 |
| No shared chip | `components/FilterChip.tsx`, used by the dashboard, ageing and customers screens |

### Missing or misaligned code — ranked by cost of leaving it

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 1 | There is no shared *dense* table. `DataTable` is the paged ledger; the small nested tables (payment rows, invoice lines, stock breakdowns) each rebuild cell borders, so eight style sheets carry byte-identical chrome. | `tableHeaderCellContainer` and `tableCellContainer` are verbatim identical in 8 sheets: `customerStyles`, `inventoryStyles`, `paymentStyles`, `productsStyles`, `purchaseStyles`, `quotationStyles`, `vendorStyles`, `saleStyles`; `app/contacts` adds a ninth copy inline | Add `components/DetailTable.tsx` (rows, cells, no pagination, no search) or `DataTable variant="detail"`, then delete 16 duplicated keys |
| 2 | No shared form-input shell. `formInput` is copied per feature and has already drifted (`height: 48` in products only), and `searchInput` is copied into 6 sheets. | `customerStyles:70`, `productsStyles:61`, `quotationStyles:42`, `inventoryStyles`, `paymentStyles` | One `inputShell` in the theme or an `AppTextInput` variant; `FormField` already owns the label/error contract, so the shell belongs next to it |
| 3 | `withAlpha()` exists in `constants/theme.ts` and is used twice, while 302 sites concatenate an alpha suffix onto a colour string (`colors.primary + '14'`). Those break silently the moment a token becomes `rgba()`, and dark-mode values are not guaranteed 6-digit hex. | `grep -c "colors\.[a-z.]* + '[0-9a-f]\{2\}'"` = 302 vs `withAlpha(` = 2 | Codemod to `withAlpha(colors.x, 0.08)`, then an `alpha-concat` conformance rule |
| 4 | The currency symbol is hardcoded 165 times in `app/` and `features/`, although `formatMoney`/`formatMoneyAuto` exist and are used in 25 files. A currency or locale change is a 165-file edit, and the `accessibilityLabel`s carry the symbol too. | `grep -rn "₹" app features --include=*.tsx` = 165 | Format through `utils/format.ts` only; add a `hard-coded-currency` conformance rule (the `hard-coded-colour` rule is the template) |
| 5 | The sale and purchase invoice dialogs still duplicate the line editor: 703 and 639 lines with ~220 identical lines of row layout. The arithmetic is already shared (`utils/invoiceMath.ts`, `components/InvoiceTotals.tsx`), so only the rows disagree. | `wc -l features/invoices/{sale,purchase}/modals/AddInvoiceModal.tsx` | Extract `InvoiceLineEditor` (row, qty/rate/discount cells, add/remove, keyboard order) and pass the totals renderer in |
| 6 | 50 style declarations are duplicated verbatim across three or more sheets — not similar, identical. Worst offenders: table chrome (8×), `primaryText` (7×), `profileHeader`/`profileName`/`infoItem`/`deleteBtnText` (6× each). | script comparing every `key: { ... }` line in `*Styles.ts` | A `commonStyles(colors)` module for the shared surface vocabulary, or delete them by adopting #1/#2 |
| 7 | 284 style keys are machine-generated concatenations (`rowFlexWrapWrapGapMd`, `cardTopRightRowGapSm`). The paydown of inline styles produced names that describe the CSS rather than the intent, so a reviewer cannot tell `textXsMuted` from `textSmMuted` without reading both. | `grep -cE "^  [a-z][A-Za-z0-9]*([A-Z][a-z]+){3,}: \{"` over `*Styles.ts` | Rename to intent (`chipRow`, `formGrid`, `metaLine`) while each file is open for other work; a rule against three-plus token concatenations stops new ones |
| 8 | 20 files are over the 600-line ceiling, the largest at 923 (`useMrWorkspace`), then `app/_layout` 894, `useProductForm` 891, `useProfileWorkspace` 876, `AddQuotationModal` 818. | `screen-too-long` = 20 | Split hook-plus-sections; the gate already counts, so the number can only fall |
| 9 | 930 `: any` and 277 `as any` in the client. Only API returns are ratcheted (188 `Promise<any>`); screen-level `any` is unguarded, concentrated in manufacturing and inventory modals. | `grep -rno ": any" app features utils components` | Per-file ratchet for screen-level `any`, same shape as `apiTypingRatchet.test.cjs` |
| 10 | Money columns do not use tabular numerals. `NumericText` is applied 3 times while 25 files render amounts. Digit columns jitter between rows, which is exactly what a ledger must not do. | `grep -rc NumericText` = 3 | A `Money` component (`formatMoney` + `NumericText`) and use it in every amount cell |
| 11 | `TableSkeleton` covers 3 screens; 12 screens render a `DataTable`. The other 9 still swap a card-shaped skeleton for a table on load. | `grep -rl TableSkeleton` = 3 vs `grep -rl "<DataTable"` = 12 | Adopt `TableSkeleton` wherever `DataTable` is used; it takes row and column counts |
| 12 | Dark mode has no system default: `useColorScheme` is never called, so a dark-OS user gets a light app until they find the sidebar toggle. Class components had no way to read the theme at all — the crash screen was pinned to `LightColors`. | `grep -r useColorScheme` = 0; `components/ErrorBoundary.tsx` (fixed today via `static contextType`) | Default to the OS scheme on first run, keep the manual override persisted |
| 13 | 40 dialog files each re-invent the anatomy (title row, scroll body, footer buttons, cancel/confirm order). `AppModal` is used in 50 files but the header and footer are assembled per dialog. | `find -name "*Modal*.tsx"` = 40 | A `ModalForm` shell on top of `AppModal` with `title`, `subtitle`, `footer`, `busy`, `destructive` props |
| 14 | Server: 1 raw `res.status(500)` remains, and the perf inventory counts 199 awaited `Model.find` calls without `limit()` (32 with). | `grep -rn "res.status(500)" routes` = 1; `docs/PERFORMANCE_QUERY_INVENTORY.md` | Replace the last 500 with `sendInternalError`; keep paying the unbounded finds down per route when that route is touched, as the perf roadmap does |

### What is *not* a gap (verified, do not redo)

- Body-reading mutations all validate; the ratchet is at 0 and must stay there.
- RBAC: 32 routes in `batchProductions.js` carry 33 `authorize`/`authorizeAny` calls; the four groups of endpoints without `authorize` are auth, webhooks, portal and public by design.
- No `fetch(` in `app/` or `features/`; `direct-fetch` conformance is 0.
- Tenant isolation does not rely on route filters (`utils/tenantPlugin.js`).
- Client and server agree on every path and method (599 vs 248, 0 unmatched).
- No unlabelled icon-only control, no raw `TextInput`, no raw modal, no hand-rolled tabs, no hand-built add button, no bare `Alert`, no stray `console.log`.
- Spacing literals are on the 2 px grid the design uses; `off-scale-spacing` is 0 because the scale was widened to express it, not because the screens were snapped.

### UI: modern and minimal — five moves, in order

The visual language is already restrained: one accent, warm neutrals, no card
shadows, no accent bars, no heavy weights outside titles. What still reads as
dated is *density drift and primitive drift*, not colour. Fix the primitives and
the screens get consistent for free.

1. **One table, two densities.** Ship `DetailTable` (#1) and adopt it in the 8
   duplicated sheets; adopt `TableSkeleton` in the 9 `DataTable` screens still
   using a card skeleton (#11). Row height 44, cell padding 12/16, one header
   treatment. This single move removes the largest class of visual
   inconsistency and 16 duplicate style keys.
2. **One input, one label, one footer.** `FormField` + an `inputShell` token
   (#2) and a `ModalForm` shell (#13). After this, a new dialog is a schema, a
   list of fields and a footer — not 200 lines of layout.
3. **Numbers that do not move.** `Money` component with `formatMoney` +
   tabular numerals (#10, #4). Every amount cell, KPI and total goes through it.
4. **Colour that survives theming.** `withAlpha` only (#3), and default to the
   OS colour scheme (#12). Dark mode is the cheapest visible "modern" win the
   product has left, and it is currently one toggle deep and unpainted on two
   surfaces.
5. **Motion with one vocabulary.** `Motion.fast` (160 ms) for state changes and
   `Motion.base` (240 ms) for surfaces entering already exist and are used 10
   times. Apply them to dialog enter/exit, row hover and the pending-write
   banner; nothing bounces, nothing exceeds 240 ms.

What to delete rather than restyle: the second table implementation, the second
input shell, the second invoice line editor, and the per-dialog footers. Each
one is a place where two screens can disagree.

## Branch comparison — is `project/production-readiness` on the updated codebase?

Asked 2026-12-10. Answer: **yes, entirely** — and the interesting part is not
whether it landed but that it landed twice, in two different shapes.

### Ancestry

| Ref | Commit | Tip |
|---|---|---|
| `project/production-readiness` | `23384ab4` | 2026-12-12 07:10 |
| `integration/prod-readiness-plus-perf` | `8f454a0e` | 2026-12-12 11:02 |
| `main` | `a5ad8a6e` | 2026-12-12 15:37 |
| merge base of `main` and the integration branch | `4938b9cf` | — |

`23384ab4` is an ancestor of both `main` and the integration branch. Counted
directly: 0 commits on the branch are missing from `main`, 0 from the
integration branch, and 0 files that exist on the branch are deleted on `main`.
The branch's own artifacts are byte-identical on `main`:
`features/manufacturing/modals/ConfirmDeleteModal.tsx`,
`docs/CODE_ALIGNMENT_AND_UI_REVIEW.md`, `docs/PROJECT_GAP_ANALYSIS.md`,
`docs/UI_MINIMALISATION_ROADMAP.md`, `server/__tests__/routeValidationCoverage.test.js`
(ratchet at 0), `admin-crm/utils/permissionKeys.ts`, `server/utils/tenantPlugin.js`.

Two files from the branch's tip do differ on `main` — `app/compliance/index.tsx`
and `app/credit-notes/index.tsx` — because `main` turned them into 12-line lazy
wrappers and moved the bodies to `screens/integrated/RouteScreen_*.tsx`. The
bodies are not lost: `main:screens/integrated/RouteScreen_compliance.tsx` is
byte-identical to `23384ab4:admin-crm/app/compliance/index.tsx`, and the same
holds for credit notes. Relocated, not rewritten.

### Two integrations of one body of work

Both `main` and the integration branch were cut from `4938b9cf` and both carry
the performance and production-readiness work, but they were integrated
separately, so the SHAs do not match:

| | Integration branch | `main` |
|---|---|---|
| Commits since `4938b9cf` | 323 | 320 |
| Commits the other side lacks | 29 | 26 |
| Files changed since `4938b9cf` | 524 | 503 |
| Files changed by both | 441 | 441 |
| …of those, byte-identical | 255 | 255 |
| …of those, still differing | 186 | 186 |
| Server files changed on `main` (80 sampled) | 73 identical | — |
| Lazy screens (19 routes) | `app/x.tsx` wrapper + `screens/XScreen.tsx` body | `app/x/index.tsx` wrapper + `screens/integrated/RouteScreen_x.tsx` body |
| Period/segment chips | `components/FilterChip.tsx` | inline `accessibilityState` chips, no `FilterChip` |
| List envelopes | `utils/listEnvelope.ts` | per-caller parsing |
| Credit-note dialog | `features/finance/creditNotes/CreateCreditNoteModal.tsx` | still inside the screen |

The backend is effectively the same on both sides (73 of 80 sampled server files
identical). The divergence is concentrated in the client's lazy-loading layer,
and it is a naming disagreement rather than a design one: both sides wrap 19
routes in a 12-line `lazy()` + `Suspense` + `RouteLoadingSkeleton` shell, but they
put the two halves in different places.

| Route shape | `app/` | Body lives in |
|---|---|---|
| `23384ab4` (base) | `app/x/index.tsx` — the body itself, no wrapper | same file |
| Integration branch | `app/x.tsx` — 12-line wrapper | `screens/XScreen.tsx` |
| `main` | `app/x/index.tsx` — 12-line wrapper | `screens/integrated/RouteScreen_x.tsx` |

The 19 routes are `audit`, `campaigns`, `compliance`, `credit-notes`, `doctors`,
`grn`, `gst-returns`, `incoming-qc`, `inventories`, `inventorydispatch`,
`manufacturing`, `medicalreps`, `orders`, `payments`, `profile`, `rbac`,
`reports`, `sales-workspace`, `salescrm`. On the integration branch the bodies
are 578–910 lines and the wrappers are 12; the same body pairs differ from
`main`'s by only 9–57 lines, so the two sides agree on the code and disagree on
the filename. The branch reached that shape in
`f0c23128 Merge perf/premium-efficiency into production readiness`, which moved
those 19 route folders back to the flat form.

Nothing is lost in the move: the style keys added by the branch's own tip
commit (`23384ab4`) are present in the branch's `screens/ComplianceScreen.tsx`,
so the body travelled with the refactor rather than being replaced by an older
copy.

### What that costs later

A dry-run merge of `main` and the integration branch (`git merge-tree
--write-tree`) conflicts on **47 paths**: 29 modify/delete (the `RouteScreen_*`
wrappers and the `app/` screens that no longer exist on one side) and 19 content
conflicts, all in `admin-crm/app` (24), `admin-crm/screens` (19) and
`admin-crm/tests` (4). Nothing in `server/` conflicts.

### The one fix worth carrying across

Of `main`'s 26 unique commits, 24 are CI and test corrections for its
`RouteScreen_*` layout and its own baselines, so they do not apply. Two do:
`c239f5ea` and `a5ad8a6e` install `fonttools` in an isolated venv inside the
Vercel build script. The integration branch's build script is still
`python3 scripts/generate-web-fonts.py && npx expo export --platform web`, which
fails anywhere `fonttools` is not preinstalled — its CI installs it from
`scripts/requirements-fonts.txt`, Vercel does not. Copy that build line over.

### Recommendation, and what the 47 conflicts actually are

Merge the integration branch into `project/production-readiness` (conflict-free,
since the branch is an ancestor), then reconcile that branch into `main` as one
deliberate merge. Before that second merge, settle the 19-route naming question
in favour of `main`'s convention — `app/x/index.tsx` wrapper plus
`screens/integrated/RouteScreen_x.tsx` body — because it is the shape already on
`main`, it keeps every route in a folder that can hold sibling files, and it
turns each conflict into a `git mv` plus a three-way merge of a 9–57 line
difference.

Concretely, per route: move the branch's body to
`screens/integrated/RouteScreen_x.tsx`, replace `app/x.tsx` with a 12-line
`app/x/index.tsx` wrapper, delete the old pair, then take the union of the two
body edits. That removes 29 of the 47 conflicts mechanically (the modify/delete
pairs) and leaves the 19 content conflicts, which are the body unions plus
`app/index.tsx` (the route registry), `tests/any-baseline.json`,
`tests/ui-conformance-baseline.json`, `tests/accountsCockpit.test.cjs` and
`tests/workspaceAccessibility.test.cjs` — the last four are regenerated by
`node scripts/ui-conformance.cjs --update` and a fresh test run, not resolved by
hand.

## 2026-12-10 (after the form pass) — re-measured on `feat/ui-consolidation`

Measured at `2154a7fb`, after the spacing scale, `withAlpha`, money, `DetailItem`
and `InputShell` passes. Rows from the previous section that have since closed
are marked so; the numbers are fresh, not carried over.

### Gates, measured

| Gate | Result |
|---|---|
| `npx tsc --noEmit` (client) | clean |
| `npm test` (client) | 286 pass, 0 fail |
| `npm run lint` (client) | 0 errors, 75 warnings (ceiling 80) |
| `node scripts/ui-conformance.cjs` | 23 of 24 rules at zero; `screen-too-long` 19 in 19 files, on its baseline |
| `npx jest --runInBand` (server) | 309 suites, 1,625 tests, 0 fail — unchanged this pass, the diff is client-only |

### Closed since the previous section

| Was | Now |
|---|---|
| `inline-style-object` 78 in 33 files | 0 |
| `hand-coded-currency` 165 literal `₹` | 0 |
| `alpha-concat` 302 sites | 0 |
| `off-scale-spacing` 15 steps named by feel | 8-step 4-point scale, rule follows it |
| No shared form-input shell (`formInput` copied per feature, drifted to 42/46/48px) | `components/InputShell.tsx`, 76 rows across 17 files, one 44px height, focus ring, `readOnly`, `onPress`; `hand-form-shell` holds copies at zero |
| 76 copies of the detail row | `components/DetailItem.tsx` |
| Dark mode had no system default | `utils/themeContext.tsx` follows the OS scheme until the user picks one |
| `screen-too-long` 20 files | 19 |

### Missing or misaligned code — ranked by cost of leaving it

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 1 | No shared *dense* table. `DataTable` is the paged ledger; nested tables rebuild cell chrome, so nine sheets carry byte-identical styles: `tableHeaderCellContainer` and `tableCellContainer` appear 9× verbatim, `tableCell`/`tableBodyRow`/`tableHeaderCell` 8× each. | `grep -rl tableHeaderCellContainer` = 9 sheets | `components/DetailTable.tsx` (rows and cells, no paging) or `DataTable variant="detail"`, then delete 16 duplicated keys |
| 2 | `components/Money.tsx` exists and is used **zero** times. Amount cells still print `formatMoney` into a plain `Text`, and `NumericText` — the tabular-figure style that keeps digit columns aligned — is applied in `DataTable` only. | `grep -c "<Money"` = 0; `<NumericText` = 0 outside `DataTable.tsx` | Adopt `Money` in every amount cell, KPI and total, or delete the component; a ledger whose digits jitter is the most visible "unfinished" tell |
| 3 | 1,028 `fontWeight` literals on top of a type scale that already carries a weight per role. 600 is the declared ceiling and the conformance rule only catches 700+. | `grep -rho "fontWeight: '[0-9]*'"` = 1,028 | Map each literal to its `Typography` role; then a rule that forbids `fontWeight` outside `constants/theme.ts` |
| 4 | 544 `<TouchableOpacity>` against 70 `<WorkspaceButton>`. Every dialog action, row action and inline "add" is still assembled by hand, so padding, height and disabled treatment vary by screen. | element counts across `app/`, `features/`, `screens/`, `components/` | Keep `TouchableOpacity` for rows and icons; route every labelled action through `WorkspaceButton` (it already covers primary/secondary/ghost/destructive/busy) |
| 5 | 82 style declarations are duplicated verbatim in three or more style modules. `flexFill` 12×, `screen` 10×, `primaryText` 8×, `tableCell` 8×. | script over every `key: { ... }` line in the style modules | A `commonStyles(colors)` module for the shared surface vocabulary, or delete them by adopting #1 |
| 6 | 301 style keys are machine-generated concatenations (`rowFlexWrapWrapGapMd`, `cardTopRightRowGapSm`). A reviewer cannot tell `textXsMuted` from `textSmMuted` without reading both. | 3+ token concatenations across style modules | Rename to intent (`chipRow`, `formGrid`, `metaLine`) as each file is opened, and forbid three-plus concatenations |
| 7 | `FormField` is optional. 192 uses against 112 hand-built `styles.formLabel` labels, so required-markers, error text and `aria-describedby` are missing wherever the label is hand-built. | `grep -c "<FormField"` = 192 vs `styles.formLabel` = 112 | Wrap the remaining 112 in `FormField`; it already owns the label, description, error and the accessibility wiring |
| 8 | 19 files over the 600-line ceiling. Largest: `useMrWorkspace` 923, `RouteScreen_inventories` 910, `RouteScreen_rbac` 903, `app/_layout` 894, `useProductForm` 891, `useProfileWorkspace` 876, `RouteScreen_salescrm` 841. | `screen-too-long` = 19 | The ten `RouteScreen_*` screens share a workspace shell: one layout plus per-domain column definitions would remove six of the nineteen |
| 9 | The sale and purchase invoice dialogs still duplicate the line editor — 630 and 612 lines, ~220 identical. The arithmetic is already shared (`utils/invoiceMath.ts`, `components/InvoiceTotals.tsx`); only the rows disagree. | `wc -l features/invoices/*/modals/AddInvoiceModal.tsx` | Extract `InvoiceLineEditor` (row, qty/rate/discount cells, add/remove, tab order) and pass the totals renderer in |
| 10 | 37 dialog files assemble their own header and footer; 59 files use `AppModal` but 72 pass a hand-built `footer`. Cancel/confirm order and destructive styling are per-dialog decisions. | `find -name "*Modal*.tsx"` = 37; `footer=` = 72 | A `ModalForm` shell on `AppModal` with `title`, `subtitle`, `footer`, `busy`, `destructive` |
| 11 | 770 `: any` and 236 `as any` in the client. Only API returns are ratcheted (188 `Promise<any>`); screen-level `any` is unguarded and concentrated in the manufacturing and inventory modals. | `grep -rno ": any"` | A per-file ratchet for screen-level `any`, same shape as `apiTypingRatchet.test.cjs` |
| 12 | `TableSkeleton` covers 6 files while 17 render a `DataTable`; the rest swap a card skeleton for a table on load. | `grep -rl TableSkeleton` = 6 vs `<DataTable` = 17 | Adopt `TableSkeleton` wherever `DataTable` is used; it takes row and column counts |
| 13 | Server: 1 raw `res.status(500)` remains and 196 awaited `Model.find(` calls carry no `limit()` (134 do). | `grep -rn "res.status(500)" routes` = 1; `find(` vs `limit(` counts | Replace the last 500 with `sendInternalError`; pay the unbounded finds down per route as that route is touched |

### UI: modern and minimal — what is left, in order

The visual language is already restrained: one accent, warm neutrals, no card
shadows, no accent bars, no weight above 600 outside titles, an 8-step type
scale, and a dark palette that follows the OS. What still reads as dated is
*primitive drift*, not colour.

1. **Adopt `Money` everywhere (#2).** It is the cheapest visible upgrade left:
   tabular figures make every ledger, total and KPI column line up. The
   component is written and unused.
2. **One table, two densities (#1, #12).** `DetailTable` plus `TableSkeleton`
   removes the largest class of inconsistency and 16 duplicated style keys.
3. **One label, one footer (#7, #10).** `FormField` for the remaining 112
   labels; `ModalForm` for the 37 dialogs. After this a new dialog is a schema,
   a field list and a footer.
4. **Buttons that agree (#4).** Route labelled actions through
   `WorkspaceButton`; the variants already exist.
5. **Type that is declared, not re-decided (#3).** Delete the 1,028
   `fontWeight` literals in favour of the role styles.

What to delete rather than restyle: the second table implementation, the
per-dialog footers, the hand-built labels, and the 301 generated style key
names. Each is a place where two screens can disagree.

## 2026-12-10 (after the dialog-inset and typing pass) — re-measured

Measured at `bb5be3f0`. Two findings from the previous ranking were wrong in the
same way the dead-key count was wrong: the measurement described a symptom and
missed the cause. `bodyStyle` was not 24 dialogs padding themselves — it was a
shell with no inset at all, which every dialog then guessed. And screen-level
`any` was not unratcheted; the ratchet existed and simply did not cover
`components/`, where an `any` is inherited by every caller.

### Gates, measured

| Gate | Result |
|---|---|
| `npx tsc --noEmit` (client) | clean |
| `npm test` (client) | 305 pass, 0 fail |
| `npm run lint` (client) | 0 errors, 75 warnings (ceiling 80) |
| `node scripts/ui-conformance.cjs` | 31 rules, all at zero except `screen-too-long` 14 in 14 files, on its baseline |
| `npx expo export --platform web` | succeeds |

### Closed since the previous section

| Was | Now |
|---|---|
| `AppModal` had no body inset, so 26 dialogs each wrote their own: 32 all round, 24/16/24, 16 all round, `padding: 0` four times, and four bespoke style keys. Two dialogs opened from the same list sat at different paddings | `bodyPadding="normal \| compact \| tight \| none"`. `normal` is 32, which matches the footer's horizontal padding, so a field and the button under it share a left edge — the thing the 26 local copies were each approximating. The four zeroes were no-ops on a body that never had padding and are gone; `bodyStyle` keeps only what is not an inset (`flex: 1`, `gap`) |
| 24 `*Modal*.tsx` set `bodyStyle` padding | 0 do. Six set `bodyStyle` for layout only, and 17 `bodyStyle=` remain repo-wide across the 54 files that render `AppModal` |
| `hand-modal-body-padding` did not exist, so the fifth rhythm was one review comment away | Rule added; a new `bodyStyle={{ padding: … }}` fails the gate |
| The `any` ratchet covered `app/`, `features/` and `screens/` — not `components/`, the layer whose props every caller inherits | `components/` added, baselined at 45. `GlobalSearchModal` 19 → 0 and `DataTable` 5 → 0 in the same pass, so it is already 21 |
| `components/AddPaymentModal.tsx` was a 400-line older copy of `features/payments/PaymentModals.tsx`'s `AddPaymentModal`, reachable only through a "legacy named export" in `app/payments/index.tsx` that nothing imported. It offered a "Gateway Clearing" party type the server rejects | Deleted with the re-export. The live dialog in `features/payments/` is the one the payment screen, the customer ledger and the vendor ledger all render |
| `GlobalSearchModal` tagged thirteen sources with `.map((x: any) => ({ ...x, _type: 'customer' }))` and read the label off whichever field happened to exist | `SearchItem` declares the fields the list reads; `searchTarget` takes it instead of `any`; the `Ionicons` name and `router.push` casts use the library types |
| `DataTable` cast to `any` to reach a cloned row's style and a column value | `StyleProp<ViewStyle>` and `Record<string, unknown>` |

### Missing or misaligned code — ranked by cost of leaving it

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 1 | **The gateway settlement cannot save.** `SettleGatewayModal` posts `partyId: 'clearing_razorpay'` and `components/AddPaymentModal.tsx` posted `partyType: 'Gateway Clearing'`; the server accepts `partyType: enum(['Customer','Vendor'])` and `partyId: objectId`, so both are rejected before they reach a handler. `partyType as any` is what kept `tsc` from saying so | `server/validation/schemas.js` `paymentSchema`; `features/payments/PaymentModals.tsx` `handleSettle` | Decide what a clearing account *is* — a seeded party document, or a nullable `partyId` with a `partyType: 'Clearing'` the schema allows — then type `Payment.partyType` to match and drop the cast. Until then the settlement screen is a form that always fails |
| 2 | 14 files over the 600-line ceiling, and the top four are hooks, not screens: `useMrWorkspace` 923, `useProfileWorkspace` 876, `RouteScreen_salescrm` 840, `RouteScreen_inventories` 717. Each holds request, state and rendering in one closure, which is why every sweep has to be re-applied to the same files | `screen-too-long` = 14 | Split by concern as RBAC and `useProductForm` were: the `use*Form`/`use*Workspace` keeps validation and payload, the modal or card keeps fields |
| 3 | 231 style keys are still machine-generated concatenations (`cardTopRightRowGapSm`), and 105 names are declared in three or more modules as variants of one idea (`content`, `card`, `input`, `sectionTitle`) | script over `key: { … }` lines in the 20 `*Styles.ts` modules | Rename to intent as each file is opened; a `variant` prop on the shared component where the difference is a radius or margin |
| 4 | 1,137 `any` across 133 files. `components/` is now ratcheted at 12 and falling; the concentration is manufacturing and inventory modals carrying untyped payloads into rendering | `tests/screenAnyBaseline.json` sums to 1,137 | Type one file per pass. The ratchet fails if a file grows *and* if an entry is stale, so a typed file must be re-baselined in the same commit |
| 5 | 10 of 28 `*Modal*.tsx` render `ModalFormDialog`; the rest hand-place fields, so the per-field error strip and the labelled-group rhythm are still local decisions | `grep -rl ModalFormDialog` = 10 | One dialog per pass; each move deletes a label key and a row shim |
| 6 | Server: 196 awaited `Model.find(` calls carry no `limit()` (134 do) | `grep -rn "find(" routes` | Pay down per route as it is touched |
| 7 | 605 route registrations against 547 `authorize(` calls; the gap is unattributed | `grep -rho "authorize(" routes` = 547 | Attribute every registration without a scope, then add one or record why it is public |### UI: modern and minimal — the remaining moves, in order

The substitution layer is finished and now gated: one action button, one surface
vocabulary, one dialog shell, one body inset, one weight source, one table
chrome, one money node, one filter panel. What remains is structural, and the
three passes here show the method: find the block that already has a name, give
it that name, re-baseline, let `tsc` arbitrate.

1. **Split the four large hooks (#1).** This is the lever behind every other
   row: the same files keep needing the same sweeps because they never shrink.
2. **Finish the form dialogs (#4).** Mechanical, one per pass, and each one
   removes a hand-placed label and a row shim.
3. **Give `card` and `emptyText` a variant prop (#2).** 105 duplicated names
   become about six components with three variants each.
4. **Type one `any` file per pass (#3).** `components/` is now inside the
   ratchet, so the shared layer cannot regress while the screens are paid down.
5. **Retire the concatenated names (#2).** 231 keys; rename as each file is
   opened.

What to delete rather than restyle: the per-dialog bodies, the local
`card`/`emptyText` variants, the generated style key names, and the second table
implementation. Each is a place where two screens can disagree.

## 2026-12-10 (after the dead-key and shell pass) — re-measured

Measured at `fde92c72`. Two things that had been open for a long time closed in
this pass, both because the measurement itself was wrong rather than because the
work was hard: the dead-style-key count, and the belief that `app/_layout.tsx`
was one file.

### Gates, measured

| Gate | Result |
|---|---|
| `npx tsc --noEmit` (client) | clean |
| `npm test` (client) | 305 pass, 0 fail |
| `npm run lint` (client) | 0 errors, 75 warnings (ceiling 80) |
| `node scripts/ui-conformance.cjs` | all 30 rules at zero except `screen-too-long` 14 in 14 files, on its baseline |
| `npx expo export --platform web` | succeeds |

### Closed since the previous section

| Was | Now |
|---|---|
| `dead-style-key` read 0 for years, and 176 keys were removed by name-matching with four keys excluded by hand | 251 keys deleted from 18 modules, and the rule is a gate that reads zero. It follows each sheet's *importers*; a file that reads `styles.foo` without importing a sheet counts as a consumer of all of them, because its styles arrive as an `any` prop or from a hook (`AddInvoiceModal` takes them from `useAddPurchaseInvoiceForm`). `tsc` then arbitrated: it names every property still read, so 237 candidates it flagged were restored and the rest are provably unused |
| `app/_layout.tsx` 893 lines: provider stack, desktop/mobile shell, a 100-line header, a 45-line tab bar and one 270-line sheet | 471 lines. `features/shell/` holds `TopHeader.tsx`, `MobileTabBar.tsx` and `shellStyles.ts`; the header's props are `UserProfile` and `BottomTabBarProps` instead of `any`, which removed 5 suppressed `any` |
| The inline sheet in `_layout` was invisible to a rule that only scanned `*Styles.ts` | 14 more dead keys found there on the first run (`submenu*`, `roleBadge`, `logoutBtn*` — leftovers from the sidebar extraction), and the rule now covers `app/` |
| `useProductForm` 891 lines mixing state, payload building and BOM mapping | 706 lines; `productFormPayload.ts` is pure and has 15 tests. `any` in that file 13 → 5 |

### Missing or misaligned code — ranked by cost of leaving it

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 1 | 24 dialog files still set their own `bodyStyle`, so padding and the error strip are per-dialog decisions again | `grep -rl bodyStyle --include=*Modal*.tsx` = 24 | `ModalFormDialog` takes the remaining ones; the inventory five and the vendor dialog are converted |
| 2 | 898 `: any` and 259 `as any`; only API returns are ratcheted, so screen-level `any` is unguarded | `grep -rno ': any'` | Per-file ratchet, the shape `tests/any-baseline.json` already uses for `useProductForm` |
| 3 | 14 files over the 600-line ceiling. Largest: `useMrWorkspace` 923, `useProfileWorkspace` 876, `RouteScreen_salescrm` 840, `RouteScreen_inventories` 717 | `screen-too-long` = 14 | The `RouteScreen_*` screens share a workspace shell: one layout plus per-domain column definitions |
| 4 | 394 `<TouchableOpacity>` against 206 `<WorkspaceButton>` | element counts | Keep `TouchableOpacity` for rows and icons; route labelled actions through `WorkspaceButton` |
| 5 | 231 style names are three-token concatenations (`rowGapCompactMarginTopXs`), unreadable at the call site | script over `key: {` lines | Rename to intent as each file is opened; the dead-key pass already shrank the sheets these live in |
| 6 | The sale and purchase invoice dialogs still duplicate the line editor, ~220 identical lines | `wc -l features/invoices/*/modals/AddInvoiceModal.tsx` | Extract `InvoiceLineEditor` and pass the totals renderer in |
| 7 | 4 style keys named `emptyText` where `WorkspacePrimitives.EmptyState` exists, and it is adopted in 57 files | `grep -rho emptyText --include=*Styles.ts` = 4 | Adopt `EmptyState`; delete the local key |

### UI: modern and minimal — what is left, in order

1. **One dialog shell (#1).** The remaining 24 `bodyStyle` dialogs are the
   largest visible inconsistency left: two dialogs open at two different
   paddings with two different error treatments.
2. **Buttons that agree (#4).** Substitution, not design — the variants exist.
3. **One table, two densities.** `DetailTable` plus `TableSkeleton` removes the
   last duplicated cell chrome.
4. **Names a reviewer can read (#5).** Generated style names are the reason a
   styles file reads as noise; rename as files are touched.
5. **Type that is declared, not re-decided.** `fontWeight` is already at zero
   outside `constants/theme.ts`; the remaining lever is adopting the role
   styles instead of local sizes.

## 2026-12-10 (after the money and label pass) — re-measured

Measured at `64dede32`, after three passes on `feat/ui-consolidation`: money
through `<Money>`, control labels through `<FormField>`, and the dead style keys
behind both. Rows that have closed are listed first; the ranking after it is
fresh.

### Gates, measured

| Gate | Result |
|---|---|
| `npx tsc --noEmit` (client) | clean |
| `npm test` (client) | 286 pass, 0 fail |
| `npm run lint` (client) | 0 errors, 75 warnings (ceiling 80) |
| `node scripts/ui-conformance.cjs` | 25 of 26 rules at zero; `screen-too-long` 19 in 19 files, on its baseline |
| `npx expo export --platform web` | succeeds; the exported bundle boots to the sign-in screen |

### Closed since the previous section

| Was | Now |
|---|---|
| `components/Money.tsx` existed and was used 0 times; amount cells printed `formatMoney` into a plain `Text` | 87 amount nodes render `<Money value={…}>` with tabular figures; `hand-money-node` 0. The 199 remaining `formatMoney` calls are strings — print HTML, chart labels, `value` props — not JSX |
| 112 hand-built `styles.formLabel` labels with a literal `*` in the string | 0. 108 became `<FormField label required>`, which owns the marker, the error line and `aria-describedby`; the 4 section labels above a segmented selector keep plain text under the name `groupLabel`. `hand-form-label` 0 |
| `FormField` had no way to sit in a row, so 32 call sites would have needed inline style objects | `tight` (drop the bottom margin) and `layer` (stacking order for a dropdown that must paint over the next field); `constants/layout.ts` carries the four row shims — `grow`, `growWide`, `growGapLeft`, `spaced` |
| 176 style keys with no reader anywhere in the client | deleted from 16 modules; reference-proven, with the four keys reached through `styles[GROW_STYLE[grow]]` excluded by name |
| `styles.formLabel` and `styles.groupLabel` were the same thing | the two patterns are now distinct names, so a reviewer can tell a control label from a section label |

### Missing or misaligned code — ranked by cost of leaving it

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 1 | No shared *dense* table. `DataTable` is the paged ledger; nested tables rebuild cell chrome, so nine sheets still carry byte-identical styles: `tableHeaderCellContainer` and `tableCellContainer` 9× verbatim, `tableCell`/`tableBodyRow`/`tableHeaderCell` 8× each. These are the ones the dead-key sweep could **not** touch: each copy is "used" somewhere, and attributing a key to the module that owns it needs an AST pass. | `grep -rc tableHeaderCellContainer --include=*Styles.ts` = 9 modules | `components/DetailTable.tsx` (rows and cells, no paging), then delete 16 duplicated keys |
| 2 | 1,000 `fontWeight` literals on a type scale that already carries a weight per role. 600 is the declared ceiling and `heavy-weight` only catches 700+. | `grep -rho "fontWeight: '[0-9]*'"` = 1,000 | Map each literal to its `Typography` role, then forbid `fontWeight` outside `constants/theme.ts` |
| 3 | 544 `<TouchableOpacity>` against 70 `<WorkspaceButton>`. Every dialog action, row action and inline "add" is assembled by hand, so padding, height and disabled treatment vary by screen. | element counts across `app/`, `features/`, `screens/`, `components/` | Keep `TouchableOpacity` for rows and icons; route every labelled action through `WorkspaceButton` |
| 4 | 137 style names are declared in three or more modules (`screen` 15, `flexFill` 14, `searchInput` 13, `emptyText` 11, `sectionTitle` 11) and 267 of 2,723 keys are three-token concatenations (`cardTopRightRowGapSm`). | script over every `key: { … }` line in the 23 style modules | A `commonStyles(colors)` vocabulary for the shared surfaces, or delete by adopting #1; rename the concatenations to intent as each file is opened |
| 5 | 19 files over the 600-line ceiling. Largest: `useMrWorkspace` 923, `RouteScreen_inventories` 910, `RouteScreen_rbac` 903, `app/_layout` 894, `useProductForm` 891. | `screen-too-long` = 19 | The ten `RouteScreen_*` screens share a workspace shell: one layout plus per-domain column definitions would remove six of the nineteen |
| 6 | The sale and purchase invoice dialogs still duplicate the line editor — 630 and 612 lines, ~220 identical. The arithmetic is shared (`utils/invoiceMath.ts`, `components/InvoiceTotals.tsx`); only the rows disagree. | `wc -l features/invoices/*/modals/AddInvoiceModal.tsx` | Extract `InvoiceLineEditor` and pass the totals renderer in |
| 7 | 37 dialog files assemble their own header and footer; 72 `footer=` props are hand-built. Cancel/confirm order and destructive styling stay per-dialog decisions. | `find -name "*Modal*.tsx"` = 37; `footer=` = 72 | A `ModalForm` shell on `AppModal` with `title`, `subtitle`, `footer`, `busy`, `destructive` |
| 8 | 770 `: any` and 236 `as any` in the client. Only API returns are ratcheted (188 `Promise<any>`); screen-level `any` is unguarded and concentrated in the manufacturing and inventory modals. | `grep -rno ": any"` | A per-file ratchet for screen-level `any`, the same shape as `apiTypingRatchet.test.cjs` |
| 9 | `TableSkeleton` covers 6 files while 17 render a `DataTable`; the rest swap a card skeleton for a table on load. | `grep -rl TableSkeleton` = 6 vs `<DataTable` = 17 | Adopt `TableSkeleton` wherever `DataTable` is used |
| 10 | Server: 1 raw `res.status(500)` remains and 196 awaited `Model.find(` calls carry no `limit()` (134 do). | `grep -rn "res.status(500)" routes` = 1 | Replace the last 500 with `sendInternalError`; pay the unbounded finds down per route |

### UI: modern and minimal — what is left, in order

Money and labels were the two cheapest visible upgrades and both are now in.
What remains is structural: the same component written twice.

1. **One table, two densities (#1, #9).** `DetailTable` plus `TableSkeleton`
   removes the largest class of inconsistency and 16 duplicated style keys. The
   nine inventory/product/party tables become one component with column
   definitions.
2. **Buttons that agree (#3).** Route labelled actions through
   `WorkspaceButton`; the variants already exist, so this is substitution, not
   design.
3. **Type that is declared, not re-decided (#2).** Delete the 1,000
   `fontWeight` literals in favour of the role styles.
4. **One dialog shell (#7).** `ModalForm` on `AppModal`. After it, a new dialog
   is a schema, a field list and a footer.
5. **Names a reviewer can read (#4).** The generated style names are the last
   place where two screens can silently disagree about the same surface.

What to delete rather than restyle: the second table implementation, the
per-dialog footers, and the 267 generated style key names.

## 2026-12-10 (after the table and dialog passes) — re-measured

Measured on `feat/ui-consolidation` after four passes: dense-table chrome,
type weights, dialog footers, and the screen-level `any` ratchet. Every number
below is a fresh count on this HEAD, not a carry-over.

### Gates, measured

| Gate | Result |
|---|---|
| `npx tsc --noEmit` (client) | clean |
| `npm test` (client) | 286 pass, 0 fail |
| `npm run lint` (client) | 0 errors, 75 warnings (ceiling 80) |
| `node scripts/ui-conformance.cjs` | 28 rules; 27 at zero, `screen-too-long` 19 on its baseline |
| `npx expo export --platform web` | succeeds |
| `npx jest --runInBand` (server) | 319 suites, 1,664 tests, all pass |

### Closed since the previous section

| Was | Now |
|---|---|
| Nine style sheets carried byte-identical table cell chrome (`tableHeaderCellContainer` 9×, `tableCellContainer` 9×, `tableCell`/`tableBodyRow`/`tableHeaderCell` 8× each) | `components/DetailTable.tsx` owns `DetailRow`, `DetailCell`, `DetailHeaderCell`, `DetailText`; 10 screens and both inventory tabs render through it and 44 duplicated keys are gone. `hand-table-chrome` 0 |
| 1,000 `fontWeight` literals; 600 declared the ceiling but nothing enforced it | 0. `constants/theme.ts` exports `FontWeights` and the spreads `Regular`, `Medium`, `Semibold`, `Bold`, `Heavy`; 993 sites converted, 4 ternary weights became ternary spreads, and a role that already carried the weight lost the redundant override. `font-weight-literal` 0 |
| 72 `footer=` props, all hand-built: cancel/confirm order, padding and destructive colour decided per dialog | 0. Every dialog passes `AppModalAction[]`; `AppModal` owns ordering (secondary left, primary right), the spinner, the disabled treatment, and now an `icon`. `hand-modal-footer` 0 |
| Screen-level `any` unguarded (1,216 sites in 125 files) | `tests/screenAnyRatchet.test.cjs` holds it per file and fails on a stale entry, so the number can only fall |
| The last raw `res.status(500)` in `routes/marketing/social.js` logged through `logger` only, invisible to error tracking | `utils/sendInternalError.js` splits out `logServerError`, so the OAuth popup's HTML 500 reports through the same path as every JSON 500 |

### Two findings from the last section that were wrong

Both are corrected here so nobody spends a pass on them.

- **#9, "`TableSkeleton` covers 6 files while 17 render a `DataTable`."** The
  count compared *imports*. `DataTable` renders `TableSkeleton` itself whenever
  `isLoading && !isRefreshing`, and all 14 screens that import `DataTable`
  without importing the skeleton pass `isLoading` and have no early return. There
  was nothing to fix.
- **#6, "the sale and purchase invoice dialogs duplicate the line editor."** They
  share the arithmetic (`utils/invoiceMath.ts`, `components/InvoiceTotals.tsx`)
  and about 19 lines of row markup out of ~130. The remaining difference is the
  column set, which is the domain difference. Extraction would produce a
  component with more props than lines saved. Left as is, deliberately.

### Missing or misaligned code — ranked by cost of leaving it

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 1 | 532 `<TouchableOpacity>` against 70 `<WorkspaceButton>` and 55 `<Pressable>`. 107 carry `accessibilityRole="button"`, i.e. they *are* actions, not rows. Padding, height and disabled treatment still vary by screen. | element counts across `app/`, `features/`, `screens/`, `components/` | Keep `TouchableOpacity` for rows and icon hits; route the 107 labelled actions through `WorkspaceButton`, which already has the variants |
| 2 | 137 style names are declared in three or more modules (`screen` 15, `flexFill` 14, `searchInput` 13, `emptyText` 11, `sectionTitle` 11); 267 of 2,723 keys are three-token concatenations (`cardTopRightRowGapSm`). | script over every `key: { … }` line in the 23 style modules | A `commonStyles(colors)` vocabulary for the shared surfaces; rename the concatenations to intent as each file is opened |
| 3 | 19 files over the 600-line ceiling. Largest: `useMrWorkspace` 923, `RouteScreen_inventories` 914, `RouteScreen_rbac` 903, `app/_layout` 894, `useProductForm` 891. | `screen-too-long` = 19 | The ten `RouteScreen_*` screens share a workspace shell: one layout plus per-domain column definitions would remove six of the nineteen |
| 4 | 1,216 screen-level `any` (`: any`, `as any`, `<any>`) in 125 files. Now ratcheted, but the top files are still untyped API payloads flowing into rendering. | `tests/screenAnyBaseline.json` | Type one file per pass; the ratchet fails if a file grows |
| 5 | Server: 196 awaited `Model.find(` calls carry no `limit()` (134 do). | `grep -rn "find(" routes` | Pay down per route as it is touched; the paginated routes are done |
| 6 | 605 route registrations against 547 `authorize(` calls. The gap is small but unattributed: some entries are public by design (health, sign-in, the public verification page), some are not. | `grep -rho "authorize(" routes` = 547 | Attribute every registration without a scope, then either add one or record why it is public |

### UI: modern and minimal — the remaining moves, in order

The cheap, visible ones are done: one money node, one form label, one table
chrome, one weight source, one dialog footer. What is left is substitution
rather than design, and each step removes a class of drift rather than a
specific bug.

1. ~~**One action button.**~~ **Done** — 132 sites now render `WorkspaceButton`;
   `hand-action-button` holds the shape at zero.
2. ~~**One dialog shell.**~~ **Done** — `ModalForm` and `ModalFormDialog`; two
   dialogs use it, the rest are a mechanical move.
3. ~~**A shared surface vocabulary.**~~ **Done** — 93 byte-identical copies of
   eight surfaces now come from `constants/commonStyles.ts`.
4. ~~**Density as a token.**~~ **Done** — `density` lives in `useTheme()` and is
   persisted per device.
5. **Split the five largest files (#3).** `useMrWorkspace`, `RouteScreen_inventories`,
   `RouteScreen_rbac`, `app/_layout`, `useProductForm` are each a screen plus its
   styles plus its handlers. Splitting them is what makes the earlier four
   steps stay done.

What to delete rather than restyle: the hand-built action buttons, the per-screen
surface keys, and the 267 generated style key names.

## 2026-12-10 (after the button, surface, dialog-shell and density passes)

Measured at `f0f7e340` on `feat/ui-consolidation`, after four more passes: action
buttons through `WorkspaceButton`, the eight duplicated surfaces through one
sheet, `ModalForm` on `AppModal`, and a compact row density. Every number is a
fresh count on this HEAD.

### Gates, measured

| Gate | Result |
|---|---|
| `npx tsc --noEmit` (client) | clean |
| `npm test` (client) | 289 pass, 0 fail |
| `npm run lint` (client) | 0 errors, 75 warnings (ceiling 80) |
| `node scripts/ui-conformance.cjs` | 29 rules; 28 at zero, `screen-too-long` 18 on its baseline |
| `npx expo export --platform web` | succeeds |
| `npx jest --runInBand` (server) | 319 suites, 1,664 tests, all pass — unchanged this pass, the diff is client-only |

### Closed since the previous section

| Was | Now |
|---|---|
| 107 `accessibilityRole="button"` touchables assembled by hand, each with its own height, padding, disabled opacity and busy state | 132 became `<WorkspaceButton>` (203 sites now); `danger`, `tint`, `size="sm"` and `labelStyle` were the variants the call sites actually needed. `hand-action-button` holds the shape at zero with a two-site allowance for the RBAC headers that collapse to an icon on phones. The 52 style keys left without a reader are gone |
| `screen`, `flexFill`, `cardTitle`, `sectionTitle`, `emptyText`, `emptyContainer`, `searchInput`, `searchBar` declared byte-identically 93 times in 53 files | `constants/commonStyles.ts`, merged under each screen's sheet by `useStyles()`. A local definition still wins while it exists, so deleting a copy is a one-line change |
| A form dialog laid out its own body: a padded `View`, an error `Text` styled three ways, fields at whatever spacing the author chose | `components/ModalForm.tsx` owns the two-column grid, the error strip and the note; `ModalFormDialog` pairs it with `AppModal`. The purchase-cost and approval dialogs are the first two |
| Tables had one row height for a forty-row ledger and a five-row phone list | `useTheme()` carries `density` (`comfortable` \| `compact`), persisted under `vp_crm_density`, read by `DetailCell` and `DataTable`'s row. The 44-point minimum row height stays; the switch sits beside the theme toggle |
| 19 files over the 600-line ceiling | 17, after the style-key sweep took `app/ageing` under |

### Missing or misaligned code — ranked by cost of leaving it

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 1 | 17 files over the 600-line ceiling. Largest: `useMrWorkspace` 923, `RouteScreen_inventories` 914, `RouteScreen_rbac` 897, `app/_layout` 893, `useProductForm` 891. Each is a screen plus its handlers plus its styles. | `screen-too-long` = 18 in 18 files, 17 over 600 in `app/`, `features/`, `screens/` | The ten `RouteScreen_*` screens share a workspace shell: one layout plus per-domain column definitions would remove six. The two `use*Form` hooks want their validation and their request split |
| 2 | 218 style names are still declared in three or more modules (`content` 22, `card` 20, `input` 16, `sectionTitle` 15, `emptyText` 14, `row` 12). These are *variants* of the same name rather than byte-identical copies: a different radius, a different margin. | script over every `key: { … }` line in `app/`, `features/`, `screens/` | Each is a design decision: either a `variant` prop on a shared component (`card`, `emptyText`) or a local name that says why it differs |
| 3 | 1,216 screen-level `any` (`: any`, `as any`, `<any>`) in 125 files. Ratcheted, but the top files are untyped API payloads flowing into rendering. | `tests/screenAnyBaseline.json` | Type one file per pass; the ratchet fails if a file grows |
| 4 | The form dialogs that have not moved to `ModalForm`. The shell exists and two use it; the rest still lay out their own body. | `grep -c "<ModalFormDialog"` = 2 | Mechanical move, one dialog at a time; each one loses its error-`Text` style key |
| 5 | 401 `<TouchableOpacity>` against 203 `<WorkspaceButton>`. Most of the remainder are rows, chips, tabs and card bodies, which are not buttons; 13 still look like buttons and are listed in `hand-action-button`'s allowance or are navigation rows. | element counts across `app/`, `features/`, `screens/`, `components/` | Nothing further is needed for consistency; the rule catches a new one |
| 6 | Server: 196 awaited `Model.find(` calls carry no `limit()` (134 do). | `grep -rn "find(" routes` | Pay down per route as it is touched; the paginated routes are done |
| 7 | 605 route registrations against 547 `authorize(` calls. The gap is unattributed: some entries are public by design, some are not. | `grep -rho "authorize(" routes` = 547 | Attribute every registration without a scope, then either add one or record why it is public |

### UI: modern and minimal — the remaining moves, in order

The substitution work is done: one action button, one surface vocabulary, one
dialog shell, one weight source, one table chrome, one money node. What is left
changes structure rather than style, which is why it is worth doing in this
order.

1. **Split the five largest files (#1).** They are the reason the earlier passes
   keep needing re-application: a 900-line screen carries its own styles, so
   every local decision survives the sweep.
2. **Move the remaining form dialogs onto `ModalForm` (#4).** Each move deletes
   an error-`Text` key and a padding pair, and makes the next dialog cheaper.
3. **Give `card` and `emptyText` a variant prop (#2).** Twenty and fourteen
   copies respectively, differing by a radius or a margin. Two components with
   three variants each would remove about thirty local keys.
4. **Type one screen-level `any` file per pass (#3).** The ratchet already
   prevents regression; this is the only way the number falls.
5. **Retire the concatenated style names.** `cardTopRightRowGapSm` and its 267
   relatives are the last place where two screens can silently disagree about
   the same surface; rename to intent as each file is opened.

What to delete rather than restyle: the per-dialog bodies, the local `card` and
`emptyText` variants, and the generated style key names.

## 2026-12-10 (after the split passes) — re-measured

Measured at `a0014e7d` on `feat/ui-consolidation`, after three passes that took
apart the three largest screens rather than restyling them: RBAC, inventories,
and the two form dialogs that sat just over the ceiling. Every number is a fresh
count on this HEAD.

### Gates, measured

| Gate | Result |
|---|---|
| `npx tsc --noEmit` (client) | clean |
| `npm test` (client) | 290 pass, 0 fail |
| `npm run lint` (client) | 0 errors, 75 warnings (ceiling 80) |
| `node scripts/ui-conformance.cjs` | 29 rules, all at zero except `screen-too-long` 15 in 15 files, on its baseline |
| `npx expo export --platform web` | succeeds |
| Server suite | unchanged this pass; the diff is client-only |

### Closed since the previous section

| Was | Now |
|---|---|
| `RouteScreen_rbac` 897 lines: a user directory, a permission matrix, two dialogs, the style sheet and every handler in one file | 547. `screens/integrated/rbac/` holds `rbacStyles.ts`, `types.ts`, `UserDirectoryCard`, `PermissionMatrix`, `RegisterUserModal`, `CreateRoleModal`; both dialogs render `ModalFormDialog`. The garbled style names (`permSearchBar` and friends) were renamed while they moved |
| `hand-action-button` carried a two-site allowance for the RBAC card headers | allowance removed: `WorkspaceButton` gained `size="icon"` with an `accessibilityLabel` fallback, so an icon-only header is the shared component. `tests/workspaceAccessibility.test.cjs` matches the new shape |
| `RouteScreen_inventories` 914 lines with two hand-built filter panels (250 and 280 wide, different right offsets) and two byte-identical stock tables | 717. `FilterDropdown` owns both filters; the consolidated and single-godown tables were one branch differing only by an `isConsolidated` flag, so they are one branch; the dead-stock report is `DeadStockTable`. Two orphaned style keys went with them |
| `AddEditCustomerModal` 623 and `AddInvoiceModal` 619 — both over the ceiling for no structural reason | 591 and 553. The address group is `CustomerAddressFields`; the per-invoice terms override is `InvoiceTermsOverride`, which also closed its dropdown on selection, which the inline copy did not |
| 17 files over 600 lines | 15 |
| Four inventory dialogs (`AddStockModal`, `AddTransferModal`, `AddWarehouseModal`, `AdjustStockModal`) and `AddEditVendorModal` laid out their own bodies | All render `ModalFormDialog`. `ModalFormField` gained `section` (a titled group), `error` (a per-field message) and `layer` (stacking for a control that opens a panel), which is what a long form needs beyond a flat grid. Nine inventory style keys and one `any` lost their last reader |

### Missing or misaligned code — ranked by cost of leaving it

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 1 | **12 files** over the 600-line ceiling: `RouteScreen_salescrm` 841, `AddQuotationModal` 751, `CompanySettingsTab` 728, `RouteScreen_sales-workspace` 718, `RouteScreen_inventories` 717, `useProductForm` 706, `RouteScreen_orders` 697, `RouteScreen_manufacturing` 693, `RouteScreen_compliance` 670, `RouteScreen_campaigns` 664, `RouteScreen_gst-returns` 652, `app/ageing` 601. `app/_layout` is 471 and `useMrWorkspace` is gone, so the shells are no longer the problem — the screens are, and each one is state, request and rendering in one closure. | `node scripts/ui-conformance.cjs` = 12 | Split by concern, as RBAC was: `use*Form` keeps validation and payload, the modal keeps fields; the manufacturing screen's tab split is the model. One file per pass. |
| 2 | **84** style names are still declared in three or more modules (`sectionTitle` 10, `innerContainer` 9, `formGroup` 9, `groupLabel` 8, `profileHeader` 7, `infoGrid` 7). These are *variants* of one name — a different radius or margin — so the dead-key sweep cannot touch them. The largest cluster is a real duplication: `filterDropdown*` and `customSelect*` (six keys each) are two hand-built dropdowns across ~10 screens while `components/ResponsiveSelect.tsx` and `features/inventories/components/FilterDropdown.tsx` already exist. | script over every `key: { … }` line in the `*Styles.ts` modules: 84 in 3+ | Promote `FilterDropdown` to `components/` and use it where a screen hand-builds a panel; then a `variant` prop for `card`/`emptyText`, or a local name that says why it differs |
| 3 | **921** screen-level `any` across **119** files, now counting annotations, casts and generic arguments, so `payload as any` can no longer hide behind the metric. Two files are at zero and both were one missing type: `InvoiceDetailModal` (33, the dispatch the invoice list attaches) and `RouteScreen_orders` (30, the update payload plus a `paymentMethod` the model does not have). | `node scripts/any-baseline.cjs`; `tests/anyRatchet.test.cjs` | Type one file per pass, top of the list first. The pattern to look for is a `as any` around a payload whose server shape already exists |
| 4 | 231 style keys are still machine-generated concatenations (`cardTopRightRowGapSm`). Two screens can silently disagree about the same surface and no reviewer can tell `textXsMuted` from `textSmMuted`. | 3+ capitalised tokens in a key name, 20 style modules | Rename to intent as each file is opened; the inventories pass renamed its own set |
| 5 | ~~20 dialogs set their own `bodyStyle` padding.~~ Closed, and the row was measuring the wrong thing: 5 files pass `bodyStyle`, all of them `gap` or `flex`, which `AppModal` documents as the one legitimate use of that prop. `hand-modal-body-padding` is at 0. | `node scripts/ui-conformance.cjs` | Nothing. |
| 6 | 394 `<TouchableOpacity>` against 206 `<WorkspaceButton>` and 59 `<Pressable>`. The remainder are rows, chips, tabs and card bodies — which are not buttons — plus a handful of navigation rows. | element counts across `app/`, `features/`, `screens/`, `components/` | Nothing further is needed for consistency; `hand-action-button` catches a new one and now has no allowance to hide behind |
| 7 | Server: **84** unbounded reads on collections that grow with every transaction, across 30 route files — measured by `scripts/measure-unbounded-reads`, not by counting `find(` against `limit(`. The raw count of `.find(` with no `.limit()` nearby is 304, but 50 are `{ $in: ids }` lookups bounded by the request's own id list and the rest are reference reads; only the 84 are a page that slows as the firm ages. | `node -e "require('./scripts/measure-unbounded-reads').measure()"`; `__tests__/unboundedReadRatchet.test.js` | Pay down per route as it is touched; a report route that aggregates is the case where a limit is wrong. `utils/queryBounds.js` caps every `find()` at 25,000 rows until then, and logs the model once per process so the call site can be found. |
| 8 | ~~605 registrations against 547 `authorize(` calls.~~ Attributed: **30** registrations have no guard in their own middleware chain, and each has a reason — mount-level `authenticateJWT` (notifications, GSTIN lookup, workspace summary, whose queues are gated per-role inside the handler), `publicTenant` on the public product/order/verification surface, `authenticatePortalCustomer` at `router.use` for the portal, pre-session credential routes, and two HMAC-verified webhooks. No route was missing a check it needed. | `server/__tests__/routeAuthAllowlist.json` (30 entries, each with a reason); `routeAuthCoverage.test.js` | Nothing outstanding. The test fails on a new unguarded route and on an allowlist entry that has since gained a guard, so the list can only shrink. |

### UI: modern and minimal — the remaining moves, in order

Every substitution-level move is done: one action button, one surface
vocabulary, one dialog shell, one weight source, one table chrome, one money
node, one filter panel, one figure tile. What is left changes structure, and the three passes in
this section show the method that works: take the block that has a name, give it
that name, and re-baseline.

1. ~~Split the twelve files over 600 lines~~ **Done.** 0 files over 600; the
   largest is `AddInvoiceModal` at 599. Every screen was split into a hook plus
   section components, one file per pass.
2. ~~Collapse the two dropdown implementations~~ **Done.**
   `components/FilterDropdown.tsx` is the single implementation and the
   `filterDropdown*` / `customSelect*` families are at 0 keys.
3. ~~Type one `any` file per pass~~ **Done.** `tests/any-baseline.json` is `{}`
   and a live scan finds 0.
4. ~~Retire the concatenated names~~ **Done.** 43 remained, all 43 were renamed
   to intent in one pass and seven unused ones deleted; `concatenated-style-name`
   now sits at 0 with an empty baseline.
5. **Bound the unbounded reads (#7).** Still open, and it is the one item where
   the number was the wrong target. A live scan of `routes/**/*.js` finds 304
   `.find(` calls with no `.limit()` in the next 300 characters, but 50 of them
   are `{ $in: ids }` lookups bounded by the ids the request already carries —
   adding a limit there would silently truncate a join. Of the remaining 254 on
   plain filters, 84 are on collections that grow with every transaction; those
   are the ones `__tests__/unboundedReadRatchet.test.js` ratchets across 30
   files, and `utils/queryBounds.js` caps every `find()` at 25,000 rows in the
   meantime, logging the model once per process. So the open work is "page the
   endpoint that shows 84 reads to a user", per route, not 229 edits.

What to delete rather than restyle: the second table implementation, the
per-dialog bodies, the local `card`/`emptyText` variants, and the generated
style key names. Each is a place where two screens can disagree.

**The figure tile was the seventh vocabulary, and it is now closed.** Five
names did one job — `statCard` in three modules, `metricCard` in two,
`kpiCard`, and the marketing tab's own `mkStatCard` / `mkMetricCard` pair — each
with its own label case, value size and padding. `MetricTile` already existed;
the marketing analytics tab now renders six of them instead of two rows of local
cards and two hand-built tables, and the profit-and-loss view, the GSTR-1
summary and the MRP plan followed. 60 style keys went with them, and the
marketing tab gained the empty state it never had. The remaining five families
followed — trial balance, balance sheet, GST books, payments, credit notes and
the raw-materials tab — so a `bespoke-stat-card` check now sits at **0** with an
empty baseline. It counts a base key only, which is why `statCardPrimary` is
covered as part of its family while `statusCard` and `metricDictionaryCard` are
not figures at all; the self-test pins all three. A flat strip of label and
value with no card — the pricing page — is a lighter treatment, not a copy of
the tile, and is not counted.

## Current state — 2026-12-10, branch `feat/api-types`

Re-measured on `feat/api-types`: frontend `tsc` clean, 308 tests pass, 0 lint
errors / 49 warnings, `expo export --platform web` succeeds, conformance gate 0
for every rule except `screen-too-long` (12 files); server 322 suites / 1,680
tests pass under `NODE_OPTIONS=--max-old-space-size=4096 npm run test:ci` (the
default heap aborts with exit 134 on this box).

Screen-level `any` is 931 across 128 files.

### What changed

- **The route-auth gap is attributed, not fixed, and now guarded.**
  `server/scripts/route-auth-allowlist.js` walks every registration and inspects
  the middleware chain instead of counting `authorize(` literals. 30
  registrations have no guard of their own and each is recorded with its reason
  in `__tests__/routeAuthAllowlist.json`; `routeAuthCoverage.test.js` fails on a
  new unguarded route *and* on an allowlist entry that has since gained a guard.
  Verified by adding an unguarded probe route: the test failed, the route was
  removed.
- **The screen-`any` metric now covers casts.** `: any` alone left
  `payload as any` invisible. The baseline counts annotations, casts and generic
  arguments: 921 across 119 files, replacing the 694-annotation measure. That is
  a metric change, not a regression — the new number is the floor.
- **`InvoiceDetailModal` 33 → 0.** The casts were `(invoice as any).dispatch`:
  `GET /invoices` attaches the whole Dispatch document per row, and the client
  type had no such field. `InvoiceDispatch` now mirrors the model, and
  `utils/razorpay.ts` declares the Checkout script the payment button injects.
- **`RouteScreen_orders` 30 → 0.** `(api as any).updateOrderDetails` hid a
  payload mismatch: the route accepts `courierName, trackingId, courierLink,
  adminNotes` and the client type did not declare them, while the screen sent
  them anyway. `OrderUpdatePayload` now names the body the route applies.

### New misalignments found while typing those two files

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 9 | The order detail panel read `selectedOrder.paymentMethod === 'COD'` to choose between "Courier COD Clearing" and "Razorpay Online Clearing". An order has no `paymentMethod` — the model has `paymentTerms` — so the comparison was always `undefined === 'COD'` and **every** order, COD included, claimed to be routed through Razorpay. | `models/Order.js` has no `paymentMethod`; `screens/integrated/RouteScreen_orders.tsx` | Fixed: the line now shows item count and total. Payment routing belongs to the payment record, which is where it is recorded. |
| 10 | `PUT /orders/:id` advertised `billingAddress`, `customerPoNo`, `expectedDeliveryDate` and `priority` in its `allowed` list, but `schemas.orderSchema` does not declare them, so zod stripped them before the handler and those four could never be updated. | `server/routes/sales/orders.js` `allowed` array vs `server/validation/schemas.js` `orderSchema` | Fixed by deleting them from `allowed`: no client sends them (`RouteScreen_orders` sends only courier, tracking and notes), so the entries described a capability that did not exist. Adding them to `orderSchema` would be a feature, and the model fields stay at their defaults until someone asks for it. |
| 11 | **Correction.** An earlier draft of this document claimed `GET /system/openapi.json` was served without auth. It is not: there is no such path. The spec is mounted at `/api/docs/openapi.json` and `server.js` passes `config.isProduction ? authenticateJWT : next`, so production already requires a token. The claim came from reading the router in isolation instead of its mount. | `server.js` line 387, `routes/system/swaggerDoc.js` | Fixed the claim, and pinned it: `__tests__/openapiSpec.test.js` asserts the mount still carries the guard. |


The first one is the pattern to watch for: a cast around a field the server does
not send is not a typing problem, it is a UI statement that is always false. Both
screens' `any`s were of that shape, which is why they came out in one pass each
rather than thirty small ones.

### One dropdown, one select

The duplicated-dropdown item is done, and it is worth recording what it was
because the same shape will recur.

Six toolbar filters (contacts, customers, products, sale invoices, payments,
inventories) and four in-dialog form pickers (payment terms in the customer,
vendor and invoice-override forms; source warehouse in the quotation, sale
invoice and stock-entry forms) were copies of one button-panel-item markup.
Each copy carried its own six style keys and its own hand-placed panel offset.

- `components/FilterDropdown` replaces the six toolbar copies. It is generic
  over the option id, so `setFilterType(t.id as any)` and
  `setActiveTab(id as 'gst' | 'cash')` are gone. The panel anchors to its
  trigger instead of `{ top: 40, right: 0 }`, which also fixed the products
  filter: its panel sat 50px off and its selected row was never highlighted.
- `components/InlineSelect` replaces the four form pickers. The web branch is a
  native `<select>`, native renders the shell as the tap target, and the panel
  follows the field at `top: '100%'` instead of `top: 75` / `top: 50`.
- 58 dead style keys deleted. Keys declared in three or more modules: 84 → 74.
  Screen-level `any`: 933 → 931.

Left alone on purpose: the searchable party and vendor pickers
(`AddInvoiceModal` both variants, `AddQuotationModal`, `AddStockModal`). They
accept free text as the value — "use typed custom name" — so they are
comboboxes, not selects, and folding them into a select would delete a
behaviour. They are the next candidate for a shared component, and it is a
different component.

### What is still open

Rows 1, 3 and 7 of the ranked table above: 12 files over 600 lines, 931
screen-level `any` one file at a time, and the unbounded `find()` calls per
route as each is touched. Rows 2, 5 and 8 are closed; row 6 needs no work.

The `find()` count needs a caveat before anyone acts on it. A grep for
`.find(` without `.limit(` reports 392 in `server/routes`, but that counts
array methods and endpoints that already paginate behind
`if (!hasPagination)`. The real pattern is the `!hasPagination` early return,
which serves *every* row when the caller omits `page`: for example
`GET /medical-reps/:mrId/assignments` in `routes/crm/medicalReps.js`. Fixing it
means choosing a ceiling per collection and honouring the existing
`X-Results-Truncated` convention, which is a design decision per route, not a
sweep.

## 2026-12-10 (after the screen decomposition pass) — re-measured on `feat/api-types`

Measured at `934ea113`. This pass took the ranked row 1 of the previous section
to zero: every file the ceiling flagged was split by concern rather than
restyled. Nothing here changes behaviour — each move names a block that already
existed and hands it the props it was already reading from the closure.

### Gates, measured

| Gate | Result |
|---|---|
| `npx tsc --noEmit` (client) | clean |
| `npm test` (client) | 308 pass, 0 fail |
| `npm run lint` (client) | 0 errors, 49 warnings (ceiling 80) |
| `node scripts/ui-conformance.cjs` | every rule at zero, `screen-too-long` included; its baseline entry and the `dead-style-key` entry are both `{}` |
| `node scripts/any-baseline.cjs` | 883 across 128 files (was 921 across 119) |

### Closed since the previous section

| Was | Now |
|---|---|
| 12 files over the 600-line ceiling | 0. `RouteScreen_salescrm` 841 → 590, `AddQuotationModal` 751 → 440, `CompanySettingsTab` 728 → split, `RouteScreen_sales-workspace` 718 → 546, `RouteScreen_inventories` 717 → 587, `useProductForm` 706 → 530, `RouteScreen_orders` 697 → 539, `RouteScreen_manufacturing` 693 → 575, `RouteScreen_compliance` 670 → 473, `RouteScreen_campaigns` 664 → 474, `RouteScreen_gst-returns` 652 → 465, `app/ageing` 601 → 440 |
| `useProductForm` held state, the 120-line prefill effect, the save orchestration and the row mutators | `productFormSave.ts` (create or update the parent, sync the size variants, drop the removed ones, configure both BOMs), `productFormPrefill.ts` (one typed snapshot instead of forty `setState` calls inside a `try`), `productFormRows.ts` (pure row edits; the `as any` copies are gone), `productFormPayload.ts` (types and payload builders, already pure) |
| `CompanySettingsTab` 728 lines mixed firm identity, licences, bank/UPI and gateway credentials | `CompanyGeneralTab` holds the identity block; the props contract is `company/companyTabProps.ts`, typed, so the tab no longer takes `any` |
| The orders screen carried its detail drawer, its style sheet and three pieces of state it never read | `features/orders/OrderDetailDrawer.tsx` plus `orderStyles.ts`, shared by the drawer and the screen |
| The compliance screen carried three modal bodies that each repeated the same label-plus-input block | `features/compliance/ComplianceModals.tsx` with a local `Field`, and typed equipment, calibration and deviation drafts |
| The manufacturing screen carried five tab bodies and two copies of the trace-lookup logic | `ManufacturingTabContent` takes the same grouped hook returns the modal host already took; `useBatchTrace` serves both the material and the batch path. Removing the tab bodies left 288 of the 330 names the screen destructured from `state` unused, and they are gone |
| The sales workspace, the inventories screen and the product form each rendered their panels inline | `features/sales-workspace/`, `features/inventories/components/`, `features/products/` — each screen now composes named regions and keeps its state |

### Missing or misaligned code — what is left

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 1 | 883 screen-level `any` across 128 files, concentrated in the product formulation step (26), the manufacturing derived hook and launch dialog (23 each) and the sales workspace (22) | `node scripts/any-baseline.cjs` | One file per pass, top of the list first. The two wins so far were both one missing server shape, so start by checking whether the field is declared at all |
| 2 | 229 awaited `Model.find({…})` calls still carry no `limit()` | scan of `routes/**/*.js` | Pay down per route as it is touched; an aggregating report is the case where a limit is wrong |
| 3 | ~~`GET /system/openapi.json` is served without auth~~ — it was already gated at `/api/docs`, and a test now pins the mount | `server.js`, `__tests__/openapiSpec.test.js` | Done |

### UI: modern and minimal — where the structure now stands

Every substitution-level move is done and gated, and the structural one — the
600-line ceiling — is now empty. What that buys is not a new visual language but
a reviewable one: each screen is a list of named regions, so the next visual
change has somewhere to land.

1. **Rename the generated style keys as each file is opened (#4 above).** 231
   keys; the sheets are now small enough that a rename is a local diff.
2. **Collapse the two dropdown implementations.** `filterDropdown*` and
   `customSelect*` are six keys each across ~10 screens while `FilterDropdown`
   and `InlineSelect` already exist.
3. **`variant` props on `card` and `emptyText`.** 84 names doing six jobs; the
   difference is a radius or a margin, not a component.
4. **Type one `any` file per pass.** The ratchet fails on growth and on stale
   entries, so a typed file must be re-baselined in the same commit.

What to delete rather than restyle is unchanged: the second table
implementation, the per-dialog bodies, the local `card`/`emptyText` variants and
the generated style key names.

---

## Re-measurement after the typing pass

The `any` ratchet in the table above read 883 across 128 files when it was
written. Eight files were then typed, and each one turned out to be the same
kind of finding: the cast was not standing in for unknown data, it was standing
in for a type that had never been written down.

| File | Was | Now | What the casts were hiding |
|---|---|---|---|
| `products/modals/steps/*` (6 files) | 26 + 3 each | 0 | `styles: any` on every step, though `useStyles` returns the sheet merged with `createCommonStyles`; handler props as `(...args: any[]) => any` |
| `hooks/useManufacturingDerived.tsx` | 23 | 0 | Five report slots as `Dispatch<SetStateAction<any>>`; `formulationBasis` missing from `BillOfMaterials` |
| `modals/LaunchBatchModal.tsx` | 23 | 0 | Unit city, vendor company and licence, three BOM job-work defaults, all declared |
| `hooks/useTraceAndReports.ts` | 19 | 0 | The same five report slots, plus ten `catch (err: any)` |
| `modals/RawMaterialModal.tsx` | 20 | 0 | Eighteen taxonomy fields read through a six-field inline parameter type; `HerbDetails` was missing the five GBIF fields the server returns |
| `hooks/useMaterialEditor.ts` | 11 | 0 | `materialType`, `packagingType`, `materialGrade`, `specification`, `stockLevel`, all on `RawMaterial` |
| `hooks/useManufacturingData.ts` | 9 | 0 | Search param, batch-loading ref, analytics setter, toast |

Client total: **931 → 741 across 121 files**. The two server shapes that had to
be declared first were `BillOfMaterials.formulationBasis`/`formulationBasisUnit`
and the GBIF half of `HerbDetails`; both exist in the models and in the route
responses, and neither was in the client type.

Two dead branches fell out of the same work, which is the argument for doing it:
`RawMaterialEntry.warehouseId` is never populated, and a pharmacopoeia row never
carries `isScheduleE1`. Both were read as possibly-object or possibly-present,
and neither can be.

Gates after the pass: `npx tsc --noEmit` clean, 308 client tests pass, ESLint 0
errors / 49 warnings, conformance gate 0 across every rule.

## 2026-12-10 (whole-project re-measurement) — the list to work from

Measured on the whole tree, client and server, not on a diff. The numbers below
are the ones to trust over any earlier section.

### Gates, measured

| Gate | Value |
|---|---|
| `npx tsc --noEmit` | clean |
| client tests | 309 pass, 0 fail |
| server tests | 328 test files under `server/__tests__` |
| ESLint | 0 errors, 49 warnings — all 49 are `react-hooks/exhaustive-deps` |
| UI conformance | 0 across all 31 rules |
| `any` in the client | 536 across 108 files |
| dead style keys, hard-coded colours, off-scale spacing, radius literals | 0 |

The tree is 363 TypeScript files and ~73k lines: 61 route files under `app/`,
19 integrated screens, and the server's 579 route paths. The gates that exist are
green; everything below is a gate that does not exist yet, or a gate that looks
green because it cannot see the thing it should catch.

### Closed since the previous section

| File | Was | Now | What the casts were hiding |
|---|---|---|---|
| `parties/vendors/modals/VendorDetailModal.tsx` | 14 | 0 | Scorecard, ledger and activity feed as `any`; `vendor.manufacturingLicenseExpiry` and `vendor.recordTracking` cast although both are on `Vendor` |
| `app/contacts/index.tsx` | 13 | 0 | `item: any` on all seven table columns, severing `DataTable`'s own generic inference; icon names widened to `string` in an inline array |
| `app/products/index.tsx`, `app/invoices/sale.tsx`, `screens/integrated/RouteScreen_reports.tsx`, `app/contacts/index.tsx` | 4 casts | 0 | The same `{ position: 'fixed' as any }` backdrop, now `webFixedOverlay(zIndex)` in `utils/webOverlay.ts` |

`VendorActivityEvent` is new: the domain function declared the activity row
without `sourceRoute`, which `GET /purchase-orders/vendor-activity/:vendorId` has
always sent on goods receipts and supplier returns. The modal read that field to
decide whether a row was tappable, so the type said a field the code depended on
did not exist. This is the third shape of the same failure this week, after the
QC release fields on `BatchProduction` and the GBIF half of `HerbDetails`.

### Missing or misaligned code — ranked by cost of leaving it

1. **536 `any` across 108 screen files.** The cast is almost never standing in
   for unknown data; it is standing in for a type nobody wrote down, and in three
   cases out of three this week, the type was missing because the *server field*
   was missing from the client type. Ranked order to continue: `BMRReportModal`,
   `BOMModal`, `FinishedProductQcModal`, `MrExpensesTab`,
   `RouteScreen_incoming-qc` (13 each), then `app/index.tsx`,
   `useProductionRunActions`, `RouteScreen_manufacturing` (12 each). Expect a
   server type fix behind roughly one file in five.

2. **49 `exhaustive-deps` warnings, 12 files, worst `RouteScreen_manufacturing`
   (5).** These are not style. An effect that calls `load` without depending on it
   keeps the search string and filter from the render that created it, which is
   the same class of bug as the paged-envelope one below: the screen looks right
   and shows yesterday's data. Fixing them means either `useCallback` on the
   loader or reading through a ref, and each one needs a check that the intended
   behaviour is "refetch on filter change" and not "refetch once".

3. **12 raw DOM form controls in 7 files bypass the design system.** They are
   `React.createElement('input' | 'select', …)` for `type="date"` and friends, in
   `AdjustStockModal`, `AddStockModal`, `StockLedgerModal`, `PaymentModals`,
   `VendorLedgerModal`, `CustomerLedgerModal` and `AddInvoiceModal`. Each one
   loses the focus ring (`outline: 'none'`, with no shell drawing one), the label
   association `FormField` provides, the error announcement, and types its change
   handler as `(e: any)`. The `raw-textinput` conformance rule cannot see them
   because it matches RN `<TextInput>`. Either extend that rule to the DOM tag or
   route these through `InputShell`.

4. **Nothing compares the client's endpoint inventory with the server's.** The
   client's domain modules hold about 170 call sites; the server declares 579
   route paths. `apiRegistry` proves
   every domain method is merged onto the client, and
   `routeValidationCoverage` proves every server mutation validates its body, but
   no gate proves a client path exists on the server. A rename on either side
   fails at runtime, on the screen, for the user. This is testable: walk
   `app._router.stack` in a server test and diff it against a manifest the client
   tests emit.

5. **`listEnvelope` is tested but not enforced.** `useReportsWorkspace` was
   storing `{ data, total }` envelopes into four array states; `toRows` existed
   and was covered the whole time. A rule that flags an API result assigned
   straight into array state would have caught it, and would catch the next one.

6. **Client types are hand-maintained against 579 server routes.** Every drift
   found this week was found by accident, while typing something else. The
   structural fix is generating the response types from the models or from the
   zod schemas the routes already parse, and diffing in CI; the typing pass is
   the manual version of the same job and will keep finding these one at a time
   until that exists.

### UI: modern and minimal — the remaining moves, in order

The conformance gate is at zero on 31 rules and the design tokens are already
the right shape: one 4-point spacing scale, three radii, three motion durations,
eight type roles, `NumericText` for tabular figures, `Money` as the only way to
print an amount. So the work left is not "add a design system". It is the four
things the gate cannot measure:

1. **Focus visibility on web.** 12 `outline: 'none'` across 9 files, 7 of them
   the raw controls above. `AppTextInput` and `PressableOpacity` both handle
   focus properly — border colour on native, a 2px ring on web — so the fix is
   to make the raw controls use those components, then add a rule that forbids
   `outline: 'none'` outside a component that draws a ring. `UI_STANDARDS.md`
   already requires keyboard focus; nothing enforces it.

2. **One loading vocabulary.** 32 files still render `ActivityIndicator`, 30
   carry a skeleton or shimmer. Pick by surface class rather than by author:
   skeleton for a table or a card whose shape is known, spinner only for an
   action inside a button, and nothing that flashes for a request already cached.
   `LoaderOverlay` exists; the inconsistency is which one a screen reaches for.

3. **Density, as a setting rather than a taste.** The app is table-heavy and the
   row height is fixed everywhere. A compact mode at ~36px rows with the same
   44px hit area on the controls that matter would make the dense screens
   (inventory, ledgers, manufacturing) feel current without shrinking type.

4. **Motion where it explains a change.** `Motion.fast` and `Motion.base` are
   referenced 9 times in the whole app, and `PressableOpacity` already honours
   reduced-motion. The cheap wins are the surfaces that currently appear
   instantly: dropdown open, filter chip applied, row added to a list. Not a
   page transition.

5. **Empty and error states at the same quality as the happy path.** `EmptyState`
   and `WorkspaceError` exist and the rule enforces their use, but the copy is
   uneven: several screens say "No data" where one sentence and one action would
   do. This is a copy pass over `EmptyState` call sites, not a component change.

## 2026-12-10 (after the manufacturing typing pass) — re-measured on `work/pending-pass`

Measured at `0344ff1a`. This pass took the manufacturing surface — the
concentration the previous section named first — from 25 `any` to zero, and the
client total from 883 to 387. Every fix was a missing or wrong payload shape,
not a local annotation.

### Gates, measured

| Gate | Result |
|---|---|
| `npx tsc --noEmit` (client) | clean |
| `npm test` (client) | 309 pass, 0 fail |
| `npm run lint` (client) | 0 errors, 48 warnings (ceiling 80) |
| `node scripts/ui-conformance.cjs` | every rule at zero |
| `node scripts/any-baseline.cjs` | 387 across 90 files (was 883 across 128) |
| `npx jest __tests__/pharmacopoeia*.test.js __tests__/bmrPharmacopoeiaReadService.test.js` (server) | 14 pass, 0 fail |

### Closed since the previous section

| Was | Now |
|---|---|
| `BatchLifecycleCockpit` declared three evidence lists as `unknown[]` and stopped before the two traceability lists the route also sends | Typed to the route's projection; the modal body is its own component over a non-null payload |
| The cockpit derived `lifecycle`, `qualityEvidence` and `traceability` with `|| {}` **before** the null guard, so every section read off an empty object | Derived inside the guarded body; each field read is now checked |
| `startBatchProduction` declared `expiryDate` only on the implementation, not the interface, and sent `shelfLifeMonths` that no schema reads | `expiryDate?: string \| null` on both; `shelfLifeMonths` dropped from the payload |
| `CertificateOfAnalysis` stopped at the flat fields, so the modal took the whole document as `any` | All four test blocks plus `tests` declared from the model |
| The CoA print template read `firmDetails`, `batchDetails`, `inspectorSignature` and `marketReleaserSignature`, none of which any route sends, and used `FIRM_DETAILS.licenseNo` / `.gmpCertNo`, which are not fields of `FirmDetails` | Dead fallbacks removed; the constants now use `manufacturingLicenseNo` / `gmpCertificateNo` |
| `PharmacopoeiaEntry` omitted `synonyms`, `rasa`, `guna` and `therapeuticUses`, which the modal renders | Declared, optional, because a lean read of an older record omits them |
| `ManufacturingStage` omitted `targetCompletionDate`, `targetDurationDays/Hours` and the performer names the scheduler reads | Declared; the analytics timeline reuses the type instead of an anonymous shape |
| `RawMaterialsTab`, `ManufacturingUnitsTab`, `ProductionSchedulerTab`, `PharmacopoeiaModal`, `CoAModal`, `ConfirmDeleteModal`, `useManufacturingData`, `manufacturingHelpers` | 25 `any` → 0 |

### New misalignments found while typing them

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 12 | **The Schedule E1 warning could never appear.** `PUT /pharmacopoeia/:id` accepts `isScheduleE1` in the body, the client modal renders a red "Schedule E1 Toxic Herb" badge from it, and `models/PharmacopoeiaEntry.js` had no such path — so Mongoose dropped the value on save (strict mode) and every entry read back `undefined`. | `server/routes/manufacturing/pharmacopoeia.js` ~107 vs `server/models/PharmacopoeiaEntry.js` | Fixed: the schema declares the boolean. Existing documents read `false` on hydration, so no migration is needed; `PharmacopoeiaEntry.isScheduleE1` stays optional because lean reads of older rows omit it. |
| 13 | **The CoA printed measured values the lab never measured.** `coaData.physicochemicalTests?.phValue \|\| 5.2` and eleven siblings substituted a plausible number when the field was `null`, every row was stamped `PASS`, and the verdict defaulted to `PASSED & APPROVED FOR MARKET DISTRIBUTION`. A batch with nothing tested printed a certificate of passing results. | `features/manufacturing/modals/CoAModal.tsx` `handlePrintPdf`, `physicochemicalRows` | Fixed: `features/manufacturing/coaResults.ts` owns the wording. A missing reading prints `Not tested`, a row is `PASS`/`FAIL` only when a reading exists (from the section's own `passed` flag), the overall verdict is `overallResult` and otherwise `PENDING`, and a sheet whose `officialCertificate` is false carries a red DRAFT banner. Invented identifiers (a certificate number, `100g`, signature names) now print `—`. Covered by `tests/coaResults.test.cjs`. |
| 14 | The raw materials tab took `expiryAlerts: any[]` while the state hook fills it with raw material lots. Reading it as `ExpiryAlert[]` (finished goods) hid that the card reads `rawMaterialId`, `qty` and `expiryDate` — `RawMaterialEntry` fields. | `features/manufacturing/components/RawMaterialsTab.tsx` | Fixed: the prop is `RawMaterialEntry[]`; three reads that assumed a populated reference was an object now go through `populated()`. |

The pattern held again: in every file the `any` was standing in for a shape the
server does send, and typing it surfaced one field the server silently drops
(#12) and one document that states something untrue (#13).

### Missing or misaligned code — what is left

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 1 | 387 screen-level `any` across 90 files. The manufacturing concentration is gone; the largest remaining files are 11 each (`useDoctorsWorkspace`, `MrPortfolioTab`, `RawMaterialsReportTab`, `RouteScreen_rbac`) | `node scripts/any-baseline.cjs` | One file per pass, top of the list first |
| 2 | 38 files still import a money formatter. Every remaining use is a string context — print templates, toast copy, `<option>` text, chart axes, props typed `string` — and `money-format-import` holds them at that count | `node scripts/ui-conformance.cjs` | Convert as each file is opened; the ratchet blocks a new import |
| 3 | 229 awaited `Model.find({…})` calls still carry no `limit()` | scan of `routes/**/*.js` | Pay down per route as it is touched; an aggregating report is the case where a limit is wrong |
| 4 | ~~`GET /system/openapi.json` is served without auth~~ — it was already gated at `/api/docs`, and a test now pins the mount | `server.js`, `__tests__/openapiSpec.test.js` | Done |

### UI: modern and minimal — what is actually left, measured

The visual system is already in place: `Spacing` on an 8pt rhythm, `Radius`
`{6, 12, 999}`, `Typography` carrying one weight per role, `Shadows` reserved
for overlays, `Motion` at 160/240 ms, dark mode following the OS, and a density
toggle. Conformance rules hold colour, currency, spacing, table chrome and
modal padding at zero. So "more modern" is no longer a restyle; it is removing
the places where two screens still make the same decision twice.

Measured today, ordered by how much of the interface each one moves:

| # | Lever | Measured | Why it reads as dated |
|---|---|---|---|
| 1 | ~~Money columns are plain text.~~ **Landed.** `Money` is now used in 51 files (was 36): the two ledgers, both invoice dialogs and `InvoiceTotals`, the quotation editor, the payments sheet, the credit-note dialog, the raw-materials report, batch cards, inventory rows, purchase orders, samples and product variant prices. A `signed` prop covers ledger debit/credit columns. `money-format-import` now ratchets the 38 files whose remaining use is a string context. | `grep -rl '<Money'` = 51; `comm -23` = 15 | Digit columns line up now, which is what makes a ledger read as a ledger. |
| 2 | **One card, twenty-two names.** 22 style keys begin with `card`, and 10 with `sectionTitle`. Each is a radius or a margin apart. | `grep '^  card' *Styles.ts` | Two screens showing the same object at two radii is the thing a user notices without being able to name. `variant` props on the shared card and section header collapse them. |
| 3 | **348 hand-built touch targets against 206 `WorkspaceButton`.** The remainder are rows and chips, which are not buttons, plus the ones that are. | element counts | Hand-built actions drift in height, disabled treatment and press feedback, which is what "unpolished" means in practice. |
| 4 | **Empty and error copy is uneven.** The components exist and are enforced; the sentences are per-screen. | `EmptyState` call sites | "No data" beside a well-written empty state is the cheapest perceived-quality gap left. |
| 5 | **Generated style keys.** Names like `rowFlexWrapWrapGapMd` describe the CSS, not the intent, so a reviewer cannot tell `textXsMuted` from `textSmMuted` without opening both. | script over `key: {` | Not visible to a user, but it is why moves 2 and 3 keep re-appearing: the names hide the duplicates. |

Two things not to do. Do not add a component library on top of this one; the
tokens and primitives already cover what a library would provide, and the
conformance rules would then have two systems to police. And do not tighten
density further before move 1 lands — tabular figures change how much whitespace
a table needs, so the two should be judged together.

## 2026-12-10 (after the catch sweep) — re-measured on `work/pending-pass`

Measured at `f72a2cc6`. Two passes: the four largest files from the list the
previous section ended with, then every `catch (x: any)` in the client.

The catch sweep is the part worth reporting. `catch (err: any)` appeared 133
times across 56 files, and every one of those blocks did the same thing with the
error: `err?.message || 'a sentence'`. The annotation bought exactly one property
read. Dropping it and routing the read through `messageOf(err, fallback)` was
mechanical for 124 sites; the other nine built the message differently
(`'Failed: ' + err.message`, `${err.message}`, `e.message` passed straight to a
setter) and each now names its own fallback rather than printing `undefined` at
the user. `tsc` found all nine, which is the argument for doing it this way round:
the compiler lists the sites that were doing something other than the common
pattern.

### Gates, measured

| Gate | Result |
|---|---|
| `npx tsc --noEmit` (client) | clean |
| `npm test` (client) | 313 pass, 0 fail |
| `npm run lint` (client) | 0 errors, 48 warnings |
| `node scripts/ui-conformance.cjs` | `money-format-import` 38 in 38 files, every other rule at zero |
| `node scripts/any-baseline.cjs` | 187 across 70 files (was 387 across 90) |
| `npx jest __tests__/openapiSpec.test.js` (server) | 4 pass, 0 fail |

### Closed since the previous section

| Was | Now |
|---|---|
| `useDoctorsWorkspace` 11, `MrPortfolioTab` 11, `RawMaterialsReportTab` 11, `RouteScreen_rbac` 11 | 0 each. In all four the `any` was a prop or a narrowing the workspace had already typed; `MrPortfolioTab`'s three `t as any` casts existed only because the option arrays widened to `string[]`, which `as const` prevents |
| 133 `catch (err: any)` across 56 files | 0. Bindings are `unknown`, messages go through `messageOf` |
| `TransfersTab` and `WarehousesTab` rows were `(item: any)` inside every column render | `StockTransfer[]` and `Warehouse[]`. `StockTransfer._id` was optional, which no document allows — the transfer actions all take a string id |
| The receivables ageing screen had no type for its own payload | `ReceivableAgeingResponse`, `ReceivableAgeingParty`, `ReceivableAgeingInvoice` describe what `services/invoiceAgingService.js` builds, and the API overloads use them |

### New misalignments found while typing them

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 15 | The receivables ageing screen rendered the per-invoice outstanding column from `inv.outstanding`. `services/invoiceAgingService.js` never sets that field — it builds `{ amount, amountPaid, balanceDue, daysOld, daysOverdue, bracket }` — so the column showed `₹NaN` for every row. The ageing API's declared return type hid it by typing the whole payload as `customers: any[]`. | `app/ageing/index.tsx`, `services/invoiceAgingService.js`, `utils/api/domains/finance.ts` | Fixed: the column reads `balanceDue`, and the three new types describe the payload the service actually builds, so the next field that does not exist fails the build instead of printing NaN. |
| 16 | **Correction to this document.** The openapi row in the section above claimed the spec was served without auth. It is not: `/api/docs/openapi.json` has passed `config.isProduction ? authenticateJWT : next` since it was mounted. The claim came from reading `routes/system/swaggerDoc.js` without its mount. | `server.js` line 387 | The claim is corrected in place, and `__tests__/openapiSpec.test.js` now fails if the guard is dropped. |

### Missing or misaligned code — what is left

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 1 | 187 screen-level `any` across 70 files, down from 387 across 90. No file is above 10 now; the tail is long and flat | `node scripts/any-baseline.cjs` | One file per pass, top of the list first. Each of the last three passes found a payload field the client read and the server never sent, so read the route before the screen |
| 2 | 38 files still import a money formatter. Every remaining use is a string context — print templates, toast copy, `<option>` text, chart axes, props typed `string` | `node scripts/ui-conformance.cjs` | Convert as each file is opened; the ratchet blocks a new import |
| 3 | 229 awaited `Model.find({…})` calls still carry no `limit()` | scan of `routes/**/*.js` | Pay down per route as it is touched; an aggregating report is the case where a limit is wrong |
| 4 | `MrAttendanceTab`, `MrVisitsTab` and `ProfileFormsTab` declare their workspace props as `any` (10 each) | `features/medicalreps/tabs/`, `features/profile/ProfileFormsTab.tsx` | These are `Pick<ReturnType<typeof useMrActivity>, …>` jobs; the hooks are already typed, so the props can be derived instead of re-declared |

## 2026-12-10 (after the prop-derivation pass) — re-measured on `work/pending-pass`

Four commits on top of `51abf096`: `ec333d88` (stock row styles restored, three
tab prop bags derived), `e26265b3` (analytics screens typed, `PackSerial`
corrected), `3b3742c8` (hierarchy seats typed) and `1535065a` (payment party
picker typed).

| Gate | Result |
|---|---|
| `npx tsc --noEmit` (client) | 0 errors |
| `npx eslint . --prune-suppressions` (client) | 0 errors, 48 warnings |
| `npm test` (client) | 313 pass, 0 fail |
| `node scripts/ui-conformance.cjs` | `money-format-import` 38 in 38 files, every other rule at zero |
| `node scripts/any-baseline.cjs` | 125 across 62 files (was 387 across 90) |
| `npx eslint` (server) | clean |

### The headline finding: an `any` prop hid a component from the purge

`ec2cebd2` deleted 237 style keys that "nothing reads". `InventoryRow` read 50
of them — `rowPressable`, `rowCard`, the whole `breakdown*` block, the vendor
money column — and the purge deleted every one, because attribution follows
imports and that component imports no sheet: its `styles` arrive through an
`any` prop. Since then every `style={styles.x}` in the stock row has been
`undefined`, so the inventory table rendered without card chrome, padding,
badges or the expanded breakdown layout.

That commit's message said "tsc then arbitrated the deletions: it names every
key that is still read". It could not. The reads were typed `any`, and `any`
opts a file out of every static check that reasons about it — including the
gates written to protect the design system. The conformance script has since
grown an `opaque` fallback for exactly this case (a file that reads `styles.x`
without importing a sheet counts as a consumer of every sheet), which is why the
rule reads zero today, but the damage predates it.

The 50 definitions are restored verbatim from `ec2cebd2^` and the prop bag is
typed, so tsc arbitrates for real now. `Radius.xs` became `Radius.sm`: Radius
has since been reduced to three steps.

### New misalignments found while typing

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 17 | The stock row printed `MRP: <Money value={vd.mrp}>`. Neither `InventoryEntry` nor the `/inventory/consolidated` aggregation projects an MRP, so the line always printed an empty value. | `features/inventories/components/InventoryRow.tsx`, `routes/inventory/inventory-entries.js` | Removed rather than invented. |
| 18 | The firm list printed `f.firmGstin`. `GET /auth/firms` spreads the Firm document, whose field is `gstin`, so the GSTIN suffix never rendered. | `features/profile/ProfileFormsTab.tsx`, `routes/auth/auth.js:310` | Reads `gstin`; `FirmSummary` already declared it. |
| 19 | `PackSerial` described the `SerializedPack` document (`_id`, `productId`, `packIndex`, `revokedAt`, `revocationReason`). The route projects a label (`id`, `verifyUrl`, `qrImageDataUrl`) and renders the QR server-side so the signing secret never reaches the client. The screen was right and the type was wrong. | `utils/api/types/manufacturing.ts`, `routes/manufacturing/packSerialisation.js:119` | The type is now the projection. |
| 20 | `MetricDictionary` and `DemandForecastBacktest` had no type at all; both payloads were `any` at the call site. | `app/ai-analytics/index.tsx` | Written from `services/metricDictionary.js` and `computeDemandForecastBacktest`; the error metrics are `number \| null` because MAE, WAPE and MAPE are null when no product-month qualified. |

### The pattern that closed the tab prop bags

Four tab surfaces re-declared their hook's state as `any` (10 each). They now
derive:

```ts
type Workspace = ReturnType<typeof useMrActivity>;
interface Props extends Pick<Workspace, 'visits' | 'doctors' | 'products' | …> {}
```

Where a prop is not on the hook — `getDisplayName`, `formatVendorDisplay`,
`openAdjustStock` — it is declared once, from the helper it wraps. That is how
findings 17 and 19 surfaced: the prop type said `(product: Product) => string`
while the row passed a `GroupedInventoryItem`, and the helper's real signature
took a string.

### Missing or misaligned code — what is left

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 1 | 125 screen-level `any` across 62 files, down from 387 across 90 | `node scripts/any-baseline.cjs` | One file per pass, top of the list first. Six of the last eight passes found a field the client read and the server never sent, so read the route before the screen |
| 2 | 38 files still import a money formatter; every remaining use is a string context | `node scripts/ui-conformance.cjs` | Convert as each file is opened; the ratchet blocks a new import |
| 3 | 229 awaited `Model.find({…})` calls carry no `limit()` | scan of `routes/**/*.js` | Pay down per route as it is touched |
| 4 | The invoice forms, both ledger modals and `RouteScreen_compliance` are done; `purchase-orders`, `queries`, the two product form steps and `useProfileWorkspace` (3 each) now lead the tail | `node scripts/any-baseline.cjs` | Next in the queue; each is the same `Pick` or payload-type job |

### UI: modern and minimal — what this pass changed, and what is left

The stock table now looks like the design system intends, for the first time
since the purge: card chrome, row padding, the low-stock pill, the warehouse
badges and the expanded vendor breakdown all resolve. That is not a redesign —
it is the stylesheet the row was always written against.

The five structural moves from the previous section are unchanged, because they
are still the cheapest path from "each screen is its own design" to "one design
with five screens":

1. **One table, two densities.** `DetailTable` plus `TableSkeleton`; nine tables
   become one component with column definitions.
2. **Buttons that agree.** Route labelled actions through `WorkspaceButton`.
3. **Type that is declared, not re-decided.** Delete the `fontWeight` literals in
   favour of the role styles.
4. **One dialog shell.** `ModalForm` on `AppModal`.
5. **Names a reviewer can read.** Replace the generated style key names.

One addition, earned by finding 17: **a surface that renders nothing is worse
than a surface that renders plainly.** Four screens have now been found
printing a field the server never sends (ageing `outstanding`, stock `mrp`,
firm `firmGstin`, and the pack label's `_id`). A minimal UI is not the absence of
chrome — it is the absence of anything the data cannot back up. Typing the
payload is the cheapest way to find those, and it is the same pass that removes
the `any`.

## 2026-12-10 (after the invoice and register pass) — re-measured on `work/pending-pass`

Three commits: `cf6be98e` (both invoice forms, both ledger modals), `22714e6a`
(compliance registers), `be1c420f` (dispatch handlers, product detail casts).

| Gate | Result |
|---|---|
| `npx tsc --noEmit` (client) | 0 errors |
| `npx eslint . --prune-suppressions` (client) | 0 errors, 48 warnings |
| `npm test` (client) | 313 pass, 0 fail |
| `node scripts/ui-conformance.cjs` | `money-format-import` 38 in 38 files, every other rule at zero |
| `node scripts/any-baseline.cjs` | 92 across 56 files (was 125 across 62) |
| `npx eslint` (server) | clean |

### Four declarations that were wrong, not missing

The rule this queue keeps re-learning: an `any` is not only a gap, it is a
place where nobody compared the client's idea of a field to the route's. Four
comparisons failed this pass.

| # | Declared | Actually | Where |
|---|---|---|---|
| 21 | `Invoice` has no `type` | `type: { enum: ['sale','purchase'], required: true }` | `models/Invoice.js:99`; the purchase form was already sending it, unchecked |
| 22 | `Challan.mode: 'regular'` | `enum: ['regular','pakka','cash']` | `models/Challan.js:55`; both ledgers filter challans by `mode === activeLedgerMode`, so the type claimed cash challans could not exist while the code needed them to |
| 23 | `ManufacturingEquipment.manufacturingUnitId: string \| null` | populated with `name`, and a `Warehouse` ref | `routes/manufacturing/equipment.js:73`; the row printed `.name`, which only compiled because the row was `any` |
| 24 | `purchaseType: 'raw_materials'` sent | no such field anywhere on the server | Mongoose drops it in strict mode; removed |

Finding 22 is the one with a user-visible consequence: with `mode: 'regular'`
declared, the cash ledger's challan filter was a comparison the compiler would
have rejected as impossible — and the screen it feeds is the cash ledger.

### What made these findable

Typing the payload, then letting tsc name what the payload's type does not have.
Every one of the four surfaced as a single error on the line that already read
or wrote the field; none required reading the route first. That is the cheap
half of the rule in finding 1 — the expensive half is finding a field the
*server* never sends, which needs the route.

### UI: unchanged this pass, and one note

No visual change: these files were typed, not restyled. The note worth keeping
is finding 23's shape — a row that renders `undefined` in a money or unit
column. It looked like a styling bug for three passes and was a payload bug. On
a minimal screen there is nowhere for that to hide: one label, one value, and
either the value exists or the row should not render.

## 2026-12-10 (after the `any` sweep) — re-measured on `work/pending-pass`

Three commits: `5a570f92` (app-route screens), `99e9e67d` (shared components and
inventory widgets), `28161200` (the last thirteen).

| Gate | Result |
|---|---|
| `npx tsc --noEmit` (client) | 0 errors |
| `npx eslint . --prune-suppressions` (client) | 0 errors, 48 warnings (all `react-hooks/exhaustive-deps`) |
| `npm test` (client) | 313 pass, 0 fail |
| `node scripts/ui-conformance.cjs` | `money-format-import` 38 in 38 files, every other rule at zero |
| `node scripts/any-baseline.cjs` | 0 across 0 files (was 33 across 33) |
| `npx eslint` (server) | clean |

### The ratchet is empty

`tests/anyRatchet.test.cjs` reads `tests/any-baseline.json`, and that file is
now `{}`. Any new annotation, cast or generic argument in `app`, `features`,
`screens` or `components` fails the suite — there is no allowance left to grow
into. `npm run lint` and `tests/lintGate.test.cjs` were carrying 49 and 80 as
their warning caps; both now read 48, the measured count.

### Two of the thirty-three were not stale casts

Most of the sweep deleted casts over fields the types already declared:
`Vendor.recordTracking`, `Invoice.type`, `MrVisit`'s payload fields, the
`WorkspaceTabs` icon union that `keyof typeof Ionicons.glyphMap` already
required. Two were the other kind — a type that was wrong about what the wire
carries:

| # | Declared | Actually | Where |
|---|---|---|---|
| 25 | `StockLedger.productId: string` | `string` in the document, but `GET /inventory-entries/recent-movements` populates `productType size colour shape` | `routes/inventory/inventory-entries.js:158`; the feed read `.name` off the populated object, which compiled because the row was `any` |
| 26 | `PackVerificationRecord` had no failure key | the same parse site reads `{ error }` on a non-2xx | `routes/public/packVerification.js` |

25 got a separate type rather than a widened one: `StockMovementFeedItem` is
`Omit<StockLedger, 'productId'> & { productId: string | Pick<Product, …> }`, so
the ledger itself keeps its honest `string` and the feed says what it receives.
`MrVisit.sampleDetails[].productId` already modelled the same union, which is
what made the visits tab's `(s: any)` removable instead of needing a new type.

### Three duplicates that the casts were hiding

- `createPurchaseRequisition` spelled its item shape out inline twice (function
  and interface). `PurchaseRequisitionItem` already existed and matched, so the
  screen's draft lines are that type now.
- `getOverdueText` on the sale screen took `colors: any`; its purchase twin
  already used `typeof LightColors`. Same for the three product wizard steps
  against their four siblings.
- `PaymentModals` had a widened `string[]` beside a union-typed `useState`, so
  the setter needed a cast. One `PaymentMethod` alias now feeds both.

### What the pass cost, and the one step that is easy to forget

Every commit that removes an `any` also leaves a stale entry in
`eslint-suppressions.json`, and ESLint exits 2 on an unused suppression, so
`tests/lintGate.test.cjs` fails with a report that says `0 errors`. The fix is
`npx eslint . --prune-suppressions` in the same commit. It bit twice in this
pass, once per batch, and it is already written down above — the tell is the
`0 errors` line sitting next to a failing test.

### Missing or misaligned code — what is left

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 1 | 48 `react-hooks/exhaustive-deps` warnings, every one a stale-closure decision | `npx eslint . -f json` | Read the call site, one hook per commit, and lower both caps with it. This is now the only lint backlog |
| 2 | 38 files still import a money formatter; every remaining use is a string context | `node scripts/ui-conformance.cjs` | Convert as each file is opened; the ratchet blocks a new import |
| 3 | 171 awaited `Model.find({…})` calls in `routes/**/*.js` carry no `limit()` | `grep "await \w*\.find(" routes \| grep -v .limit(` | Pay down per route as it is touched |
| 4 | The screen-level queue is empty; the remaining work is server-side and structural | above | In order, top first |

### UI: modern and minimal — what this pass changed, and what is left

One visual change, and it came from a type: `StockDisplay` took its whole prop
bag as `any`, so nothing checked that a caller passed a number for `qtyBoxes`.
It now declares `qtyBoxes: number`, `packing?: number` and a
`StyleProp<TextStyle>` for the override. That is the pattern of the whole pass —
the components that every screen renders were the ones with the loosest types,
and `FormField`, `Toast`, `CustomDatePicker`, `AppTextInput`, `ResponsiveSelect`
and `PublicPackVerificationScreen` were all in the same state.

The five structural moves are unchanged and still the shortest path from "each
screen is its own design" to "one design with five screens":

1. **One table, two densities.** `DetailTable` plus `TableSkeleton`; nine tables
   become one component with column definitions.
2. **Buttons that agree.** Route labelled actions through `WorkspaceButton`.
3. **Type that is declared, not re-decided.** Delete the `fontWeight` literals in
   favour of the role styles.
4. **One dialog shell.** `ModalForm` on `AppModal`.
5. **Names a reviewer can read.** Replace the generated style key names.

With the `any` baseline at zero, the first of those is the cheapest it has ever
been: a column definition over a typed row is a compile error when it names a
field the payload does not carry, which is how findings 25 and 26 surfaced.

## 2026-12-10 (after the `exhaustive-deps` pass) — re-measured on `work/pending-pass`

One commit: `560d742e`.

| Gate | Result |
|---|---|
| `npx tsc --noEmit` (client) | 0 errors |
| `npx eslint . --prune-suppressions` (client) | 0 errors, **0 warnings** (was 48) |
| `npm test` (client) | 313 pass, 0 fail |
| `node scripts/ui-conformance.cjs` | `money-format-import` 38 in 38 files, every other rule at zero |
| `node scripts/any-baseline.cjs` | 0 across 0 files |
| `npx eslint` (server) | clean |

`npm run lint` and `tests/lintGate.test.cjs` both moved from `--max-warnings 48`
to `--max-warnings 0`. There is no allowance left for a new hook warning.

### All forty-eight were decisions, and five of them were wrong

Not one warning was silenced. The distribution says why the rule is worth
having:

| Shape | Count | What the fix was |
|---|---|---|
| Deep link: `if (params.search !== search) setSearch(params.search)` | 11 screens | List `search` and `setSearch`; the guard already makes a re-run a no-op |
| Mount-only or open-time effect calling a loader | 12 files, 20 call sites | `utils/useLatestRef.ts` — read the current loader without re-subscribing |
| `usePermission()` read inside an effect | 2 screens | Read `perm` through a ref: the hook returns a fresh object every render, so listing it would refetch on every render |
| Constant rebuilt inside the component | 3 | `TAB_DATA_REQUIREMENTS` and `STANDARD_TERMS` moved to module scope |
| Genuinely unnecessary or duplicated entry | 7 | Deleted |

The second row is the interesting one. `load` in the contacts screen is
`useCallback(…, [search, filterStage, page])`, and the effect that calls it is
keyed on `[search, filterStage]`. Adding `load` to satisfy the linter would
refetch page 1 every time the user pages — the warning was pointing at a real
trap, and the honest fix was to read the latest loader without listing it. The
same shape appears in `useProductForm` (a refreshed product list would wipe an
open form), `PaymentModals` (a caller re-render would reset the payment form),
`AddStockModal` and both invoice forms.

Two of the five wrong decisions were behaviour bugs waiting to happen:

- `Toast` called a `handleDismiss` declared below the effect and recreated every
  render. Listing it would restart the four-second timer on every parent render,
  so the toast could stay up indefinitely. It is now a `useCallback` over an
  `onDismiss` ref, stable for the life of the component.
- `PharmacopoeiaModal` read `monographs.length` to choose between the full
  spinner and the inline one. As a dependency that refetches every time a page
  of results arrives, which is an infinite scroll that never stops.

### What the pass cost

`--prune-suppressions` removed three entries whose code no longer exists. The
file still holds 71 suppressions covering 443 messages, and they are the next
ratchet: 373 `no-unused-vars`, 56 `no-explicit-any`, 5
`no-unused-expressions`, 4 `ban-ts-comment`, 3 `no-console`, 1
`no-useless-catch`, 1 `no-unsafe-function-type`. None of them are hook
warnings, so the zero above is real and not a suppression artefact.

### Missing or misaligned code — what is left

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 1 | 373 suppressed `no-unused-vars` and 56 suppressed `no-explicit-any` | `eslint-suppressions.json` | Drain per file as it is opened; the count is the ratchet |
| 2 | 42 raw `<select>` elements in 16 files — web-only, they render nothing on native | `grep -rn "^\s*<select" app features screens components` | `ResponsiveSelect`, which already falls back to a picker |
| 3 | 171 awaited `Model.find({…})` calls in `routes/**/*.js` carry no `limit()` | `grep "await \w*\.find(" routes \| grep -v .limit(` | Pay down per route as it is touched |
| 4 | `outline: none` in 10 places across 6 files | `grep -rn "outline: none"` | A shared focus ring, so keyboard focus stays visible |
| 5 | 32 files draw their own `ActivityIndicator`; 3 `Animated.Value` refs and 5 `Animated.timing` calls | `grep -rln ActivityIndicator` | One loading primitive, one motion helper |
| 6 | 1,263 style keys are concatenated tokens (`cardTopRightRowGapSm`) across 32 `*Styles.ts` modules | script over `*Styles.ts` | Rename to intent as each file is opened |

The `money-format-import` rule was retired in `b15657a1`. It counted a file for
importing a formatter, and all 38 remaining imports feed string sinks — print
templates, toast copy, chart axes, props typed `string` — where `<Money>` cannot
go. `hand-money-node` now also counts a template literal that holds nothing but
the call, which is the shape a bare-child check misses, and the conformance
baseline is empty: thirty rules, every one at zero.

### UI: modern and minimal — what this pass changed, and what is left

No pixels moved, but the third structural move — *type that is declared, not
re-decided* — got its first real enforcement: `utils/themeContext.tsx` memoised
styles on `[colors]` alone while calling `creator(colors)`, so a creator that
changed was silently ignored. It is now `[colors, creator]`. Every caller passes
a module-level `createStyles`, so nothing recomputes that did not before.

The five moves are unchanged:

1. **One table, two densities.** `DetailTable` plus `TableSkeleton`.
2. **Buttons that agree.** Route labelled actions through `WorkspaceButton`.
3. **Type that is declared, not re-decided.** Delete the `fontWeight` literals.
4. **One dialog shell.** `ModalForm` on `AppModal`.
5. **Names a reviewer can read.** Replace the generated style key names.

The fifth is now the visible one. `styles.s1234`-style keys are why the style
layer reads as thirty separate designs; renaming them per screen is mechanical,
and it is the change a reviewer notices first.

## 2026-12-10 (after the select pass) — re-measured on `work/pending-pass`

Three commits: `2b62e258`, `47b4073c`, `c2dadf2b`.

| Gate | Result |
|---|---|
| `npx tsc --noEmit` (client) | 0 errors |
| `npx eslint . --prune-suppressions` (client) | 0 errors, 0 warnings |
| `npm test` (client) | 313 pass, 0 fail |
| `node scripts/ui-conformance.cjs` | 32 rules, every one at zero, baseline `{}` |
| `npm test` (server) | 324 suites, 1690 pass, 0 fail |
| `npx eslint .` (server) | clean |

### The last forty-two raw `<select>` elements are gone

The number was 42 across 16 files, not the 12 the backlog listed. Every one was
the same bug: the web branch listed the records, the native branch asked for an
id. A phone user was told to type `raw_materials_supplied`, `Product ID`, or a
Mongo `_id`.

Sixteen files now render through `ResponsiveSelect`. The two that had no native
branch at all were the interesting ones — `RawMaterialsTab`'s unit and stock
filters cycled options on tap instead of opening a list, so choosing the third
unit meant tapping through the first two, on both platforms.

The pattern is now enforced rather than remembered. A new `inline-web-select`
rule counts raw `<select>` in `app/`, `features/` and `screens/`, which excludes
the two sanctioned wrappers in `components/`. It reads zero and the baseline is
empty, so the next one fails the suite.

`ResponsiveSelect` gained `accessibilityLabel`, applied to the web `<select>` as
`aria-label` and to the native trigger as `accessibilityLabel` with
`accessibilityState={{ expanded }}`. The trigger had no role, no name and no
state before, so a screen reader announced a bare tappable box.

### Missing or misaligned code — the list to work from

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 1 | 372 suppressed `no-unused-vars`, 56 suppressed `no-explicit-any` | `eslint-suppressions.json`: 442 messages in 64 files | Drain per file as it is opened |
| 2 | 171 awaited `Model.find({…})` calls in `routes/**/*.js` carry no `limit()`; 385 `.find(` in total ignore pagination | `grep "await \w*\.find(" routes \| grep -v .limit(` | Pay down per route as it is touched |
| 3 | 25 KPI-card style definitions, one per screen (`statCard`, `kpiCard`, `metricCard`) | `grep -rn "statCard\|kpiCard\|metricCard"` | One `StatCard` primitive with a `tone` prop |
| 4 | Four components do the same job: `ResponsiveSelect` (22 files), `FilterDropdown` (9), `InlineSelect` (6), `SearchableSelect` (5) | `grep -rl <name> app features screens` | Collapse `SearchableSelect` into `ResponsiveSelect`; it already takes `searchable` |
| 5 | Three loading vocabularies: `WorkspaceLoading` 36 files, `ActivityIndicator` 26, `Skeleton` 25 | `grep -rln` per name | One rule: skeleton for first paint, inline spinner for a row |
| 6 | 19 of 43 route files are 12-line `lazy()` wrappers whose screen lives in `screens/integrated/`; the other 24 implement the screen in place | `app/*/index.tsx` | One home for screens, or the wrappers earn their keep |
| 7 | `components/Surface.tsx` is imported by nothing | `grep -rl "components/Surface'" app features screens` → 0 | Delete, or make it the card primitive |
| 8 | 249 `borderWidth: 1` declarations across the style layer | `grep -rn 'borderWidth: 1' features app components screens` | See the density note below |

### UI: modern and minimal — four moves that are actually measurable

The design system is not the problem. Tokens exist for spacing, radius,
typography, motion and elevation, and conformance holds them. What reads as
dated is the *density of chrome*: the app draws a 1px box around almost
everything, so the eye sees 249 rectangles and no hierarchy.

**1. Remove borders before adding space.** 249 declarations of `borderWidth: 1`
against a palette whose `Shadows.card` is deliberately `none`. Pick one
treatment per surface class and hold it:

- Cards and panels: no border, `colors.bg.card` on `colors.bg.primary`. The two
  neutral tones are 2–3% apart in light mode, which is enough separation on its
  own.
- Inputs and selects: border, because an input needs an edge to read as
  editable.
- Tables: horizontal rules only, no verticals, no outer frame.

That alone removes roughly two thirds of the rectangles on a list screen and is
the single change that moves the UI from "boxed" to "calm".

**2. Let numbers carry the page.** `Typography.display` tops out at 24px. A
dashboard whose KPI values are the same size as its labels has no focal point.
Add one `metric` step (32/38, weight 700, `letterSpacing: -0.6`) and use it only
for the number inside a `StatCard` — the figure gets the size, the label stays
at `eyebrow`. This is also the fix for finding #3: one primitive, one scale.

**3. One accent, used sparingly.** The palette is warm and restrained, but
`primaryLight`, `successLight`, `warningLight`, `dangerLight`, `infoLight` and
`purpleLight` all appear as card backgrounds. A tinted card is a status
statement; six of them on one screen is noise. Reserve tinted backgrounds for
genuinely exceptional states (overdue, rejected, low stock) and keep every other
card neutral.

**4. Fill the empty states with the action.** 54 files render an `EmptyState`.
The modern pattern is not an illustration and a sentence, it is the sentence
plus the primary button that resolves it — "No quotations yet" with *New
Quotation*, not "No quotations yet" alone. If `EmptyState` does not take an
action, add one; it is a prop, not a redesign.

Ordered by payoff per hour: 1, then 4, then 2, then 3.

## 2026-12-10 (after the suppressions drain) — `eslint-suppressions.json` is deleted

Two commits on `work/pending-pass`: `97f87e37` (372 `no-unused-vars`) and
`9588d6b1` (the remaining 71 entries). The file that parked 443 messages is
gone; there is no allowance left in any rule.

| Gate | Result |
|---|---|
| `npx tsc --noEmit` (client) | 0 errors |
| `npx eslint .` (client) | 0 errors, **0 warnings** — no suppressions file |
| `npm test` (client) | 313 pass, 0 fail |
| `node scripts/ui-conformance.cjs` | 0 violations |
| `node scripts/any-baseline.cjs` | 0 across 0 files |

`npm run lint` (`eslint . --max-warnings 0`) now passes with nothing to hide
behind, which is what makes `tests/lintGate.test.cjs` a real gate rather than a
ratchet.

### The `any` drain found one contract that was wrong, not just untyped

`normalizePaginatedArray(value: any): any` had 20 call sites and returned
`{ items, total, page, limit, totalPages }`, while the type it was implicitly
standing in for, `Paginated<T>`, is `{ data, total, … }`. Every caller happened
to read `.items` and every caller was typed by hand, so nothing failed; the two
shapes simply disagreed. It is now `NormalizedPage<T>`, named for the shape it
actually returns, and each call site states its row type. The same pass turned
up a second one: `EquipmentDraft.category` was `string` while
`POST /manufacturing/equipment` validates a `z.enum` of eight categories, so the
picker could offer a value the server rejects. The draft now carries the union.

### What is left

Re-measured on 2026-12-15: 187 of 228 awaited `Model.find` calls carry no
`limit()` (`node scripts/performance-query-inventory.js`, which also scans
`services/`), 0 raw `<select>` outside `components/ResponsiveSelect.tsx`, and
`outline: 'none'` in 10 places across 7 files. The selects are done; the other
two are not type or lint problems, so no lint pass touches them.

## 2026-12-15 — one figure role, empty states that act, and a query ratchet

### A `metric` role instead of a local override

`MetricTile` rendered its number as `{ ...Typography.display, fontSize: 28,
lineHeight: 34, letterSpacing: -0.8 }` — a private override of the display role,
which is 24px. So the KPI figure was only four points larger than a page title,
and the next dashboard wanting a big number had to write its own size, which is
how a type scale stops being one. `Typography.metric` (32/38, weight 700,
`letterSpacing: -0.6`) is now the only place that size exists, and
`ad-hoc-metric-size` fails the suite on any `fontSize` of 24 or more outside
`constants/theme.ts`. It reads 0, so it is a guard rather than a backlog.

### Empty states that carry their resolving action

`EmptyState` has taken `actionLabel`/`onAction` for a while; 17 of 90 call sites
passed one. The four that were clearly missing it now do:

- `app/purchase-requisitions` — "No requisitions found" offers *Create
  requisition* when the user holds `vendor:create`.
- `app/purchase-orders` — a search that matches nothing offers *Clear search*.
- `app/pricing` — same, on the product search.
- `app/audit` — same, clearing both the typed and the applied query.

The rest are either read-only panels where the state is a success ("Nothing
overdue", "No variances") or a sub-feed whose action lives on the parent row, so
they keep no button. `docs/UI_STANDARDS.md` now says which of the two a new
empty state is.

### The OAuth popup gets one shell

`GET /social/callback` answers the popup window the CRM opened, so it cannot use
`sendInternalError`: JSON would leave the user looking at a raw object with no
way to close the window. The failure branch sent a bare sentence with a 500 while
the success branch rendered a styled page with a *Close Window* button. Both now
render the same shell, with the accent and glyph carrying the outcome.

### A ratchet on unbounded reads

`__tests__/queryBoundsRatchet.test.js` pins the unbounded `Model.find` count at
187 and fails in both directions: a new unbounded read fails, and paying one down
without lowering the pin fails too, so the gain is kept. The scanner gained a
`scanTree()` export so the test measures the same tree the report does.

## 2026-12-15 (later) — measured at `60efdcfc`

Every number below came from a command run in this checkout, not from an earlier
section of this file. Where an older section disagrees, this one is current.

### The gates are green, and that is the right starting point

| Gate | Result |
|---|---|
| Client typecheck / lint | 0 errors, 0 warnings, no suppressions file |
| Client UI conformance | 38 rules; two non-zero (`tinted-surface` 158, `second-accent` 1) |
| Client tests | 322 pass |
| Client `any` | 0 occurrences, baseline `{}` |
| Server lint | clean |
| Server tests | 336 suites / 1766 tests, all pass |
| Server unbounded reads | 87 sites across 24 files (was 88/25) |

Scale, for context: 382 client source files and ~74k lines, 61 app routes behind 20
route screens; 102 route files and 604 route declarations on the server.

### Missing or misaligned, worst first

1. **The report builder read the whole catalogue.** `POST
   /api/analytics/custom-reports/query` returned one row per product with no bound.
   Fixed in this commit with a characterisation test written first. The invoice
   branch of the same endpoint stays unbounded on purpose and now carries an
   `unbounded-ok:` marker.
2. **Eight batch tests assert on a file's contents.** `batchCancellationReadParallelism`,
   `batchRecallReleaseRace`, `batchReleaseReadParallelism`,
   `bmrDualSignatureConcurrency`, `bmrTraceabilityReadParallelism` and three more
   read `routes/manufacturing/batchProductions.js` as text. That file is 3744 lines
   with 32 routes, and those tests are why it cannot be split cheaply. See
   `docs/BATCH_PRODUCTIONS_MODULE_BOUNDARY.md`.
3. **76 exports nothing calls**, 59 of them API client pass-throughs. Inventoried in
   `docs/CLIENT_DEAD_CODE.md` rather than deleted in bulk, because the same scan
   also reports eight live things as dead.
4. **`utils/webStyles.ts` set `outline: 'none'`.** Deleted. It was outside the
   `no-outline-none` scan roots, which is the general lesson: a rule only protects
   the files it reads.
5. **Two flaky suites make real regressions look like noise.** The daily digest
   scheduler suite and the manufacturing batch-search tenant isolation suite fail
   intermittently in CI and pass locally. They are why `actions/setup-python` PR 167
   is red.
6. **The dependency tree is one Expo SDK behind in three places.** `docs/DEPENDENCY_TRIAGE.md`
   has the twelve open PRs; the short version is that two merge today, one is green
   but wrong, and two are the same SDK upgrade wearing two hats.

### UI: what is actually left, in order of visual return

The foundation is already modern and it is worth saying so plainly, because it
changes what "make it more minimal" should mean. Warm neutral canvas (`#FAF9F7`)
with white surfaces and a single terracotta accent (`#A33D2E`), Manrope for
display and Inter for body, three radii (`6 / 12 / 999`), an eight-step spacing
ladder, two motion durations, and shadows only on overlays. Thirty-six of the thirty-eight
conformance rules are at zero and would catch a regression.

What still reads as dated is almost entirely one thing:

1. **158 alpha washes behind text and controls** (`withAlpha(...)` backgrounds), in
   57 files. 34 of them are in `features/manufacturing/manufacturingStyles.ts`, so a
   single file is a fifth of the problem. The replacement pattern already exists in
   this branch: a neutral surface plus a one-pixel border in the same colour, or a
   bordered pill whose text carries the tone. Work the largest file first and the
   count falls fastest.
2. **Three type weights where two would do.** `caption` and `eyebrow` use 600 while
   body uses 500. Fold them to 500 and let size plus colour carry the hierarchy;
   the app then has one display weight and one text weight.
3. **One second accent left.** `second-accent` is 1, allow-listed. Removing it is a
   five-minute change and closes the last decorative colour in the product.
4. **Density on desktop.** `ControlHeight.input` is 44 everywhere, which is correct
   for touch and loose for a mouse. A 36–40px row height above the `md` breakpoint,
   keeping 44 for touch, is the single change that makes the tables read as a data
   product rather than a form product.
5. **One table grammar.** Rows separated by a hairline, no zebra striping, no
   card-per-row, actions on the row rather than in a trailing menu that hides them.

What not to do: do not remove metrics, columns or actions to make a page look
sparse. The standards file says this and it is the failure mode minimalism
usually produces in an operations product.

## 2026-12-10 (later still) — the five structural items, measured

The five items that the previous sections left open were re-measured before being
worked, and three of them were already closed. That is worth recording, because a
stale count in this file costs a session: the numbers below are what the tools
report now, not what the last pass wrote down.

| Item | Written down as | Measured now | Where it is enforced |
|---|---|---|---|
| Files over 600 lines | 12, largest 841 | **0**, largest 599 | `screen-too-long` in `scripts/ui-conformance.cjs` |
| Two dropdown implementations | `filterDropdown*` / `customSelect*`, ~10 screens | **0 keys** — `components/FilterDropdown.tsx` and `components/InlineSelect.tsx` | the keys no longer exist |
| Screen-level `any` | 921 across 119 files | **0 across 0 files** | `tests/any-baseline.json` is `{}` |
| Concatenated style names | 231 | **43 → 0** in this pass | `concatenated-style-name`, baseline `{}` |
| Unbounded reads on growing collections | 229 | **84 across 30 files** | `__tests__/unboundedReadRatchet.test.js`, `utils/queryBounds.js` |

### What the style-name pass did

43 keys remained, all with at most four call sites, so they could be renamed
without guessing: read the one place each was used, name it for that place, and
let the compiler prove the rename was complete.

- `app/login.tsx`: `cardWidth140Height140BorderRadius70BackgroundColorCardCenterCenterMarginBottomLgBorderWidth3BorderColorRgba255` → `logoBadge`. Six more in the same file — `mfaPanel`, `mfaTitle`, `logoRow`, `recoveryNoticeText`, `recoveryBackButton`, `loginFootnote`.
- `app/ai-analytics/index.tsx`: seven → `definitionsSection`, `backtestMetricsRow`, `backtestErrorText`, `backtestEmptyText`, `evaluationMonthsText`, `quickPromptsSection`, `quickPromptRow`.
- `RouteScreen_audit.tsx`: the two sort-header widths became `timestampSortHeader` and `columnSortHeader`, and the IP cell became `ipCell` with a `detailLink`.
- Across the shared modules: `tileGrid`, `transferRow`, `ledgerScroll`, `detailActions`, `narrowHeader`/`narrowCell`, `standardsRow`, `unitsHeaderRow`, `schedulerColumn`, `checkRow`, `emptyNote`, `panelBody`, `roleActions`, `cashAccessCopy`, `breadcrumbTrail`, `loadingPanel`, `chipRow`, `inlineSpinner`, `contactsErrorRow`, `planPriceRow`, `loadingMoreText`, `triggerIcon`, `vendorSummary`, `vendorContacts`, and three copies of `eyebrowMutedBottomXs` → `fieldLabel`.
- Seven were declared and never used (`bodySmColorMutedMarginTopSm` and six more in `constants/commonStyles.ts`); they were deleted. `fillMarginTopMd` and `fillMarginTopMd2` were byte-identical, so the second became an alias of `tabBody` and then a deletion.

`concatenated-style-name` counts a key with three or more capitalised tokens, two
of them layout words. One qualifier is still a name — `sectionTitleSpaced` is
allowed — which is the line between "a name with an adjective" and "a property
dump".

### Why the unbounded-read item is not 229 edits

The 229 figure counted every `.find(` with no `.limit()` nearby, which mixes three
different things:

- **50 are `{ $in: ids }` lookups** on an id list the request already carries. A
  limit there truncates a join and produces a wrong number rather than a slow page.
- **The rest on reference data** — products, states, permissions — are bounded by
  the catalogue, not by transactions.
- **84 reads are on collections that grow with every transaction**, and those are
  the ones that make a page slower each month. They are ratcheted across 30 files,
  and `utils/queryBounds.js` caps any `find()` at 25,000 rows in the meantime,
  logging the model name once per process so the call site can be found.

So the remaining work is per route: find the endpoint whose response the user
waits on, and page it. That is not a sweep, and the cap means it is not urgent for
a firm of any size this product has today.

## 2026-12-10 (latest) — re-measured after the picker and filter passes

Measured on `ws/w38-toolbar-filters` at `48beeca4`, with W37 (`ws/w37-shared-picker`) stacked underneath. Every number below is from this tree; rows that closed since the previous section are marked so rather than dropped.

### Gates, measured

| Gate | Result |
|---|---|
| `npx tsc --noEmit` (client) | clean |
| `npx eslint .` (client) | 0 errors, 0 warnings |
| `node scripts/test-frontend.cjs` (client) | 367 pass, 0 fail |
| `node scripts/ui-conformance.cjs` | 54 rules; every rule at zero except `hand-search-panel` 2 in 2 files, on its baseline |
| `node scripts/dead-exports.cjs` | none |
| `npx jest --runInBand` (server) | 374 suites, 2,226 tests, 0 fail |

### Shape, measured

92 screen files, of which 21 are `RouteScreen_*`; 24 feature directories; 49 shared components. Server: 132 route files across 15 domains, 118 models, 67 services, 378 test files.

### Closed since the previous section

| Was | Now |
|---|---|
| `Money` used 0 times, so amount cells printed `formatMoney` into plain `Text` | 135 uses; `fontWeight` literals 1,028 → **0** and `styles.formLabel` 112 → **0** went with the same passes |
| `: any` 770 / `as any` 236 in the client | **0 / 0** |
| `screen-too-long` 14 in 14 files | **0** |
| Eight hand-built type-ahead panels across the app | 11 files on `SearchableSelect`; two per-row table pickers remain, baselined in `hand-search-panel` |
| Five hand-built toolbar filter menus on four screens | 11 files on `FilterDropdown`; `hand-filter-menu` reads 0 |
| `dead-style-key` could not be trusted: any file that said `styles.` without importing a sheet was counted as a consumer of every sheet | 29 dead keys deleted across seven sheets once the last reader left; rule reads 0 |

The last row is the one worth remembering. The rule was not wrong about the keys it reported; it was blind to the ones a single unrelated screen hid. Two of those screens were the picker and filter copies — the duplication was literally masking the dead code.

### Missing or misaligned code — ranked by cost of leaving it

| # | Finding | Evidence | Fix |
|---|---|---|---|
| 1 | 83 dialogs pass a hand-built `footer` to `AppModal` across 61 files. Cancel/confirm order, destructive styling and busy state are per-dialog decisions, so two dialogs in one flow can disagree. | `grep -rho "footer="` = 83; `AppModal` in 61 files | `ModalForm` on `AppModal` with `title`, `footer` (confirm/cancel), `busy`, `destructive` |
| 2 | 334 `<TouchableOpacity>` against 229 `<WorkspaceButton>`. Rows and icon buttons are legitimately pressables; labelled actions are not, and their padding and disabled treatment still vary by screen. | element counts across `app/`, `features/`, `screens/`, `components/` | Route every labelled action through `WorkspaceButton`; it already covers primary/secondary/ghost/danger/busy |
| 3 | 124 style keys are declared in three or more sheets: `container` 13×, `title` 12×, `sectionTitle` 11×, `formGroup` 10×, `card` 9×, `label` 9×. Another 100 keys are token concatenations (`rowFlexWrapWrapGapMd`). | script over every `key: {` line in the style modules | A `commonStyles(colors)` module for the shared surface vocabulary; rename concatenations to intent as each file is opened |
| 4 | `TableSkeleton` covers 9 files while 21 render a `DataTable`; the rest swap a card skeleton for a table on load. | `grep -rl TableSkeleton` = 9 vs `<DataTable` = 21 | Adopt `TableSkeleton` wherever `DataTable` is used |
| 5 | Server: 369 mutating route registrations against 278 `validate(` calls. Not all of the difference is gap — some routes validate in shared middleware — but it bounds the work, and the rest is where a bad payload reaches a model. | `grep -rn "router\.\(post\|put\|patch\|delete\)(" routes` = 369; `validate(` = 278 | Add the missing schemas route by route as each is touched; a ratchet on the ratio keeps it moving one way |
| 6 | 555 awaited `find(` calls against 206 `limit(`. Unbounded reads are fine for reference tables and wrong for anything that grows with invoices. | `find(` vs `limit(` in `routes/` + `services/` | Pay down per route, starting with ledger and stock-trace queries |
| 7 | 1 raw `res.status(500)` remains. | `grep -rn "res.status(500)" routes` = 1 | Replace with `sendInternalError` |
| 8 | Two per-row pickers still pair a `TextInput` with a local panel (purchase invoice line item, sample product field). Both search the server rather than an in-memory list, and both sit inside a table cell whose width the panel must respect. | `hand-search-panel` = 2, baselined | Decide whether a table cell gets the shared picker or keeps a lighter one; either way, one implementation, not two |

### What is *not* a gap (verified, do not redo)

- Route auth: `__tests__/routeAuthCoverage.test.js` scans every registration and fails on any route that is neither guarded nor in `routeAuthAllowlist.json` with a written reason. 713 `authorize` references across 642 registrations.
- Client typing: no `: any` and no `as any` outside tests.
- Long screens: none over the ceiling.
- Colour, spacing, radius, weight, currency, date and alpha tokens: every conformance rule that guards them reads 0.
- Print escaping, `console` statements, direct `fetch` in the client, raw `Modal`/`Alert`, hand-built tabs and status badges: 0.

### UI: modern and minimal — what is left, in order

The visual language is already restrained: one accent, warm neutrals, no card shadows, an 8-step type scale, tabular figures in money, dark mode that follows the OS. What still reads as dated is *not* colour or type — it is that the same control is assembled differently in two places.

1. **`ModalForm` (#1).** Dialogs are where the product feels least finished, and there are 83 of them. One footer component fixes confirm order, destructive tone and busy state in a single move.
2. **Labelled actions through `WorkspaceButton` (#2).** Second-largest population, and the fix is mechanical: the variants already exist.
3. **One table, one skeleton (#4).** Loading a list should not change shape when data arrives.
4. **Delete the shared style vocabulary (#3).** 124 duplicated keys and 100 generated names are 224 places where two screens can drift.
5. **Server payload validation (#5) and bounded reads (#6).** Not visual, but the two findings most likely to produce a wrong number on screen.

What to delete rather than restyle: the per-dialog footers, the duplicated style vocabulary, and the last two local picker panels. Each is a place where two screens can disagree, which is the whole of what "dated" has meant in this codebase.

## W41 measurement — chips, after the pass

| Rule | Before W39 | After W39 | After W41 |
| --- | --- | --- | --- |
| `hand-chip` (local chip families) | 27 declarations / 11 files | 21 / 8 | **0 / 0** |
| `dead-style-key` | 0 | 0 (12 keys deleted as they went dead) | 0 (30 more deleted) |
| `hand-filter-menu` | 0 | 0 |
| Client tests | 367 | 368 | 369 |

W41 finished the family. The blocker was real but small: `FilterChip` could not colour a selected value
green or red, so the QC pass/fail pair, the inspection outcome pair and the split-yield Yes/No each kept a
local style. `tone` now accepts `success` and `danger` — the same tint treatment in a semantic colour — and
`FilterChipOption` can override the group's tone, so one radio group holds a green Pass and a red Fail.

What moved: the doctor tier filter and MR assignment, the customer business subtype, the inventory rate
basis, six raw-material groups (material type, packaging, plant part, category, standard, unit), the QC
specification choice, the inspection outcome pair, the split-yield switch, the MR performance window,
expense status counts and the three portfolio pill rows. Twenty-one declarations became zero, and the
style sheets lost the keys as they went dead.

One thing the rule had wrong: a selectable card is not a chip. `app/sales-returns/index.tsx` draws a
bordered box with a title line and a detail line, and calling its styles `choice`/`choiceSelected` made
`hand-chip` count a card. They are `optionCard`/`optionCardSelected` now, which is what they are.

## W42 — the roadmap was pointing at finished work

Four of the eight findings in the previous section were already closed when this one measured them. That is
worth saying plainly: a list that keeps pointing at finished work sends the next pass to redo it, and the
next pass is usually a person with limited patience for that.

| # | Finding | Measured now | State |
|---|---|---|---|
| 1 | Hand-built `AppModal` footers | 86 `AppModal`, 83 array `footer`, 0 node footers | **closed** |
| 2 | Labelled actions outside `WorkspaceButton` | 297 `<TouchableOpacity>` vs 233 `<WorkspaceButton>`; **0** pressables have a word as their whole content | **closed in W42** |
| 3 | Style keys declared in three or more sheets | 124 unchanged | **open** — the largest client item left |
| 4 | `TableSkeleton` coverage | 21 files render `DataTable`, which renders `TableSkeleton` itself when `isLoading` | **closed** — the earlier 9 counted direct imports, not tables that skip the skeleton |
| 5 | Server payload validation | 369 mutating registrations, 278 `validate(` calls | **open** |
| 6 | Unbounded reads | 555 awaited `find(`, 206 `limit(` | **open** |
| 7 | Raw `res.status(500)` | 1 | **open**, one line |
| 8 | Two per-row pickers | `hand-search-panel` 2 | **open**, baselined with a reason |

### Finding 2 closed by measurement, not by conversion

The finding said 334 pressables against 229 buttons, and implied a large mechanical pass. Measured by
shape rather than by element, only four pressables in `app/`, `features/` and `screens/` had a word as
their entire content: two "Save" buttons beside a custom-type input in the product physical step, and two
"Auto-fill" buttons beside a GST field in the customer and vendor dialogs. They are `WorkspaceButton`s
now — `size="sm"`, `variant="secondary"` for the save, `variant="tint"` for the auto-fill, which is the
treatment the rest of the app already uses for a field-level action.

The 297 that remain are rows, cards and icon buttons. Turning a row into a button would be wrong: a row is
a target, not an action, and `WorkspaceButton` would give it a fixed height and a centred label it should
not have. So the rule that guards this counts the *shape* — a pressable whose only child is a static
string — and not the element:

```js
'TouchableOpacity ... > <Text ...>Save</Text> </TouchableOpacity>'  // counts
'TouchableOpacity ... > <Text>{row.name}</Text> </TouchableOpacity>' // a data row, not a label
```

`labelled-action-button` reads 0, with four unit cases covering the multi-line form, the data row and the
icon-plus-word row. Four style keys went dead with the conversion (`captionPrimary` in two sheets,
`addTypeSaveBtn` and `stepFieldNote` in a third) and were deleted.

### What to work on next, in order

1. **The shared style vocabulary (#3).** 124 keys declared in three or more sheets, plus 100 generated
   names. This is now the only large client item, and it is the one that keeps two screens disagreeing
   about a card.
2. **Server payload validation (#5).** The finding most likely to put a wrong number on screen.
3. **Bounded reads (#6),** starting with the ledger and stock-trace queries.
4. The single raw `res.status(500)` (#7) and the two per-row pickers (#8).

Verification for this section: `tsc` clean, `eslint` clean, `dead-exports` none, `hand-chip` 0,
`labelled-action-button` 0, `dead-style-key` 0, Jest 370 pass.

## W43 — one name per style body

The review's #3 was "124 style keys declared in three or more sheets". Measured properly, the duplication
was not spread across screens: it had collected in `constants/commonStyles.ts`, which had grown a name per
screen — `primaryText`, `bodyStrongText`, `bodySmStrong`, `previewValue`, `strongBodySm` and `dealName` were
all `{ ...Typography.bodySm, ...Semibold, color: colors.text.primary }`. Because `useStyles` merges the
common sheet under each screen sheet, every one of those names resolved to the same pixels, so nothing
looked wrong and nothing failed.

| Measure | Before | After |
| --- | --- | --- |
| Keys in `commonStyles` | 184 | 136 |
| Names sharing a body | 51 aliases | 0 |
| Style declarations in feature sheets | 241 | 206 |
| Local copies of a common style | 155 | 0 |
| Shadowed canonical names | 2 | 0 |
| Client tests | 370 | 372 |

Two things were deleted, not restyled:

1. **Aliases inside `commonStyles`.** 51 names folded into 25 roles. The role is the canonical name, so
   `styles.doctorName` reads `styles.bodyStrong`, and `styles.dealName` reads `styles.bodySmStrong`.
2. **Local copies of a common style.** 155 declarations in 26 sheets were byte-identical to a key that
   `useStyles` already merges underneath. Deleting them cannot change a pixel — the merge order is
   `{ ...common, ...local }`, so a local copy that equals the common one was always dead weight.

The two shadowed names were the interesting part: `primaryText` was redefined with a different body in five
sheets and `cardTitle` in four, so the *name* meant two different things depending on the screen. Rather than
rename call sites blind, the common definitions were deleted and `tsc` was asked which files depended on
them — eight files, all renamed to the role name. `amountValue` in `medicalRepStyles` was a genuine
`h3`-sized expense total hiding behind a body-text name; it is `expenseAmountValue` now.

Two tests hold the line: one fails if two names in `commonStyles` share a body, the other if a sheet
re-declares a common style verbatim.

Verification: `tsc` clean, `eslint` clean, `dead-exports` none, every conformance rule 0 except the
documented `hand-search-panel` pair, Jest 372 pass.

## W44 — the two server findings, measured

Findings #5 and #6 were the ones most likely to put a wrong number on screen, so they were worth measuring
before writing any code. Neither was what the table said.

### #5 Payload validation: 91 registrations, 0 real gaps

The table read "369 mutating registrations against 278 `validate(` calls", which implies 91 endpoints accept
an unparsed payload. Classifying all 91 by what the handler actually reads:

| Kind | Count | Why it needs no `validate()` |
| --- | --- | --- |
| Retired stubs | 18 | answer 410 without reading a payload (`stockMovements`, `debitNotes`, …) |
| Param-only | 71 | `DELETE /:id`, `PATCH /:id/cancel` and friends: no body is read at all |
| Inline `safeParse` | 2 | parsed, but outside the middleware |

The two inline cases were worth converting rather than counting. `PUT /assignments/:assignmentId` spread
`mrAssignmentUpdateSchema.parse()` over the document, so a partial update wrote the schema's *defaults* for
every field the caller omitted — the exact bug `validate()` guards against by filtering to supplied keys.
Both routes now use the middleware: 280 registrations parse through it, 0 read a payload without a schema.

`scripts/route-payload-scan.js` and `__tests__/routePayloadValidation.test.js` hold it. The test also asserts
a floor on the number of registrations it inspected, because a scanner that silently matches nothing would
pass for the wrong reason.

### #6 Unbounded reads: a ratchet already exists, the paydown does not

The table read "555 awaited `find(` against 206 `limit(`". `__tests__/unboundedReadRatchet.test.js` already
ratchets this at **84 unbounded reads across 30 files**, with an `unbounded-ok: <reason>` escape hatch, and
the baseline is pruned when a read is windowed. What is missing is the paydown, and that is a per-route
decision: adding `.limit()` changes what an endpoint returns. The honest statement is that the count is 84,
it can only fall, and the next pass should pick a route whose list is already paginated in the UI and give
it a bound.

### #7 The last raw 500 is correct

`routes/marketing/social.js` answers `res.status(500).send(popupPage(...))` in the Meta OAuth callback. The
provider redirected a *browser* there, so the body has to be the popup page; `sendInternalError` would show
the user raw JSON in a popup window. The comment now says so, which is the fix this finding actually needed.

### What is left, in order

1. **Unbounded reads (#6)** — 84 reads, ratcheted. Start with the ledger and stock-trace queries.
2. **`hand-search-panel` (#8)** — two per-row pickers, deliberately baselined.
3. Nothing else on the server side: payload validation is closed, route auth is ratcheted, and the 500 count
   is one deliberate HTML page.

## W45 — one number was two problems

The unbounded-read ratchet counted 84 sites. Applied as written, it rewarded the harmful fix: a `.limit()` on a
query whose rows are then summed returns a smaller, correct-looking, wrong number, and the count would fall to
zero while the money reports started lying.

So the count is now split, and the split is the point:

| Bucket | Count | What a cap does |
| --- | --- | --- |
| Returns a list | 25 | shortens the response — the right fix |
| Computes a total | 59 | changes the answer, with no error |

The classifier is handler-level: a handler that reduces, loops or sums is filed under totals even if it also
returns a list. That over-counts, which is the safe direction. A guard test fails if the classifier ever files
everything as list reads, because an empty totals baseline is how this measurement would quietly stop working.

## W46 — the statement, frozen before it was changed

`__tests__/partyLedgerCharacterisation.test.js` captures the money rules of `buildPartyLedger` as it behaves
today: opening balance from pre-`from` events, cash exclusion including the note-on-a-cash-invoice rule,
reversed payments, cancelled invoices, the vendor side, tie-break ordering, and page 2 of a paginated walk.

Writing it found one thing I had backwards: on a vendor statement a **debit note is a debit**. It increases
what we owe, the opposite column from the customer statement. That is exactly the sort of rule a rewrite gets
wrong silently, and it is now a test rather than a memory.

One observation from the same pass: `Invoice` has no `nettTotal` field, so the service's
`nettTotal ?? amount` fallback for vendors always lands on `amount` for stored invoices. It is harmless and
left alone, but the fallback covers data that the schema cannot produce.

## W47 — the statement is built by the database

The route read three collections in full — every invoice, payment and credit note a party had ever had — to
return one page. It now runs an aggregation: `$unionWith` the three collections into one normalised event
stream, `$lookup` the invoice a note points at, `$group` the totals, and `$limit` to the page depth.

| | Before | After |
| --- | --- | --- |
| Rows read into Node | the party's whole history | page depth × page size |
| Ordering | in Node | in the database |
| Totals | in Node | `$group` |
| Unbounded-read baseline | 84 | 82 |

Two details that mattered:

1. **`$unionWith` is not tenant-scoped.** The tenant plugin scopes the outer aggregate, not the unioned
   sub-pipelines, so each one carries its own `firmId` match. A test seeds a second firm's rows and asserts
   they never appear in the statement.
2. **The note lookup has to match the JS invoice set exactly** — party, type, finalised, and *not* the cash
   filter. Inheriting the cash filter hid a note sitting on a cash invoice from the cash-exclusion rule,
   which is the rule's whole job. The parity test caught it.

The money rules are still in `partyLedgerService.js`. That duplication is deliberate and guarded:
`__tests__/partyLedgerPipelineParity.test.js` runs both implementations over the same documents in a real
in-memory MongoDB and fails on any difference in rows, order, balances or totals — cash on and off, date
windows, every page, vendor statements, orphan notes, an empty statement, and a second tenant. The JS version
is the executable specification; when the pipeline is trusted, it can be deleted, and the parity test is what
makes that decision cheap.

### Still open

1. **59 totals sites.** The party ledger is done; GST returns and the dashboard KPIs are next, in that order.
2. **23 list sites.** Mechanical caps plus client pagination.
3. **`hand-search-panel`** — two per-row pickers, baselined with a reason.

## W48 — GST returns are a correctness problem, not a performance one

GST returns are what the CA files, so a wrong figure is a filing amendment and a slow page is nothing. That
reorders the work: the unbounded-read framing was mostly wrong here, and the real defect was arithmetic.

### The finding

Every total in GSTR-1 and GSTR-3B was a raw floating-point sum. On a fixture that is entirely realistic —
₹1000.00, ₹0.10 and ₹200.30 on three invoices, one credit note at ₹100.10 and one debit note at ₹50.05 — the
net figures come out as `1150.3500000000001` and `103.61999999999999`. The CSV export printed `.toFixed(2)`
while the JSON returned the raw float, so the screen and the download could disagree in the last place.

### The fix

`services/gstReturnService.js` sums integer paise and converts back once, at the boundary. Every figure in
both returns — totals, net adjustments, per-row values, the draft export — is now a whole number of paise.

`__tests__/gstReturnsPaise.test.js` computes the expected figures **by hand from the return's own rules**
rather than snapshotting the code, so it is an independent oracle:

| | Hand-computed | Floating point would give |
| --- | --- | --- |
| Net taxable value | 1150.35 | 1150.3500000000001 |
| Net CGST | 103.62 | 103.61999999999999 |
| GSTR-3B net payable | 89.98 | 89.98000000000002 |

One test walks the whole response and fails if any number is not a whole paise, so a new field cannot be
added without the same rule.

The rules that decide *what* to sum are unchanged, and the eighteen existing GST tests passed untouched
through the refactor — which is what makes the arithmetic change safe to trust.

### The reads

The four GSTR reads (and three export reads) carry `unbounded-ok:` with a reason: the reporting period is
mandatory, `resolveGstPeriod` rejects a missing or invalid month before any read, so they are bounded by one
month rather than by firm age. An export must be complete for its period; a cap there would file a truncated
return. Ratchet: 82 → 76.

## W49 — pagination stops being opt-in

Every list endpoint took `page`/`limit` and, when the caller omitted them, answered with the entire
collection. The screens that page were fine; the ones that do not were the reason the ratchet kept counting
these reads, and any client that sums a list was reading everything to add it up.

### The mechanism

`utils/listWindow.js` wraps the existing `parsePagination` and makes the window unconditional:

```js
const window = readListWindow(req, res, { defaultLimit: 50, maxLimit: 100 });
if (!window) return;
const [items, total] = await Promise.all([...skip(window.skip).limit(window.limit)..., countDocuments(filter)]);
sendList(res, { items, total, window });   // bare array when the caller did not page
```

A caller that does not page still receives a bare array, so no screen changes shape. It also receives
`X-Total-Count`, which is what makes a truncation visible instead of silent — the envelope only appears when
the caller asked for a page.

Converted: sales orders, quotations, dispatches, stock movements, payments, and MR attendance, expenses and
visits. The three MR endpoints and the sales-return list already windowed both branches; the window just sat
on the query variable rather than on the find, so the measurement could not see it. It is on the find now.

### Two things the measurement got wrong

1. **A false positive.** `let query = X.find(...)` followed by `query = query.skip().limit()` is windowed, but
   the scanner only looked at the find's own statement. Teaching it to follow variables then produced the
   opposite error — `if (!paginated) return res.json(await query.lean())` looked windowed when it was not.
   The scanner stayed dumb on purpose; the code moved instead.
2. **A false negative that mattered.** `/invoices/sales` and `/invoices/purchases` are summed client-side by
   the dashboard to show a purchase and a sales total. Capping either one would have silently shrunk a number
   on the home screen — the same trap as a totals read, one layer up. Both keep their full answer, with a
   reason naming the fix: a summary endpoint that sums in the database.

### The number

76 → 66 (15 list + 51 totals). The list bucket is now the report internals — ageing, reconciliation,
analytics — which are totals-shaped and need aggregation, not caps.

## W50 — the ageing report is a query, not a list

Receivables and payables ageing read every open invoice into Node to add up five brackets and sort the
parties. Nothing in that needs the rows here: the brackets are a `$group`, the order is a `$sort`, the page is
a `$skip`/`$limit`.

`services/invoiceAgingPipeline.js` runs it in the database. The JS report stays as the specification and the
parity test seeds a real database and compares both implementations across six cases — cash exclusion, a
bracket drill-down, sorting by the 90+ column, a second page, and the vendor side where the net total wins.

### Two details that would have been silently wrong

- **The bracket must not move the summary.** `if (bucket && age.bucket !== bucket) continue` sits *after* the
  summary accumulates, so drilling into 90+ narrows the party list without changing the totals on screen. The
  first version of the pipeline put the `$match` before the `$facet` and the summary collapsed to one bracket.
  The parity test caught it.
- **Two aggregations, not one.** The obvious shape pushes invoice detail inside the `$group`, which makes the
  result document grow with every open invoice and eventually breaks the 16 MB limit — on a financial report,
  as a 500. The second aggregation fetches detail only for the parties on the requested page.

### The client was asking for the wrong five

The finance cockpit called `getReceivableAgeing(1, 5)`, then re-sorted those five by 90+ exposure and kept
five. That shows the most overdue customers *among the five largest balances*, not the most overdue. It now
asks the report to sort by `b90_plus` and takes the answer as given.

### The number

66 → 64 (13 list + 51 totals).

## W51 — the list bucket reaches zero

Thirteen list reads left after W50. They needed four different answers, and one of them was not a
performance problem at all.

### The four answers

1. **Already scoped, just not capped.** One rep's day (`fieldOps`), one rep's range
   (`mrFieldIntelligence`), one rep's incentive period (`mrIncentives`), one order's challans and their
   dispatches (`portal`). These are bounded by what the screen asked for, not by the collection — they got an
   explicit `.limit()`.
2. **Bounded by the request itself.** `creditNotes` and `financialReports` read invoices by
   `_id: { $in: ids }` where the ids came from the page above. They carry `unbounded-ok:` with that reason.
3. **Totals reads wearing a list's clothes.** The two reconciliations in `payments` read every invoice and
   payment because a reconciliation that skips rows is not a reconciliation — and they reduce inside
   `reconcilePartyBalances`, so the shape test could not see it. They carry a new marker, `totals-ok:`, which
   keeps them in the totals count instead of exempting them. An exemption would have hidden a real risk.
4. **Actually a list.** `/sales-intelligence/collections` read every open invoice to add up four buckets and
   hand back the whole list — a list nobody renders: the screen only shows the buckets and the promises. It is
   now a `$facet` (buckets over every invoice, rows as a page), parity-tested against the JS it replaced.

### The bug the paging test found

`/collections` sorts by `{ dueDate: 1, date: 1 }`. Two invoices sharing a due date have no defined order, so
`$skip`/`$limit` can put the same row on two pages or on neither. It never mattered while the whole list came
back in one response. The test that asserts page two does not overlap page one failed immediately.

Every windowed list now ends its sort with `_id`, so the order is total. That includes the W49 endpoints, whose
inherited `{ date: -1 }` sorts had the same latent problem.

### Two behaviours preserved rather than fixed

- The ageing bucket rule counts a **not-yet-due** invoice in `days1to30` (`days` is negative, and `days <= 30`
  is true). Preserved exactly, because it is a number on a screen and changing it is the owner's call.
- `/collections` keeps a zero-amount invoice falling through to `nettTotal` (`amount || nettTotal` treats `0`
  as absent). Same reasoning.

Both are flagged here so the next reader does not "fix" them silently in either direction.

### The number

64 → 54: **0 list + 54 totals**. The list bucket is now empty and the ratchet test asserts it stays empty
rather than comparing against a baseline — a new list read fails, it cannot quietly join a count.

## W52 — the totals bucket, sorted into what it actually holds

The totals bucket said 54. A third of it was misfiled: those reads are not unbounded at all.

### Reads that are already bounded

A read over `_id: { $in: ids }` where the ids came from the page above is as bounded as the page. So is
one order's challans, one customer's open invoices, one rep's own visits, one recall's own dispatches. Each of
those now carries `unbounded-ok:` with the bound named, which takes it out of the count entirely.

Two categories needed a different sentence rather than a different query:

- **Completeness is the requirement.** A batch trace and a recall must find *every* document carrying the
  batch, and a Tally export must contain every document in the period. Capping any of them silently drops rows
  from a legal artefact.
- **The reconciliation** already had `totals-ok:` from W51 and stays in the count.

That is 22 sites out of the count with no behaviour change at all — they were never the problem, the
classifier just could not see their bound.

### One that really was growing forever

`/finance/tds-tcs-summary` read every invoice that had ever carried TCS into Node, then built two small tables
from it. No period, no bound: the read grows with the firm's entire history, and the result is a handful of
rows.

It is a `$facet` now — one `$group` per axis, plus the totals — with a parity test over a seeded database. The
month key was built from the process time zone, so the aggregation passes that time zone to `$dateToString`
rather than defaulting to UTC, which would move invoices across a month boundary for anyone billing late at
night. An optional `from`/`to` narrows the report without changing its shape.

### The number

54 → **32** (0 list + 32 totals). Twenty-two reclassified, one aggregated.

## W53 — the revenue tables are built by the database

Four reads in `routes/analytics/analytics.js` read every invoice in a window to produce a table with one row
per month and currency. The table is the answer; the invoices are not.

`services/revenueAnalyticsService.js` holds both reductions — monthly revenue by month and currency, and
revenue by currency for a period — as `$group`s, with the JS they replaced kept beside them as the
specification. The parity test seeds a real database and compares row for row, including the invoice that is
one day outside the window.

Two things the tests pinned down:

- **Currencies are never summed together.** A rupee and a dollar in one total is a wrong number that looks
  right, so the grouping key is `(month, currency)` and the currency-less invoice is its own row.
- **`invoice.currency || 'UNSPECIFIED'` is dead code in practice.** The schema defaults `currency` to `INR`, so
  a stored invoice never reaches the fallback. Both implementations agree, which is why the parity test passes —
  but the branch is worth knowing about before someone "simplifies" the grouping key.

### The number

32 → **28** (0 list + 28 totals).

## W54 — the demand table is built by the database

The forecast and its backtest each read every invoice line in a window to build one table: boxes sold per
product per month. `services/demandForecastService.js` builds that table with `$unwind` + `$group`; the
moving-average logic stays in JS, where it belongs, and now consumes a few dozen rows instead of every line
sold in six months.

### The box rule, expressed once

A line's box count is: the persisted `boxes` when it is present and non-zero, otherwise `qty / packing`. That
rule is business logic, so it exists twice on purpose — as `deriveBoxes()` for the specification and as a
`$cond` tree for the query — with a parity test over a seeded database holding them together.

Two things the tests found:

- **The schema rejects the rows the rule guards against.** `boxes: -2` and `packing: 0` fail validation
  ("Boxes cannot be negative", "Packing must be at least 1"), so a legacy line of that shape can only exist in
  a database written before the rule. The parity test inserts it past validation to prove the guards hold.
- **`$gt` against `null` is false**, so a malformed quantity derives nothing rather than raising a divide
  error. That is why the aggregation needs no explicit guard for it.

### The number

28 → **26** (0 list + 26 totals). The older `Model.find` counter stays at 162: it never counted these two
reads, so this phase pays the hot-collection ratchet without moving that one.

## W55 — the MR dashboard adds up in the database

`/crm/medical-reps/dashboard/summary` read every visit, every approved expense and every daily log for the
selected reps over the selected period, then built three maps by hand. Each map has one row per rep, so each
is a `$group` now: visits with their order count and enquiry value, expenses, attendance days and distance.
The route consumes three maps and does not know the difference.

### Reads that only looked unbounded

Three reads in `routes/crm/mrFieldIntelligence.js` are scoped to a single rep — their follow-ups due today,
their visits this month, their orders this month. One rep cannot have an unbounded number of those, so they
carry `unbounded-ok:` with the bound named rather than a query change.

### The classifier's own guard needed lowering

`unboundedReadRatchet.test.js` asserted the totals bucket held more than 25 sites, as a check that the
classifier had not stopped filing anything as a total. The bucket is 20 now, so the guard failed on a
*successful* phase. The floor is 5 and the per-file assertions carry the real signal: the number is meant to
shrink, and a guard that has to be raised every time the work succeeds is measuring the wrong thing.

### The number

26 → **20** (0 list + 20 totals).

## W56 — doctor panels and MR attribution count in the database

Four panels answered questions that are a count or a sum by reading the rows and adding them up in Node.

- The doctor matrix counted this month's visits per doctor. It now gets one document with both keys —
  `byId` and `byName` — from a `$facet`, because a visit may carry a doctor id, a typed name, or both, and the
  old code counted it once in each map.
- The doctor Rx panel summed one doctor's prescriptions and returned the invoice list. The sum is a `$group`;
  the list is a bounded page with `X-Total-Count`, so the screen still shows what it showed and the response
  stops growing with the doctor's history.
- The sample-ROI panel summed the same prescriptions. Same aggregation.
- The MR attribution panel summed one rep's calls, promotions, orders and field cost over a period the caller
  picks. Three aggregations, one of them a `$facet` for calls and product mentions.

### The read that had no bound

Attribution is the only one of the four whose window has no default ceiling — `from` and `to` come straight
from the query string, so a client asking for five years used to pull five years of rows into memory. That is
the case the ratchet exists for, and it is now answered by the database instead of by a marker.

### A test that proved itself twice

The visit-count parity test seeds a visit with only a doctor id and a visit with a blank name. Neither passes
schema validation ("doctorName is required"), so both are written through the raw collection — the only way
those shapes can exist, and exactly the shapes the count has to tolerate.

### The number

20 → **14** (0 list + 14 totals). The older `Model.find` counter drops 162 → 161 for the first time, because
the Rx panel's list read is now bounded by a page.

## W57 — the sales dashboards add up in the database

Four handlers folded a period of orders, invoices and payments into maps in Node. Each fold is a `$group` now.

- `/sales/dashboard` — orders credited to a person, then a source type, then `Direct`; invoice and collection
  totals. One group per table instead of three full reads.
- `/sales/analytics` — the by-customer and by-product tables. The product table unwinds the invoice items and
  sums rate × units per product.
- `/sales-targets/commission` — invoice value per agent, keyed on the agent id when present and the typed name
  otherwise.
- `/crm/medical-reps/analytics/territory-heatmap` — visits grouped by city with counts, order value and the
  coordinates that have them.

### The fallback that a zero breaks

`Number(item.qty || item.boxes || 0)` is not the same as "use qty if it exists". A stored `qty: 0` is falsy, so
the old code fell through to the box count. `$ifNull` does not: zero is not null, so the first version of the
aggregation reported zero revenue for every line that carried boxes and a zeroed quantity. The parity test
caught it on the first run, and the expression is a `$cond` on `$ne: [qty, 0]` now.

The same shape appears in the order source key: `sourcePersonName || mrName || sourceType || 'Direct'` needs
`$strLenCP > 0` checks, not `$ifNull`, because an empty string is set but useless.

### What was marked instead

- `roi.js` doctor-scoped invoice read — bounded by the doctor list read above it.
- `salesFlex.js` commission ledger — `totals-ok`. The total must cover every order in the period, and the rate
  comes from per-person slab rules; a cap would silently truncate a payable figure. That is the one place in
  this file where a cap would be wrong rather than expensive.

### The number

14 → **7** (0 list + 7 totals). The older `Model.find` counter drops 161 → 157.

## W58 — the last five reads, and a ratchet that asks for a reason

The programme ends where it always had to: not at zero, but at a set of reads that each say why they
cannot be bounded.

### What moved

- **AI insights customer-frequency signal** — the panel read four months of orders to count, per customer,
  how many orders fell in the current month and how many in the prior three. That is two conditional counts
  per customer, so it is a `$group` now. The fallback key (`email || phone || name`) needed the `$strLenCP`
  treatment again: an empty email is set but useless.
- **`roi.js` doctor-scoped invoice read** — the marker was on the wrong line, so the ratchet counted it.
  Corrected; the read is genuinely bounded by the doctor list above it.

### What stays, and why

Five reads remain, and each is a decision rather than a backlog item:

| Site | Why a cap would be wrong |
|---|---|
| `payments.js` party balances (invoice, payment) | A reconciliation compares every movement against the stored balance. Checking most of them reconciles nothing. |
| `payments.js` allocation check | Same: allocations inside the requested period, then reduced per invoice. |
| `salesFlex.js` commission ledger | The total must cover every order, and the rate comes from per-person slab rules a cap would truncate. |
| `analytics.js` receivables ageing | The response carries every unpaid invoice per customer, so grouping the brackets would not bound the payload — and this endpoint is a *second, divergent* ageing report. Which one is canonical is a product decision, and rewriting this one first would fix the wrong half. |

### The ratchet changed shape

The old test asserted a count (`> 5`). A count cannot express the end state, because the floor is not zero and
never will be. It now asserts a property: **every site still in the totals bucket carries a `totals-ok: <reason>`
comment above it.** A new unbounded total fails unless someone writes down why. The list bucket keeps its
stricter rule — empty, and stays empty.

### Where the programme landed

| | W44 | W58 |
|---|---|---|
| list reads | 25 | **0** |
| totals reads | 59 | **5**, each with a written reason |
| older `Model.find` counter | — | 162 → **156** |

Every reduction after W52 came from moving a sum into the database, not from a cap. The one time a cap looked
easier — the commission ledger — the answer would have been a smaller number presented as the total.

## W59 — one ageing report, and it is the tested one

Three endpoints answered "what is overdue". The decision is that `/api/payments/ageing` is the only one, and
`/api/analytics/receivables-ageing` is retired.

### Why that one

Not because it was faster — because the other one was wrong in three ways that a report must not be:

- **It counted cancelled invoices as receivable.** The filter was `status: { $ne: 'paid' }`, so a cancelled
  invoice — one the firm agreed not to collect — sat in the outstanding total.
- **It ignored cash visibility.** `/api/payments/ageing` drops `mode: 'cash'` invoices for a caller without
  `canAccessCash`; the analytics report had no such check, so a role with `report:view` saw cash receivables it
  was meant to be blocked from. Two reports of the same data disagreeing on access is worse than either being
  slow.
- **It merged customers by name.** Keyed on `customerName`, two clinics with the same name became one row and a
  blank name became "Walk-in Customer". The finance pipeline keys on `customerId`, falling back to a name only
  when there is no id.

It also had four brackets rather than five — no *not due* — so an invoice due next month was reported as 0-30,
i.e. as overdue, in the queue collections works from.

### Why a tombstone rather than a delete

The route now answers `410 Gone` with the replacement's path, and reads nothing on the way out. A hard delete
would 404 a caller outside this repository, and I can only see this one: the app's `getReceivableAgeing` already
points at `/payments/ageing`, there are no tests and no other references, but that is evidence about this repo,
not about every client. The tombstone costs six lines and can be deleted once nothing asks.

### The number

5 → **4** reasoned totals. The older `Model.find` counter drops 156 → **155**.

### Left standing

The portal has a third copy of the bracket logic (`/api/portal/receivables-ageing`). That one is legitimate —
scoped to one customer's own invoices — but it has no *not due* bracket either, so a customer is told a
not-yet-due invoice is current. A correctness fix for later, not a consolidation.

## W60 — the customer's ageing page stops calling a bill late

The portal's own ageing report was a third copy of the bracket logic, and it had the same defect the retired
analytics report had: no *not due* bracket. An invoice due next week was counted under `current` — the same
heading as one that was thirty days late. A customer reading that page was told a bill they had a week to pay
was already overdue.

### The fix

The portal now asks `getInvoiceAgeMetrics` from `services/invoiceAgingService.js` for each invoice, which is the
same helper the finance report's JS path uses. The bracket edges are therefore defined once, and the customer and
the collections desk read the same invoice the same way.

Two additions to the response, both additive:

- `brackets.notDue` — money not yet due. `current` now means *overdue by 0-30 days*, which is what the word was
  always taken to mean.
- `invoices[].bracket` and `invoices[].daysOverdue` — so the row can be labelled without recomputing the date
  arithmetic on the client.

`ageDays` keeps its old meaning (days since the due date, floored at zero) so nothing that reads it changes.

### What this is not

It is not a consolidation. The portal legitimately answers a different question — one customer's own open
invoices, not a firm-wide party table — so it keeps its own read and its own bracket *names*. What it no longer
keeps is its own *definition* of when an invoice is late.

### Tests

`portalAgeingBrackets.test.js` pins the three cases that were wrong or ambiguous: a future due date is `notDue`,
each bracket holds the invoice whose due date puts it there, and the total still equals the sum of the brackets
with part payments deducted.


## W61 — permissions that were only words, and an email that skipped the gate

Two claims from the last measurement were wrong, and one was right but for the wrong reason. This pass
corrects all three, gives the fourth real work, and leaves a ratchet so the list cannot quietly grow again.

### The count was four; the truth was one

The earlier pass reported four permissions no server code enforced: `invoice:markPaid`, `campaign:analytics`,
`cash:access`, `inventory:viewValue`. Only one of them was actually unenforced.

| Permission | Verdict |
| --- | --- |
| `inventory:viewValue` | **Enforced.** Not by `authorize(...)` but by field stripping in `utils/valueVisibility.js`, which is why a grep for the middleware missed it. |
| `cash:access` | **Duplicated.** The control exists as `req.user.canAccessCash`, a per-user flag carried in the token and set from the staff screen. The permission string was never read. |
| `invoice:markPaid` | **Dead.** Payment allocation already settles an invoice; no route wanted a second way in. |
| `campaign:analytics` | **Dead, but wanted.** Campaigns carry their own performance block and nothing gated it. |

The lesson is not "grep for `authorize`". It is that a permission can be enforced by what a response
*omits*, and that a control can live on a user flag rather than a role.

### What was removed, and why removing beat implementing

`invoice:markPaid` and `cash:access` are gone from `utils/permissions.js` and from the manager bundle. Both
had a plausible implementation, and both were the wrong one:

- A `markPaid` route would be a second path into financial state that `POST /api/payments` already owns. Two
  paths means two sets of invariants, and the invoice ledger only needs one.
- Granting cash by role would have *widened* a deliberate control. The flag exists so that an accountant
  bundle can include a person who must not touch cash; a role permission would have handed cash to every
  holder of the bundle, and `*` would have handed it to every admin regardless of the flag. The five payment
  tests that broke when the permission was wired in were telling the truth: the flag is the authority.

So `docs/ROLE_WORKSPACES.md` now says cash is not a role permission at all, and
`scripts/seed-workspace-roles.js` says the same in the place a future reader will look.

### What was implemented: campaign performance

`campaign:analytics` earned its place. `GET /api/campaigns/analytics` aggregates budget, spend, impressions,
clicks, leads, conversions and revenue, adds CTR, conversion rate and return on spend, and breaks the same
figures down by platform. It reads through one `$group`, so it does not load campaigns to add them up.

The permission is only real if the number is not also in the list response. `GET /api/campaigns` and
`GET /api/campaigns/:id` now strip the `analytics` block for a caller without the grant, the same way stock
value is stripped from an inventory list. The client side followed: the campaigns screen and the dashboard
marketing tab read `campaign.analytics?` and gate the block on `perm.can('campaign:analytics')`. Without that,
stripping would have turned a hidden metric into a render crash.

### The ratchet

`server/__tests__/permissionEnforcement.test.js` reads the catalogue and the request path — `routes/`,
`middleware/`, `services/`, `utils/`, `src/` — and fails if a catalogued permission appears in no file.
Scripts and seeds are excluded on purpose: a role bundle is a grant, not a check, and counting grants would
make the test pass for the wrong reason. The allowlist for genuinely client-only permissions is empty today,
and the second test fails if an entry in it becomes stale.

### The client test was blind, not the client

`tests/permissionUsage.test.cjs` scanned `app/`, `features/`, `components/`, `utils/` and `constants/` — but not
`screens/`, where the integrated screens live. Adding that directory dropped the unreferenced list from 51 to
42 with no code change: nine permissions were already gated, and the test simply could not see the file that
gated them.

### Email was the one channel without a consent gate

`services/emailService.js` sent to any address it was handed. WhatsApp already resolved the recipient through
`consentService`, so email was the odd one out. It now resolves by address (`resolvePartyByEmail`, the
counterpart of `resolvePartyByPhone`) and honours the same purposes: transactional mail is never gated,
marketing is refused on a missing or withdrawn grant, and a refusal writes no `EmailLog` because the message
never became one. Password reset passes `purpose: 'transactional'` explicitly rather than relying on a default.

Six tests in `__tests__/emailConsentGate.test.js` pin the cases that matter: reset passes, marketing to a
doctor with no grant is refused, a withdrawal after a grant still refuses, a grant lets it through, a service
email survives a marketing withdrawal but not a service one, and an address nobody owns is not treated as
consent-bearing.

### The numbers

| Measure | Before | After |
| --- | --- | --- |
| Catalogue permissions | 122 | 120 |
| Permissions read nowhere in the request path | 4 (claimed) | 0 |
| Client-unreferenced permissions | 51 | 42 |
| Documented operations | 522 | 523 |
| Server suites / tests | 393 (README) | 400 / 2,378 |
| Client files / tests | 63 / 394 | 63 / 394, unchanged |

### Left standing

- `task:delete` is the one task permission with no client control: the screen offers complete and reopen, not
  delete. That is honest for now and stays on the unreferenced list.
- The dashboard marketing tab still computes its totals on the client. The new aggregate endpoint is the
  natural source once the tab is allowed to ask for one figure instead of loading every campaign.

## W62 — the buttons that offered what the route would refuse

The server has guarded every mutation for a while. The client had not caught up: a screen could render
"Make payment" for a role the server answers with 403, and the operator learned the rule by being rejected.
This pass closed the remaining screens where a rendered control had no permission check, and turned the
client-side list into a ratchet that separates two different things.

### Two buckets, because one list hid the truth

`tests/permissionUsage.test.cjs` used to hold one list of permissions the client never mentions. That mixed
two cases with opposite meanings:

- **No client control at all.** `commission:approve` and its neighbours are reached by no screen. Nothing is
  missing; the control lives in another workflow or in an admin path.
- **A control that is rendered but ungated.** This is the actual defect, and it was invisible inside the
  first bucket.

The test now keeps them apart as `ENDPOINT_ONLY` and `NOT_YET_GATED`, enforces that each permission appears in
exactly one of them, and fails when a permission moves from "listed as ungated" to "checked by the client"
without leaving the list. `NOT_YET_GATED` is empty at the end of this pass.

### What was gated

| Screen | Control | Permission | Route |
| --- | --- | --- | --- |
| `RouteScreen_payments` | Make payment / Receive payment | `payment:create` | `POST /api/payments` |
| `app/queries` | Mark contacted / Close query | `contact:edit` | `PATCH /api/queries/:id/status` |
| `app/queries` | Convert to lead | `contact:create` | `POST /api/queries/:id/convert` |
| `RouteScreen_salescrm` | Delete complaint | `quality:approve` | `DELETE /api/complaints/:id` |
| `RouteScreen_salescrm` | Delete sample record | `inventory:delete` | `DELETE /api/samples/:id` |
| `RouteScreen_salescrm` | Sample status chips | `inventory:edit` | `PATCH /api/samples/:id` |
| `RouteScreen_salescrm` | Delete sales target | `settings:edit` | `DELETE /api/sales-targets/:id` |
| `RouteScreen_gst-returns` | Record ARN | `invoice:finalize` | `POST /api/gst/filing-status` |
| `RouteScreen_compliance` | Register machine | `manufacturing:create` | `POST /api/manufacturing/equipment` |
| `RouteScreen_compliance` | Record CAPA / verify closure | `manufacturing:edit` | `PUT …/deviations/:id/signoff`, `PATCH …/verify-closure` |
| `RawMaterialsTab` | Delete raw material | `manufacturing:delete` | `DELETE /api/manufacturing/raw-materials/:id` |

Earlier in the same effort: contact toolbar actions, the pipeline stage control, warehouse delete, customer
footer actions, finished-product QC submission and QA disposition, pack serial generate/revoke, and the MR
hierarchy section.

### Why the raw-material delete was the interesting one

`manufacturing:delete` sat in the "no client control" bucket, and a grep for the permission string agreed.
The control was still there: `RawMaterialsTab` rendered a Delete button that called a handler prop, and the
handler prop was destructured as `_deleteMaterial` one level up — the underscore read as "unused" and the
button read as harmless. The button is real and the route is real, so the permission moved from
`ENDPOINT_ONLY` to a `perm.can()` check on the button itself.

The rule this reinforces: an underscore-prefixed variable is not evidence that a control is gone. Follow the
callback to the JSX before deciding a permission has no UI.

### One correction worth recording

An earlier draft dimmed a disabled control instead of removing it, and produced two `style` props on the same
`TouchableOpacity` — valid JSX for the type checker's purposes only until it is not. The convention here is to
omit the control, so the sales-CRM delete actions now conditionally render rather than render disabled. A
disabled-looking control still tells a user the action exists and invites a support ticket; an absent one does
not.

### The numbers

| Measure | Value |
| --- | --- |
| Catalogue permissions | 119 |
| Referenced somewhere in the client | 106 |
| Unreferenced — `ENDPOINT_ONLY` | 13 |
| Unreferenced — `NOT_YET_GATED` | 0 |
| Client tests | 395, all pass |
| UI conformance rules at zero | all, including `hard-coded-colour`, `screen-too-long`, `direct-palette` |

### Left standing

- `manufacturing:verify`, `manufacturing:audit` and `manufacturing:correctReleased` remain endpoint-only. The
  QC screen records the disposition but does not offer an independent re-verification path, which is a
  workflow decision rather than a missing check.
- `order:cancel` is endpoint-only because order cancellation runs through the payment and return flows.
- `commission:*` and `stockmovement:*` are read or written only by scheduled jobs and admin maintenance.

## W63 — ten print templates, one palette, and a print button that never fired

### The bug hiding under the duplication

Every printed document carried its own `<!DOCTYPE html>`, its own `<style>` block, and — in seven of
them — a closing `<script>window.print()</script>`. Every one of those documents reaches the browser
through `withPrintContentSecurityPolicy`, which injects `default-src 'none'; img-src https: data: blob:;
style-src 'unsafe-inline'; font-src data:`. There is no `script-src`, so `default-src 'none'` applies to
scripts and the inline `window.print()` was **blocked in all seven**. The operator got a document and
no print dialog, and the only way out was Ctrl+P.

That is what duplication costs. The same six lines were copied into seven files, so the same defect was
copied into seven files, and each file looked correct on its own.

Printing now happens from the opener, in `openPrintDocument`, which also waits for the logo and the QR
images to settle before calling `win.print()` — something the inline script could not do either, so
even a document that did print could print a blank letterhead.

### One palette

`utils/printTheme.ts` holds the printed colours as CSS custom properties and builds the document
shell. Screens read `constants/theme.ts`; a document on A4 paper cannot, so the same decisions are
restated once as `--ink`, `--rule`, `--brand`, `--verified`, `--danger-ink` and friends. Templates now
write `var(--ink)` where they used to write `#000`.

| Template | Literal hex before | After |
| --- | --- | --- |
| `utils/printInvoiceTemplate.ts` | 100 | 0 |
| `features/quotations/printQuotation.ts` | 92 | 0 |
| `screens/integrated/RouteScreen_credit-notes.tsx` | 22 | 0 |
| `features/manufacturing/modals/BMRReportModal.tsx` | 14 | 0 |
| `features/manufacturing/modals/CoAModal.tsx` | 12 | 0 |
| `features/reports/useReportsWorkspace.tsx` (two documents) | 11 | 0 |
| `features/parties/*/modals/*LedgerModal.tsx` | 10 each | 0 |
| `features/inventories/printTransferChallan.ts` | 12 | 0 |
| `app/pack-serialisation/index.tsx` | 2 | 0 |

`buildPrintDocument({ title, css, body })` is now the only place that writes `<!DOCTYPE`, `<html>`,
`<head>` or `<meta charset>`. A grep for `<!DOCTYPE` across `app/`, `features/`, `screens/`,
`components/` and `utils/` returns exactly one file.

Two escapes were also added where the templates interpolated operator-supplied text straight into
markup: `printTransferChallan.ts` wrote `it.productName`, `t.fromWarehouseName` and `t.notes` into the
document unescaped. The print CSP blocks scripts, so this was not script injection, but it was markup
injection — a product name containing `<` broke the challan.

### The two invoice dialogs

The sale and purchase invoice dialogs each carried their own copy of four handlers: upload a document,
attach one by URL, delete a document, delete the invoice. The copies had already drifted — "Enter
document or receiving copy URL:" versus "Enter document or receipt URL:", "Attached Receiving Copy"
versus "Attached Purchase Receipt" — which is the normal end state of duplicated text.

`features/invoices/useInvoiceDocumentActions.ts` now owns all four. The copy differences live in one
`COPY` record keyed by `'sale' | 'purchase'`.

The markup stays split, deliberately. The two dialogs no longer show the same fields: the sale dialog
renders boxes, packing, MRP and discount badges with a dispatch panel; the purchase dialog renders a
raw-material quantity/unit/GST grid with warehouse, freight, cartage and e-way details. Merging them
would have produced one component that is two components behind an `if`, which is worse than two
components. The duplication worth removing was the behaviour, not the layout.

### Reduced motion was honoured in three places and ignored in two

`WorkspaceTransition`, `Skeleton` and `PressableOpacity` already read `useReducedMotion`. `Toast` and
`AyurvedicLoader` did not, so a user who asked the operating system to stop animation still got a
spring-loaded toast and a fading Sanskrit phrase rotator.

`utils/useReducedMotionPreference.ts` reads the setting through `useSyncExternalStore`, so it needs no
state-in-effect and works on both platforms: `matchMedia('(prefers-reduced-motion: reduce)')` on web,
`AccessibilityInfo` on native. Both components now skip their animation and paint the end state.

### A stale spec, found by the suite

`server/docs/openapi.json` had drifted from the routers — the ratchet in `__tests__/openapiSpec.test.js`
caught it. Regenerating picked up both the un-gated `GET /system/settings` and the new
`GET /campaigns/analytics` operation from W61.

### The numbers

| Measure | Value |
| --- | --- |
| Print templates on the shared builder | 10 |
| Files that still write their own `<!DOCTYPE` | 1 (`utils/printTheme.ts`) |
| Literal hex in print templates | 0 |
| Client tests | 402, all pass |
| Server tests | 400 suites, 2378 tests, all pass |
| `tsc --noEmit` | clean |
| `eslint --max-warnings 0` | clean |
| `check-hooks-queue` / `dead-exports` | 0 / none |
| UI conformance rules at zero | all |

`tests/printTheme.test.cjs` locks the two invariants that were violated: no print surface may write its
own document shell, no print surface may carry an inline script, and every `var(--token)` a template reads
must exist in the palette. The first two are source checks because the defect was structural; the rest
exercise `buildPrintDocument` directly.

### What is still misaligned, and why it is left

These are recorded so the next pass starts from the truth rather than from a fresh audit.

1. **Three permissions are endpoint-only, down from thirteen.** Ten were not endpoint-only at all — they
   guarded actions the product needed and the screens simply could not reach, so a user who wanted to
   cancel an order, sign off a stage, delete a task, fix a wrong address on a draft Challan, or price one
   customer differently had no path to it, and `PATCH /orders/:id/status` answered `USE_CANCEL_ENDPOINT` to
   anyone who tried:

   | Permission | Where the control now lives |
   |---|---|
   | `order:cancel` | Order drawer → Cancel order, with a confirm that names the posted-Challan blocker |
   | `task:delete` | Task row → trash, with a confirm that says an automation task returns |
   | `manufacturing:verify` | Batch → Operator Audit Log → Verify on each completed stage, hidden from the performer and replaced by "4-eye ✓ name" once signed |
   | `challan:edit` | Challan row → Edit on an unposted draft: consignee addresses, GSTIN, state of supply, and the source/destination warehouses |
   | `pricing:delete` | Customer record → Special pricing: the rule list, Add/Edit through `pricing:edit`, and Remove behind a confirm that names the list price it restores |
   | `commission:view` / `manage` / `approve` | Sales workspace → Commissions → Commission policies: the version list with its status, Propose through `commission:manage`, and Approve/Reject through `commission:approve`, with both withheld from the person who proposed the version |
   | `manufacturing:audit` | GMP & AYUSH compliance → Internal audits and Training records: schedule/start/complete an audit with its findings, and record operator training with its certificate |
   | `manufacturing:correctReleased` | Batch → Correct record on a market-released batch: the reason, the QC notes and the batch notes, written to the audit log before the change |

   The draft editor deliberately leaves items and rates alone. `PUT /api/challans/:id` accepts them, but
   neither the route nor the client recomputes money on a draft — the amounts were copied from the Sales
   Order at creation — so an items editor would need the pricing chain to move server-side first. Until
   then the dialog says so rather than letting an operator half-edit a document that will be posted to
   stock. The one amount it does move is the CGST/SGST against IGST split, when the place of supply
   changes: the same tax re-split through `invoiceTotals`, so the total holds.

   `tests/permissionGating.test.cjs` pins each control to its permission, to the client call, and to the
   `authorize(...)` on the server route, so a control cannot drift onto an endpoint that wants a different
   permission.

   Wiring the pricing screen turned up a bug that only a caller could expose. `PUT
   /api/customer-pricing/:customerId` upserted on `(customerId, productId)`, but the item lived only in the
   query filter, and the schema defaults `productId` and `rawMaterialId` to `null`. Mongoose's
   `setDefaultsOnInsert` writes those defaults into the upserted document, so MongoDB's copy of the filter
   equality was overwritten: every inserted rule was created with no item, invisible to `GET
   /:customerId` and pricing nothing, while the route answered 200. No client had ever called it, so nobody
   had noticed. The item is now written in `$set` as well, and `__tests__/customerPricingRules.test.js`
   fails without it.

   The remaining three are genuinely endpoint-only. `stockmovement:create|edit|delete` guard routes that
   answer `410 LEGACY_STOCK_MOVEMENT_RETIRED` — the permissions should be deleted with the routes, not
   gated. The ratchet in `tests/permissionUsage.test.cjs` keeps the list from growing.

2. **The cross-repo route contract is checked, but only for the paths it can read.** `scripts/api-contract.cjs`
   parses the routers and the client's domain modules and compares method plus path: 651 server routes
   against 359 client calls, 3 of which are built from a variable and cannot be checked statically. It
   normalises `:id` and `${id}` to one placeholder and requires a client placeholder to meet a server
   placeholder, so `/customers/${id}` cannot pass for `/customers/export-csv`. It does not check the shape
   of a request or a response, and it cannot see a route mounted behind a dynamic prefix. A renamed field
   still fails at runtime.

3. **`GET /api/parties/verify-gstin` stays authenticated rather than permission-gated,** and is recorded
   as such in `__tests__/routeAuthAllowlist.json`. It runs a local regex and reads no tenant data. Gating
   it on `customer:create` would break the vendor form and gating it on `vendor:create` would break the
   customer form; both forms call it while typing.

4. **A printed document stays open after the dialog closes.** That is deliberate: it is friendlier for a
   reprint or a save-as-PDF than a window that vanishes. `renderPrintDocument` is now the only writer, so
   every surface gets the same behaviour, including the quotation path that opens its window inside the
   tap gesture to beat the pop-up blocker.

### The UI pass, in the order it pays

The UI is already consistent by measurement — every conformance rule sits at zero, the palette is
tokenised, `Money`, `WorkspaceButton`, `FilterChip`, `SearchableSelect`, `EntityHeader` and `DetailItem`
cover the repeated shapes. "More modern and minimalistic" from here is not a repaint. It is four
changes, in order of visible return per hour spent:

1. ~~**One density scale.**~~ Done, 2026-12-10. A row is 12 and a section gap is 24; `row-density-drift`
   holds it. See "The rows disagreed before the screens did" below.

2. ~~**One table.**~~ Done, 2026-12-10. `TableHeader` carries the per-column inset and the sorting control,
   which were the two reasons a screen still built its own header; `DataTable` passes both through, and the
   audit log dropped its `renderTableHeader`.

3. ~~**Type scale with two weights.**~~ Done. Seven roles, two weights, and a test that fails when two roles
   render identically.

4. ~~**Delete the ornament.**~~ Done. `AyurvedicLoader` is one message line and a 168-point sweep that
   parks under reduced motion. The couplets and the spinning ring are gone; the brand voice lives on the
   login screen, where the reader is not waiting.

What not to do: a redesign of the shells. The workspace, tabs, breadcrumbs and modal frames already share
one implementation and pass their accessibility checks. The drift is inside screens, not around them.

## 2026-12-10 (component pass) — the conformance net now covers `components/`

`scripts/ui-conformance.cjs` scanned `app/`, `features/` and `screens/`. Every shared component —
the sidebar, the pills, the tables, the overlays, the dashboards — sat outside every rule, so the
"all rules at zero" figure described the screens and said nothing about the surfaces the screens
inherit. Pointing the scan at `components/` surfaced 77 deviations across 14 rules. Fourteen were
the primitives owning the raw control their rule forbids (`<Modal>` inside `AppModal`,
`<TextInput>` inside `AppTextInput`, the `<select>` inside `ResponsiveSelect`); those are declared
per file and per rule in `PRIMITIVE_ALLOWANCE`, with the reason next to each. The other 63 were
drift, and are fixed.

### Fixed

| Was | Now |
| --- | --- |
| 45 off-scale `padding`/`margin`/`gap` literals across 13 components (5, 7, 9, 10, 14, 20, 60) | `Spacing` tokens, nearest step. The rule reports 0 across all four trees |
| 15 style objects written inline in JSX (8 in the monthly-sales chart alone) | named entries in the file's sheet; only a single dynamic value (`maxHeight`, `width`, `flex`) stays in array form |
| The monthly-sales financial-year picker: 70 lines of trigger, panel, rows and scrim, written inline | `FilterDropdown`, the component `hand-filter-menu` already points at. The widget supplies the year |
| The sidebar connection badge: a hand-built tinted tile with its own dot and text | `<StatusPill tone={isOnline ? 'success' : 'warning'} />` inside a layout tile |
| The dashboard expiry pill: a `withAlpha(danger, 0.125)` wash behind the row | `<StatusPill tone={isExpired ? 'danger' : 'warning'} />` |
| The global-search ESC chip: a `TouchableOpacity` wrapping one word | `WorkspaceButton size="sm" variant="ghost"` |
| `tone="purple"` on a metric tile, and `'purple'` in `StatusTone` | Purple is the chart series colour. It is out of the state vocabulary, so a state cannot pick it |
| `AyurvedicLoader`: five Sanskrit couplets rotating every 3.2 s, a 32-point ring, a timer that swapped state on every tick | One message line and a 168-point sweep. Reduced motion parks the segment; the loader owns the `progressbar` role, so the layout wrapper no longer announces it twice |
| `printQuotation` wrote into its gesture-opened window and never called `print()`, so the tab appeared and the dialog did not | `renderPrintDocument(win, html)` is the only writer: write, wait for images, print. `openPrintDocument` is a window plus that call |

### The numbers

| Measure | Value |
| --- | --- |
| UI conformance rules at zero, `components/` included | all |
| Deviations found when `components/` was first scanned | 77 across 14 rules |
| Primitive allowances declared | 14 |
| Client tests | 410, all pass |
| Server tests | 400 suites, all pass |
| `tsc --noEmit` | clean |
| `eslint --max-warnings 0` | clean |
| `node scripts/api-contract.cjs` | 650 server routes, 348 client calls, 0 unmatched |

`tests/printTheme.test.cjs` gained one invariant: no print surface may call `document.write`
itself, because a surface that writes its own HTML into a pre-opened window skips the image wait
and the `print()` call. That is the same defect the inline `<script>window.print()</script>` caused,
reached from the other direction.

### What this pass did not do

The type scale still offered nine sizes. `body` was 14/21 against `bodySm` at 13/19 — a one-pixel
distinction that costs a decision per screen. Both have since been collapsed into one `body` role; see
the next section for what that took and what it broke.

## 2026-12-10 (type pass) — one `body` role, and the columns that outgrew it

`Typography.bodySm` was `13/19` against `body` at `14/21`. It now has `body`'s metrics and then the name
itself is gone: 576 references moved to `Typography.body`, and the scale is eight roles. The same
treatment went through `commonStyles`: `bodySmSemibold`, `bodySmStrongSpaced`, `bodySmColorDangerFill`,
`bodySmPrimary`, `bodySmSecondary` and `bodySmStrong` lost the `Sm`, and three of them turned out to be
byte-identical to a neighbour (`bodySmStrong` was `bodyStrong`, `bodySmSemibold` was `balanceText`,
`bodySmSecondary` was an unreferenced `profileCompany`), so the duplicates were deleted rather than
renamed. Screen-local keys named `bodySm*` moved with them, which is what keeps `useStyles` from
carrying two names for one body.

The reason is the one in the section above: a size one point below another is not a choice a screen
author can make correctly, and 576 references were making it. `DataTable.cellText`, `DetailTable.cellText`
and `commonStyles.ledgerCell` all read that role, so this is the table body text across the whole app.

**Verified in a browser, not by reading the token.** `npm run build` produces a static export; serving
it locally renders the login screen and the two public verification screens at the real fonts. For the
tables, a throwaway harness route rendered a six-column table of realistic content — crore-scale amounts,
batch numbers, expiry dates, long Indian trade names — at 13/19 and again at 14/21, side by side. The
harness was deleted before the commit; the finding is what survived.

**What the extra point broke.** Fixed-width columns sized for 13 points lost one to three characters,
and the losses landed on exactly the content that must not be abbreviated:

| Content | Column before | At 14 points | Now |
| --- | --- | --- | --- |
| `₹1,04,00,500.00` | 120 | `₹1,04,00,500.…` | 140 |
| `12-Dec-2026` | 120 | `12-Dec-20…` | 130 |
| `₹…` in the party ledgers | 120 / 130 | truncated | 140 / 150 |
| Long trade name | flex | one character less | unchanged — prose may truncate |

The three amount columns (`app/invoices/purchase.tsx`, `app/invoices/sale.tsx`,
`screens/integrated/RouteScreen_payments.tsx`) went from 120 to 140. Both ledger modals went from
120/130 to 140/150 on every row, header and total alike so the columns stay aligned; those tables sit
inside a horizontal `ScrollView`, so the extra width costs a scroll rather than a clip. The six
`title: 'Date'` columns went from 120 to 130.

The GST return tables keep their 100-point tax columns: they render `Money compact` (`₹1.2L`), which
does not grow with the type.

**The rule this leaves behind.** At 14 points, a fixed column needs about 130 for a date, 140 for money
up to eight digits, and 160 for an identifier such as a batch number. Prose belongs in a `flex` column,
where the extra point redistributes instead of clipping. 133 fixed-width columns remain; the ones that
carry money and dates are at the floor now, and the ones that carry names were always truncating.

**Guarded.** `tests/typographyScale.test.cjs` parses the scale and fails if any two roles sit one point
apart, if a second role starts with `body`, or if a role's line height drops below its size. The next
size that wants to be one point below another has to argue for it.


## 2026-12-10 (caption pass) — the last two names for one body, and one table header

### `eyebrow` was `caption` with 0.1 of tracking

The scale held two 11-point roles:

```ts
caption: { fontFamily: 'Inter_500', fontSize: 11, lineHeight: 15, fontWeight: '500' },
eyebrow: { fontFamily: 'Inter_500', fontSize: 11, lineHeight: 15, fontWeight: '500', letterSpacing: 0.1 },
```

The difference is a tenth of a point per character. At 11 points that is under one percent of the
advance width: no reader can see it, and every screen author had to choose between the two. It is the
same defect `bodySm` was, one size down.

The word was not the problem — an eyebrow is a real typographic object. The *token* was. Only two of
the 256 call sites asked for the uppercase treatment that makes a label read as an eyebrow, and both
said so in their own style. So the role is gone, its references moved to `Typography.caption`, and a
surface that wants the treatment writes `textTransform: 'uppercase'` with its own tracking, which is
where `TableHeader` keeps it.

Four shared styles were then byte-identical to a neighbour and were deleted rather than renamed:
`eyebrowMuted` ≡ `captionMuted`, `primaryEyebrow` ≡ `captionPrimary`, `catBadgeText` ≡
`actionPillText`, `paymentMeta` ≡ `captionMutedTop`. The scale is seven roles.

**Guarded.** `tests/typographyScale.test.cjs` gained a test that fails when two roles render
identically — same family, size, weight and tracking. `bodySm` and `eyebrow` would both have been
caught by it on the day they were written.

### One header row

`DataTable` and `features/manufacturing/TraceTable.tsx` each built a header row: the same flex row,
the same per-column width-or-flex rule, the same three-way alignment, written twice. Both now render
`components/TableHeader.tsx`, which takes the row chrome as `style`, the label treatment as
`textStyle` and the cell inset as `cellStyle`. `DataTable` keeps its uppercase caption labels;
`TraceTable` keeps its sentence-case secondary ones, because the ledger and the report legitimately
differ there. What is shared is the layout, which is what drifted.

The five files that looked like hand-built tables — `app/pricing/index.tsx`, `RouteScreen_audit.tsx`,
`RouteScreen_inventorydispatch.tsx`, `RouteScreen_salescrm.tsx`, `RouteScreen_gst-returns.tsx` — no
longer build headers at all. They carry the styles of the tables they used to build: 82 keys, among
them `tableHeaderRow`, `tableHeaderCell`, `tableHeaderCellContainer`, `tableBodyRow`, `tableCell`,
`thCell`, `th`, `pagerBtn` and `logCardIp`, none of which any code read. Deleted. `app/leads` and
`app/pipeline` gave up their dead board styles the same way.

**Why they survived the ratchet.** `dead-style-key` indexes only files named `*Styles.ts`, so an
inline `StyleSheet.create` in a screen is invisible to it. That is a gap in the instrument, not in the
screens, and it is left open deliberately: extending the rule to inline sheets needs the same
import-attribution the `*Styles.ts` pass does, or an exported cell-style hook reports its keys dead.
Until then, a screen's dead styles are found by hand.

### `embedded` tables were blank on web

Building the harness to check the new header turned up a live bug. `DataTable` in `embedded` mode —
the mode the ageing screen and the GSTR views use — rendered nothing on the web build:

```ts
embedded && { flex: 0, minHeight: data.length === 0 ? 240 : undefined }
```

`flex: 0` is `flex-basis: 0%` in react-native-web, so the container had no height and the horizontal
scroller inside it had nothing to fill. A table with rows collapsed to a zero-height box; only an
empty table was visible, and only because its `minHeight` of 240 survived. The container and the
scroller now both size to their content (`flex-basis: auto`, `flex-grow: 0`), and all three layouts —
page, embedded, embedded with a `minHeight` — render in the browser.

The harness was a temporary route rendering a `DataTable` and a `TraceTable` with mock rows; it is
deleted. Its screenshots are the evidence for the header alignment: labels sit over their columns,
money right-aligns against its own column edge, and a pill column stays centred on its header.

### The 133 columns were not what they looked like

The earlier pass counted `width:` literals in style sheets and reported 133 fixed columns whose prose
would clip. Classified by what they hold, the number is 59 table columns, and 34 of those are under
140: icon buttons at 60–100, status pills at 100–130, compact money (`₹1.2L`) at 100–120, and dates at
130. The rest are avatars, dividers and 1-point rules that are not columns at all. No column under 140
renders prose: the five prose columns with a fixed width are 170 (`Warehouse`, `Legacy type`), 240
(`Registered name`) or a count (`Items`, 80).

Nothing to change, so nothing changed. The measurement is the finding: the money floor of 140 exists
because a full `₹1,04,00,500.00` needs 118 at 14 points, and the harness confirmed it fits with its
cell padding.

## 2026-12-10 (density pass) — the rows disagreed before the screens did

The three remaining items on the UI list are closed. The interesting part is that two of them were already
"done" by measurement, and the measurement was wrong.

### The instrument read zero while the defect sat outside it

`row-density-drift` was written, reported zero, and was wrong. Its first version read a sheet with
`^\s{2}(key): {`, and six sheets indent their body four spaces — `rbacStyles`, `purchaseStyles`,
`formStyles`, `bmrReportStyles`, `campaignStyles`, `packSerialisationStyles`. The RBAC permission matrix
was the loudest offender in the app at `paddingVertical: 16` and the rule could not see it. `dead-style-key`
had the same pattern and the same blind spot, which is the note AGENTS.md has carried since the sheet
barrel split: "a sheet with 4-space entries is invisible to it".

`sheetEntries()` now walks the braces and reads depth-1 keys at any indentation. Re-run, the rule found 21
rows at 4, 8 or 16, then 10 more once the indented sheets were visible: ledger lines, purchase item rows,
MRP driven rows, suggestion rows, the RBAC matrix and user rows, the audit rows, the doc rows, the stage
picker rows. All are 12 now. Three exemptions, each visible at the definition: a row that is deliberately
tighter says `compact` in its name (`compactRow` in the trace ledger, `compactEventRow` in the calendar,
`compactCockpitLine` in the batch cockpit); a row with a `minHeight` is already sized; and a name that says
it is not a list row (`*MetaRow`, `*SummaryRow`, `*FooterRow`, `*Cell`, `*Banner`, `*Chip`, `*GridItem`) is
left alone. Seven rows were renamed to say what they are rather than padded into a shape they are not:
`customerRowBetween` → `customerSummaryRow`, `eventRow` → `compactEventRow`, `cockpitLine` →
`compactCockpitLine`. The two printed forms are skipped: a page sets its own rhythm.

The skeleton row was the one that mattered beyond taste: `TableSkeleton` padded its rows at 16 while
`DataTable` pads at 12, so every table shifted under the reader when the data landed.

### The one table was two tables: the header could not sort

`hand-table-chrome` counted four `DetailTable` style names and read zero, so "one table" looked finished.
It was not. The audit log passed a `renderTableHeader` override because `TableHeader` had no way to express
a sortable column, and three more tables — the MRP plan, the RBAC matrix, both accounting views — built
their own header row to get a per-column inset or a fixed width. The rule could not see a `<View>` wrapping
labels under a local name.

`TableHeader` now takes `columnStyle` (a column whose inset differs from the table's) and `onPress` with
`sortDirection` (a sortable column renders as a pressable label with the arrow). `DataTable` takes
`sortField`, `sortDirection` and `onSort` and marks a column `sortable`, so the audit screen's override is
gone and its sort state drives the shared header. `hand-table-chrome` now also counts the shape — a
`<View style={styles.*tableHead*}>` wrapping two or more `<Text>` — and passing row chrome into
`<TableHeader style={…}>` is not a hit, because that is a prop rather than a wrapper.

A label strip over a form's inputs is not a table header. The BOM and formulation steps had one each named
`tableHeaderRow`/`tableHeaderRow2`; both are `columnLabelRow` now, with no background rule and no widths,
because the inputs beneath them own the geometry.

### 83 dead style keys in sheets the scan could not read

A sheet written inside a screen has no importer for `dead-style-key` to attribute through, so nothing
checked it. `inline-dead-style-key` treats the file as its own importer: it strips the sheet's own span —
not everything after it, which reported every key dead in the files that declare the sheet above the
component — and counts keys nothing reads. 83 keys in 17 files, deleted: 14 in `WorkspacePrimitives`, 13 in
`queries`, 12 in `ai-analytics`, 10 in `ageing`, and the rest across `sales-returns`, `stockmovements`,
`DashboardOverviewWidgets`, `AppModal`, `DataTable` and three route screens. A file with a string-indexed
access (`styles[tone]` in `Surface`, `styles[GROW_STYLE[grow]]` in `CompanyField`) is skipped whole.

`skip` was also dead in the scanner: three rules declared it and `measure()` never called it. It is read
once, before `count`, so a rule that names an exempt file honours it.

### Gates

`tsc` clean · ESLint clean · 414 client tests · every conformance rule at zero, including the three that
were extended · web export `EXIT=0`. The row padding changes are visible on every list screen and were
verified by build and by the rule rather than screen by screen: the app has no login fixture, so the
honest claim is "consistent and compiles", not "seen on each screen".

## W64 — the commission register, the audit register, and a released batch that can be corrected

Three permissions were the last ones the product needed and no screen could reach. Each one guarded a
workflow, not a button, so each got the module it was waiting for rather than a gate bolted onto an
existing control.

### Commission policies: a version list with a maker-checker

`commission:view` opened a report the sales workspace already showed. The other two guarded a workflow with
no screen at all: `commission:manage` creates a policy version and `commission:approve` decides it. The
Commissions tab now carries a **Commission policies** section under the existing report.

A policy version is proposed, not created: `POST /api/mr-incentives/commission-policies` writes
`approvalStatus: 'pending_approval'` and `active: false`, and the server refuses an approval by the person
who proposed it. The screen therefore shows the proposer on every row and withholds Approve and Reject from
that same operator, replacing them with "Your own proposal". Rejecting asks for a reason of at least ten
characters, which the route also enforces and keeps on the policy.

The propose dialog offers what the route accepts: a name, a scope (everyone, or one medical representative
picked from the MR register), a basis (net sales or collections), a percentage, and a date window with an
optional end. Slab-authored policies are shown with their slab count and can be approved or rejected; the
dialog does not author them, because a slab editor is a policy-design surface of its own.

`commission:reject` does not exist. `POST /commission-policies/:id/reject` is guarded by
`commission:approve`, which is right — rejecting is the negative half of the same decision — and the
permission catalogue confirms it: there is no `commission:reject` key to gate.

### Internal audits and training records: the register behind `manufacturing:audit`

`manufacturing:audit` guarded six routes and no screen. The GMP & AYUSH compliance screen now carries two
registers below the mechanism cards.

**Internal audits** list every audit with its unit, date, scope and finding count. Schedule writes the
planned audit, Start moves it to `in_progress`, and Complete asks for the completion date and, optionally,
one finding with its area, observation and severity. The route already refuses a completion date before the
scheduled date or in the future, refuses to reopen a completed audit, and refuses any edit once completed —
the dialog mirrors the date rules so the operator learns them before the request, and says that a completed
audit is locked.

**Training records** list the operator, topic, training date, expiry and certificate reference. Recording
one writes the evidence a batch stage is checked against at release.

A stage cannot be completed without a training record whose `status` is `verified` and whose verifier is
someone other than the operator, so a register that could only *write* pending evidence would have left
every stage blocked. The row therefore carries a **Review** action behind `manufacturing:edit`, hidden
from the person who recorded the training: it calls `PATCH /api/manufacturing/training-records/:id/verify`,
which the server accepts once, only for pending evidence, only from a second identity, and only while the
certificate is still valid. Rejecting requires a note, because the decision is final and the trainer reads
it.

Both registers now ask for their page explicitly (`limit=100`) and the two list routes bound the page even
when a caller omits it (newest 50), because an unpaginated register is the one read that grows with the
firm's history.

### A route the register needed: `GET /operators`

Naming the person an audit or a training record is about requires the operator list, and the only client
method for that is `GET /api/auth/users`, which needs `user:view`. A QA lead with `manufacturing:audit`
would have had to be granted the whole staff directory, including user management, to record training —
the same defect class in a different shape. `GET
/api/manufacturing/quality-audits/operators` answers with the active members of the caller's firm
(`_id`, `name`, `role`) and needs nothing beyond the audit permission. It reads memberships through
`UserFirm`, so a cross-firm identity cannot appear in the picker, and caps the response at 500.

### Correcting a released batch

`manufacturing:correctReleased` guarded `PATCH /batch-productions/:id/correct` and nothing called it, so a
transposed QC note on a released batch had no correction path at all. A released batch now carries a
**Correct record** action beside its release pill. The dialog shows what it will rewrite — the QC notes and
the batch notes, pre-filled with the current values — and requires a reason of at least ten characters.
It also refuses a correction that changes nothing, because a no-op would still write an audit entry. The
server keeps the batch released, writes the reason and the previous values to the audit log first, and the
screen refreshes the batch list afterwards so the corrected text is what the operator sees.

### Tests and gates

- `server/__tests__/qualityAuditOperatorDirectory.test.js` — 6 tests: the operator directory is firm-scoped,
  refuses a caller without `manufacturing:audit`, refuses a missing firm context, and accepts the audit,
  completion and training payloads the compliance screen actually sends.
- `server/__tests__/mrIncentivesLeaderboard.test.js` — 3 more tests: the per-representative proposal, a
  rejection with its reason, and a rejection reason too short to explain the decision.
- `tests/permissionGating.test.cjs` — three more tests pinning each new control to its permission, to the
  client call, and to the `authorize(...)` on the route it reaches.
- `tests/permissionUsage.test.cjs` — `ENDPOINT_ONLY` drops from eight entries to the three retired
  `stockmovement:*` keys.

`tsc` clean · ESLint clean · every conformance rule at zero · client and server suites green.

## W65 — one row, one action, one surface, and a register that keeps its height

W64 added three registers in one pass, and they were written the way every other list in the app was
written: a local row style, two or three inline buttons of equal weight, a spinner where the rows would
land, and a panel stacked under five more. This pass made those four decisions once, in the primitives,
and moved the screens onto them.

### One row primitive

`components/ListRow.tsx` owns the list row: title, one meta line, an optional second meta line, an optional
leading icon, trailing status or amount, an optional expanded body, and one hairline divider that the last
row of a group does not draw. It reads Typography `body` and `caption` and nothing else, so the two text
roles of a list are decided in one place and a screen cannot drift one of them.

Four local rows existed before this pass and all four are gone:

| Sheet | Key | Now |
|---|---|---|
| `features/compliance/complianceStyles.ts` | `registerRow` | `ListRow` |
| `features/sales-workspace/salesWorkspaceStyles.ts` | `dataRow` | `ListRow` |
| `features/sales-workspace/salesWorkspaceStyles.ts` | `policyActions` | `RowActionMenu` in `trailing` |
| `features/sales-workspace/salesWorkspaceStyles.ts` | `rowLabelWrap`, `dot` | `ListRow` (the bullet was decoration) |

The three bodies differed by key order and a pixel of gap, which is exactly the drift a shared row
prevents; the dead-key rule forced the sheets to shed the keys once nothing read them.

`hand-row-divider` now fails the build on a style that draws its own `StyleSheet.hairlineWidth` bottom
border under a name like a row. Rows that declare a `minHeight` (the fulfillment-health definition list) and
rows whose name says they are something else (a card, a header, a chip) are out of scope, because they are
not list rows and a divider there is the correct treatment.

### One visible action per row

`docs/UI_STANDARDS.md` already said "one visible verb and `RowActionMenu` for the rest", and `RowActionMenu`
had exactly one caller. The audit register now offers only the verb its status allows — Start while
scheduled, Complete while in progress, nothing once locked — so there is no second button to demote. The
commission policy row offers the status and a `⋯` whose sheet holds Approve and Reject, with the approval
in progress marked in the action's `hint` and `disabled` rather than in a spinner next to it. Training rows
keep their single Review verb, withheld from the person who recorded the training.

### One surface, and one register group at a time

The compliance screen was a banner, six bordered cards, two registers and a footer in a single scroll. It is
now three `WorkspaceTabs` — Registers, Audits, Training — with the audit tabs present only for a caller who
holds `manufacturing:audit`. The six registers are rows inside one panel rather than six cards, so the group
supplies the surface and each row supplies only its rule. The tinted banner is gone: its sentence is the
panel's subtitle, and the icon that carried it is the row's leading glyph. The footer's two ghost buttons
are gone as well: "Register machine" is the panel header's single action, and refresh is a pull on the
list, which is how every other workspace refreshes. The green "Connected" pill on each of the six rows said
the same thing six times; the record count and the chevron carry what a reader needs.

Findings were a count. The audit row now expands in place to the findings it recorded, each with its area,
observation and severity, which is the detail an auditor came for and the reason the row is worth tapping.

### Loading keeps the height

`ListSkeleton` is the loading state of a list: the same rows, the same divider, the text boxed out.
`RegisterSkeleton` in the compliance panel was three private boxes; both registers and the mechanisms list
now draw placeholder rows, so the panel does not collapse to a spinner and then jump back to full height.

### Type: three roles to a screen

The touched screens read `h3` for a record name inside a dialog, `body` for a row title and `caption` for
its meta; the panel and dialog titles come from their primitives. No new type size was introduced, and
`raw-font-size` still holds the eleven literals it held before.

### Checks

- `scripts/ui-conformance.cjs` — new rule `hand-row-divider`; every rule at zero, 60 in total.
- `tests/uiConformance.test.cjs` — the baseline is empty, so the new rule starts with nothing to allow.
- `npx expo export --platform web` bundles the client, which is the one check that would catch an import
  that resolves under `tsc` but not under Metro.
- `tsc` clean · ESLint clean · client suite green (423) · `api-contract` 360 calls, 0 unmatched ·
  `openapi:check` current.

## W66 — the rest of the list: three more rows, one menu, and a rule for text

W65 ended with a list of what was still misaligned. Two of its items did not survive being measured, three
were fixed, and one became a rule.

### The list, corrected

The W65 note said "`raw <Text>` 2036 vs `AppText` 185" and "~242 pressables with no `accessibilityLabel`".
Both counts came from grepping every `<Text` and every pressable. Most files import `AppText as Text`, so
their `<Text` is already `AppText`, and a pressable that wraps visible text is named by that text — a
screen reader reads the child. Measured properly, the real population was **29 raw `<Text>` in five files**
and no systematic accessibility gap: the only unnamed controls are icon-only, which `unlabelled-icon-control`
already counts at zero.

### Three more rows

| Where | Was | Now |
|---|---|---|
| `screens/integrated/RouteScreen_doctors.tsx` | `doctorStyles.listRow` + `listRowHeader`, inside a transparent `sectionCard` | `Panel` + `ListRow` |
| `features/medicalreps/tabs/MrListTab.tsx` | `medicalRepStyles.listRowHeader`, a stack with its own divider | `ListRow` with the chip group as `children` |
| `components/dashboard/DashboardOverviewWidgets.tsx` | `listRow` + `rowDivider`, twice | `ListRow` |

The doctors row carried a "Correct & resubmit" button under the text. It is now the row's own press, offered
only when the nomination was returned, with the chevron and a hint that says what it opens. The transfer row
in the MR dialog needed the chip group *inside* the row, which is what `children` are for: they render under
the head, and only an `expandable` row hides them until the chevron is tapped.

`hand-row-divider` was counting `StyleSheet.hairlineWidth` only, and the rows it missed drew `1`. A hairline
and a one-pixel rule are the same divider to the eye, so the rule counts both now, and the names that mean
something else — `header`, `head`, `track`, `bar` — joined the exemption list.

### The batch card's five buttons

A released batch card in `features/manufacturing/components/BatchProductionsTab.tsx` showed five outline
buttons of equal weight — lifecycle cockpit, BMR report, AYUSH CoA, stock trace, upload document — beside the
one action its state called for. The four reports and documents are now a `RowActionMenu` named for the
batch, each with the one line that says what it produces. The two `HelpTooltip` paragraphs explaining the
BMR and the CoA became those lines: the explanation is where the action is, not behind an icon next to it.

### `raw-text`

Every text node now goes through `AppText`, which is not a style wrapper: it resolves the bundled face,
clamps a weight request to the 500/600/700 faces that ship, and adds the Noto fallback for Devanagari on
web. A React Native `Text` does none of that, and the five files that still used one were the shared
primitives — `FormField`, `ResponsiveSelect`, `HelpTooltip`, `InfiniteScrollList` — plus the pack
serialisation screen, so the drift was inherited by every screen that used them. `raw-text` fails the suite
on a `<Text>` in a file that never imported `AppText`.

### What measurement dissolved

- **Nested card surfaces.** No file nests a `Panel` in a `Panel`. `mr-my-day`, `inventory-reconciliation` and
  the manufacturing analytics tab stack sibling panels in one scroll, which is a report, not a card in a
  card. Nothing to change.
- **Radius compositions.** One file draws a bordered surface inside a `Panel` (`selectorRow` in
  `app/mr-my-day/index.tsx`, a select control). The radius scale is used everywhere else.

### What remains

- **Seventeen divider rows** across twelve sheets, recorded in `tests/ui-conformance-baseline.json`. Each is
  a row plus its consumer, so they go as the screen above them is touched; the count may only fall.
- **`AppModal` form dialogs.** Eighty-seven `AppModal` call sites against twenty-three `ModalFormDialog`
  ones. Not all of the former are forms — `RowActionMenu`, detail sheets and print previews legitimately sit
  on `AppModal` — but the dialogs that hand-build a field stack are per-screen work, not a rule.

### Checks

- `tsc` clean · ESLint clean · conformance 0 new (61 rules; `hand-row-divider` 17 baselined, `raw-text` 0) ·
  client suite 423/423 · `api-contract` 360 calls, 0 unmatched · `openapi:check` current.
- `raw-text` was verified against the pre-change file: it counts 15 on `app/pack-serialisation/index.tsx` at
  the previous commit and 0 now.

## W67 — the last list rows, and what is not a list row

W66 left seventeen hand-built dividers and said each would go as its screen was touched. Four of them were
list rows after all; the rest turned out not to be.

### Converted

| Where | Was | Now |
|---|---|---|
| `RawMaterialsTab.tsx` | `rmExpiryRow` + `rmExpiryName` | `ListRow`; the batch, stock and expiry line is its `meta`, with the date still in danger tone |
| `ProductFormulationStep.tsx` | `suggestionRow` + `suggestionName` | `ListRow`; the ingredient picker is a list, so it keeps the row's divider and last-row rule |
| `MrVisitsTab.tsx` | `suggestionRow` | `ListRow`, which also gives the doctor suggestion the label it was missing |
| `StageActionModal.tsx` | `saPickerRow` + `saPickerName` + `saPickerSize` | `ListRow` with the add glyph as `trailing` |
| `ProfitAndLossView.tsx` | `lineRow` + `lineRowLast` | `ListRow`; the amount is `trailing` |
| `OpeningBalancesView.tsx` | `lineRow` for the account lines | `ListRow`; the Dr/Cr figure is `trailing` |

Seven style keys went with them. The P&L and opening-balance lines were the only list rows in a sheet whose
`lineRow` is also the body of two tables, so the key survives for the reconciliation grid and the
opening-balance entry row, which align three money columns under a header.

### What the rest are

The thirteen that remain are not list rows, and `docs/UI_STANDARDS.md` now says which is which: eight are
table bodies that pair with a header and align numeric columns, and five are a label/value pair, a timeline
entry, a directory card with an avatar column, a tinted allocation card and a picker option. `ListRow` cannot
replace any of them without losing the alignment that makes them readable, which is the reason they are
counted rather than converted.

### Checks

- `tsc` clean · ESLint clean · conformance 0 new (61 rules; `hand-row-divider` 13 baselined, `dead-style-key`
  0 after the seven keys went) · client suite 423/423.

## W68 — one row of pills, and the audit that says what is left

The sidebar used to answer two questions. Each workspace row opened a landing page, and the pages
inside that workspace were a caret menu on the page title, so a reader had to open a page to learn
what else existed. W68 gives that second question a surface of its own: one row of pills under the
header, mounted once in the shell, filtered by the same registry, the same profile rules and the same
permissions as the sidebar.

### Delivered

| Where | Change |
|---|---|
| `utils/workspaceRoutePills.ts` | New pure resolver: pathname to the pills of its workspace, with the active page deepest-match first and the active page never hidden behind "More". Tested without rendering. |
| `components/WorkspaceSwitcher.tsx` | Renders that row. Folds its tail into "More" below 520 px, because a phone fits four pills before the row becomes a swipe hunt. |
| `components/WorkspacePrimitives.tsx` | `WorkspaceTabs` gained `variant: 'underline' \| 'pill'` and a `trailing` slot. The switcher passes its destinations to it; the page's own sections keep the underline. |
| `components/Sidebar.tsx` | One flat row per workspace at 44 px with 4 px gaps; Settings below a rule; the three quick actions at the foot. |
| `features/shell/TopHeader.tsx` | The title is a label again — no caret, no menu. |

The first cut of the row was a second implementation of a horizontal tab strip: its own
`ScrollView`, its own paddings, its own idea of "selected". W68 folded it into the existing
`WorkspaceTabs`, which already measured its tabs, animated the indicator, exposed
`role="tablist"` and scrolled with arrows. Two rows with two selection styles on one screen is
the drift this document exists to catch, so the second copy is gone and a test now fails if a
`<ScrollView>` or a `pillRow` style reappears in the switcher.

### Measured, and still open

| Signal | Count | Reproduce |
| --- | --- | --- |
| Screens above the 600-line ceiling | 0 (largest 586) | `node scripts/ui-conformance.cjs` |
| Conformance deviations (non-baselined) | 0, 61 rules | same |
| `any` occurrences | 0 | `node scripts/any-baseline.cjs` |
| `ScrollView` files / `InfiniteScrollList` / `DataTable` / `TableSkeleton` | 82 / 4 / 23 / 9 | `grep -rl "<ScrollView"` and friends |
| Baselined `hand-row-divider` | 13 | `node scripts/ui-conformance.cjs` |
| Style keys named by concatenated tokens | 90 | `grep -rhoE "^ {4}[a-z][a-zA-Z0-9]*(Row|Card|Text|Col)[a-zA-Z0-9]*: \{"` |
| Server `.find(` against `.limit(` | 551 / 229 | `grep -rc "\.find(" server/routes server/services` |
| `sendInternalError` / raw `res.status(500)` | 529 / 1 | the one raw 500 is the Meta popup page, correct by design |

Three of these are not code debt but gaps in the way work is handed out:

- **Batch E is the only open UI batch.** 82 screens still render every row of an unbounded list
  inside a `ScrollView`; only four use `InfiniteScrollList`. `TableSkeleton` is in nine of the
  twenty-three screens that render `DataTable`, so a table's loading state is not yet one thing.
- **`admin-crm/scripts/test-frontend.cjs` is a hand-maintained compile list.** A new module is
  untested unless it is appended by hand — this batch had to append `utils/workspaceRoutePills.ts`.
  A test that is not compiled is a test that cannot fail.
- **`docs/task-scopes.json` has no home for the shell.** No task allows
  `admin-crm/features/shell/**`, `admin-crm/utils/**` outside `utils/api/domains/**`,
  `admin-crm/scripts/test-frontend.cjs` or `README.md`, so a navigation change cannot pass
  `scripts/check-task-scope.js` under any task id. The registry needs a shell task, or the shell
  files need to be named in T6c; until then the gate reports five files and no forbidden path.

Two smaller defects found while walking the running build, both left open on purpose:

- A toast shown on the login screen survives the navigation to the dashboard and is then painted
  under the page's own action buttons (`app/login.tsx:105`, `utils/ToastContext.tsx`). The provider
  never dismisses on a route change.
- The `mr` and `factory` profiles bypass the shell entirely (`isWorkspaceShell` in
  `app/_layout.tsx`), so the pill row, the header and the sidebar exist for administrators only.

### Checks

- `tsc` clean · conformance 0 new (61 rules) · client suite 460/460 · web export builds · the pill
  row verified in the running build on Dashboard, Sales and Settings.
## W69 — correction of record: what the audit claimed, and what the code does

The audit behind W66–W68 ended with three follow-ups. Two of them were wrong, and acting on them would
have cost work while making the product worse. This entry records what the code actually does, so the next
pass does not chase the same three items.

### 1. "23 DataTable screens, only 9 show a TableSkeleton" — not a gap

`components/DataTable.tsx` renders the skeleton itself:

```tsx
if (isLoading && !isRefreshing) {
  return <TableSkeleton columns={visibleColumns.length} rows={8} />;
}
```

Every screen that renders a `DataTable` passes `isLoading`, so all of them already show the skeleton; the
nine grep hits were files that *import* `TableSkeleton`, which is a different question. The two screens
that render it directly are the two that do not use `DataTable` (`app/ageing/index.tsx`, which adds a
"Calculating brackets…" note under it, and `screens/integrated/RouteScreen_audit.tsx`). The loading state
is already one thing in one place.

### 2. "82 screens render every row inside a ScrollView; only 4 use InfiniteScrollList" — a proxy, not a count

42 files render a `.map()` inside a `ScrollView` without `DataTable` or `InfiniteScrollList`; of those, 8
bound the fetch, and several of the remainder page through a hook rather than a component — `app/leads`
gets `hasMore`/`loadMoreOnScroll` from `useContactPipeline` and hands them to each pipeline column. The
metric counted files, not unbounded reads.

The unbounded read that *was* real is `GET /api/decisions`: the route capped its answer at 100
(`Math.min(Number(req.query.limit) || 100, 200)`) and the inbox drew that cap in a `ScrollView` with no
total and no way forward, so request 101 was invisible to the person who had to approve it. It now pages
through the shared `readListWindow`/`sendList` pair, answers `X-Total-Count`, counts with the same filter
it pages with, and the screen loads 25 at a time and says how many of the total it has shown.

`app/purchase-orders` has the same cap but discloses it ("Showing the first 100 matching records"), which
is the honest minimum; converting it to a page is a candidate, not a defect.

### 3. "The shell is hidden for the `mr` and `factory` profiles" — that is the design

`app/mr/_layout.tsx` and `app/factory/_layout.tsx` are each a `Tabs` layout with their own four screens,
re-checking profile and permission before rendering. `app/_layout.tsx` hides the office sidebar, header and
tab bar for those profiles because the self-contained workspace replaces them. Adding the office shell
back would give an MR two tab bars and a sidebar of routes their profile cannot open.

### 4. "A toast raised on one screen outlives it" — true, and the obvious fix is harmful

`ToastProvider` sits above the router and `components/Toast.tsx` auto-dismisses after four seconds, so a
"Signed in" toast can float over the dashboard. Dismissing the toast on every pathname change fixes that
and breaks the opposite, deliberate case: `app/mr/visits/new.tsx` shows `Visit logged` and then calls
`router.back()`, and across `app/`, `screens/` and `features/` there are 447 `showToast` call sites, some of
which navigate on purpose. A correct fix scopes a toast to a screen or to the shell (`showToast(msg, { scope })`)
rather than guessing from navigation; that is a small design change, not a hotfix, and it is not made here.

### What this pass did instead

| Change | Why it was worth a PR |
|---|---|
| `GET /api/decisions` paged; inbox loads 25 at a time and shows `n of total` | an approver could not reach request 101 |
| `scripts/test-frontend.cjs` derives its `tsc` roots from the tests' own imports | a new test importing a new module died as "Cannot find module", and the fix was "remember the list" |
| `docs/task-scopes.json` extended (shell, shared utils, test runner, review log, `server/services/decision*`) | the guard failed with zero forbidden paths, so it could not be satisfied by any change |

### Checks

- `server`: `decisionLifecycle` 12/12 (3 new paging cases), `decision*` + ratchets + scope 94/94, `tsc` clean.
- `client`: 455/455, including 4 paging cases and 3 runner-discovery cases; README counts refreshed.
- Scope: the two paging/runner branches evaluate `scope ok: T6c` against the extended registry.

## W70 — the plan's last three tables, and what "complete" actually meant

The five moves below were written as a to-do list on `1a30757d`. Measured on `main` at
`72081d97`, four of the five were already done — the plan had been executed by the passes
between, and the section kept reading as open work, which invites someone to do it twice.
This pass measured each move, recorded where it now lives, and finished the one place the
plan still had residue: the tables that built their own chrome under a local name.

### The five moves, measured

| Move | Measured on `main` | Where it lives | Rule that holds it at zero |
|---|---|---|---|
| 1. One table, two densities | 23 screens render `<DataTable>`; 20 render `DetailRow`/`DetailCell`; `row-density-drift` 0 | `components/DataTable.tsx` (paged ledger, mobile card), `components/DetailTable.tsx` (embedded grid), both read `density` from `useTheme()` | `hand-table-chrome`, `row-density-drift` |
| 2. One input, one label, one footer | `formInput:` copies in sheets: 0; `InputShell` in 30 files; `ModalFormDialog` in 24 | `InputShell`, `FormField`, `ModalFormDialog` over `AppModal` | `hand-form-shell`, `hand-form-label`, `hand-modal-body-padding` |
| 3. Numbers that do not move | `<Money>` in 65 screens; `Money` sets `fontVariant: ['tabular-nums']` once | `components/Money.tsx` over `utils/format.ts` | `hand-money-node`, `money-in-jsx`, `money-column-not-right` |
| 4. Colour that survives theming | 162 `withAlpha(` sites, 0 alpha concatenations; `useColorScheme` read in `utils/themeContext.tsx`, which yields to the OS until the user picks | `withAlpha`, `ThemeProvider` | `alpha-concat`, `direct-palette`, `hard-coded-colour`, `tinted-surface` |
| 5. Motion with one vocabulary | 9 `Motion.fast`/`Motion.base` call sites, every one behind `useReducedMotion` | `Motion` in `constants/theme.ts`; `AppModal`, `Toast`, `PressableOpacity`, shell transition | `motion-without-reduced-motion` |

The `2 px` spacing note, the second input shell and the duplicated cell keys are also gone:
`grep -rn "tableCellContainer"` returns nothing outside `DetailTable.tsx`'s own history
comment. Two counts do **not** go away in this pass, and are now written down instead of
being described as done:

- **406 style bodies carry two or more names** (1,973 entries), led by
  `{ ...Typography.body, ...Semibold, color: colors.text.primary }` at 84 sites,
  `{ ...Typography.caption, color: colors.text.muted }` at 83 and
  `{ ...Typography.caption, color: colors.text.secondary }` at 68. Naming them means a colour
  parameter on the token layer; rewriting 1,973 entries in one diff is the bulk edit this
  document argues against. Ratcheted in `tests/uiConformance.test.cjs`: the number may fall,
  never rise.
- **389 styles spread a heavier weight onto a text role** — `...Typography.body` plus
  `...Semibold` renders Inter at 600, which is the third weight the scale says it does not
  have. Converting them to `Typography.h3` (Manrope 700 at 14/20) is a visual change across
  114 files, so it is a design decision, not a cleanup: also ratcheted, and named here so the
  next pass does not rediscover it as new work.

### What was left, and what this pass did

`hand-table-chrome` was at 0, but it only knew four shared keys plus a `<View>` wrapping two
`<Text>`s. Three read-only tables built the same rows under their own names and slipped
through:

| File | Its own chrome | Now |
|---|---|---|
| `features/reports/RawMaterialsReportTab.tsx` | `rmTableHeader`, `rmTh`, `rmSummaryRow`, `rmBatchRow` (19 uses, two tables) | `TableHeader banded` + `DetailRow banded striped`; four keys deleted |
| `screens/integrated/RouteScreen_salescrm.tsx` | `tableHeader`, `th`, `tableRow` (commission report) | `TableHeader banded` + `DetailRow banded striped`; three keys deleted |
| `features/manufacturing/components/MRPPlanTab.tsx` | `tableHeader`, `th`, `tableRow` passed as props to `TableHeader` and used on its rows | `TableHeader banded` + `DetailRow banded striped`; three keys deleted |

Three props carry the whole rhythm, so the next report does not re-decide it:

- `DetailRow striped` — the zebra. It was the same decision made three times with two
  different colours, and the two that used `colors.bg.secondary` were invisible in the light
  palette, where `bg.secondary` and `bg.card` are both `#FFFFFF`. One tint, `bg.primary`,
  decided in `DetailTable.tsx`.
- `DetailRow banded` — rounded, padded, no rule, for a table that sits inside a card.
- `TableHeader banded` — the matching column band.

The expiry wash on the batch register (`withAlpha(colors.danger, 0.03)` per row) became a
one-pixel border, the same signal as the low-stock row beside it. `tinted-surface` was at 0
and stays there: a state is a pill, an icon or a border.

### What was deliberately not done

- **`admin-crm/scripts/ui-conformance.cjs` is on the forbidden list.** The hole that let
  `rmTh`/`rmTd`/`th`/`td` through is closed in `admin-crm/tests/uiConformance.test.cjs`
  instead: a local cell name fails unless it is handed to a shared primitive as a prop. The
  gate is stronger, and no task can weaken the script to pass itself.
- **`docs/UI_STANDARDS.md` is on the forbidden list too**, so the vocabulary is recorded here
  and in the components' own docstrings.
- **The sale and purchase invoice line editors stay separate.** They share the arithmetic
  (`utils/invoiceMath.ts`, `invoiceLineModel.ts`) and the totals (`InvoiceTotals`), and they
  differ where it counts: the sale row searches warehouse stock and carries MRP/discount, the
  purchase row carries batch number and expiry against a material master. A shared editor
  would need a prop for every difference, which is the definition of the duplication it
  claims to remove.
- **Seventy-eight per-dialog footers are not one shell yet.** `ModalFormDialog` covers 24
  screens; the rest pass their own `footer`, which is one element, not an anatomy.

### Verified

| Check | Result |
|---|---|
| `node scripts/test-frontend.cjs` in `admin-crm` | 603 tests pass |
| `npx jest` in `server` | 439 suites, 2,887 tests pass |
| `npx tsc --noEmit` | clean |
| `node scripts/ui-conformance.cjs` | every rule 0, including `hand-table-chrome`, `tinted-surface`, `row-density-drift` |
| `node --test tests/uiConformance.test.cjs` | 38 pass, 7 new: the local-cell heuristic, the whole-tree scan, the banded/zebra adoption, the `fontVariant` rule, the zebra scan, and the two ratchets |
| `npx eslint .` | clean |

### Each bullet, and the check that holds it

The plan's list read as intent. Every line below now fails the client suite on the commit that
breaks it — the rule name is where to look, and all of them are in
`admin-crm/tests/uiConformance.test.cjs` or `admin-crm/scripts/ui-conformance.cjs`.

| Bullet | Check | Measured |
|---|---|---|
| One table, two densities | `hand-table-chrome` + the local-cell scan + `row-density-drift` | 0 |
| A state is a pill, an icon or a border | `tinted-surface`, `second-accent`, `accent-bar` | 0 (`purple` in the marketing chart is the recorded exception) |
| Figures align: `Money`, tabular, right edge | `hand-money-node`, `money-in-jsx`, `money-column-not-right`, plus the `fontVariant` rule | 0; `fontVariant` is written only in `constants/theme.ts` |
| One zebra tent | `DetailRow.striped` and the zebra scan | 0 by hand |
| One header anatomy | `hand-table-chrome`, the banded adoption test | 0 |
| Two weights | `heavy-weight`, `font-weight-literal`, the scale test | 0 declared roles outside the scale; 389 inline third weights ratcheted |
| Motion with one vocabulary | `motion-without-reduced-motion` | 0 |
| Colour survives theming | `direct-palette`, `alpha-concat`, `hard-coded-colour` | 0 |
| One name per style body | the duplicate-body ratchet | 406 families / 1,973 entries, may only fall |

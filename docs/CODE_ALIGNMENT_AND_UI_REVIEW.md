# Code alignment and UI review

Audit of where the client and server disagree with each other, and of the UI work
needed to make the product feel current. Each row says what is wrong, what was
done on branch `project/production-readiness`, and what is still open.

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
| 8 | 1,575 explicit `any` in the client, 210 of them `Promise<any>` returns across `utils/api/domains/*`. | Partly fixed: inventory and approvals now return named types (`StockReceiptInput`, `StockAdjustmentInput`, `InventoryReconciliationReport`), which let the reconciliation screen drop its private copy of the report shape. `tests/apiTypingRatchet.test.cjs` caps the remaining count at 204 so it can only fall. |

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
| Public by design | `routes/public/*`, `routes/portal/*`, `GET /system/settings/public`, `GET /system/openapi.json` | Batch/pack QR verification, customer portal (portal session auth), and the public product catalogue. |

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
| 1 | Permission keys are untyped strings on both sides. The client's `can(perm: string)` accepts any string, and nothing checks that a route's `authorize(...)` argument exists. A typo fails closed, so a screen or an endpoint disappears silently and only an admin (`*`) notices nothing. 62 of the 111 catalogue permissions are never referenced by the client, so nobody can tell a server-only permission from a forgotten one. | `admin-crm/utils/permissions.ts:27`, `server/middleware/authorize.js` | Emit a `Permission` union from the server catalogue, type `can(perm: Permission)` and `hasAny(...perms: Permission[])`, and add a test that every `authorize()` literal is in `getAllPermissions()`. The client union can be generated by a small script committed beside the catalogue so the two cannot drift. |
| 2 | The server has no lint gate, so its warnings only grow: 4,804 warnings, 4,627 of them `quotes` (double quotes where the config wants single) and 177 `no-unused-vars`. The client is held to a suppressed baseline; the server is held to nothing. | `npx eslint . --ext .js` in `server/` | `eslint . --fix` for the quote pass (mechanical, no behaviour change), then a `server/__tests__/lintGate.test.js` that pins the remaining count the way `tests/lintGate.test.cjs` pins the frontend. |
| 3 | 82 raw `res.status(500)` responses bypass `sendInternalError`, so those failures never reach the log with a `requestId`. `routes/portal/portal.js` accounts for most of them; a portal failure currently returns a generic message with no trace server-side. | `grep -rc "res.status(500)" server/routes` | Replace each with `sendInternalError(req, res, error, { code })`, keeping the existing user-facing message where tests assert it. |
| 4 | The `screen-too-long` gate is set at 1,000 lines, and ten files now sit just under it: `useMrWorkspace` (921), `app/inventories` (909), `useProductForm` (889), `app/_layout` (885), `app/rbac` (877), `useProfileWorkspace` (876), `app/credit-notes` (828), `AddQuotationModal` (817), `app/salescrm` (796), `CompanySettingsTab` (756). A screen that is 920 lines long is not reviewable, and the gate says nothing about it. | `wc -l` over `app/`, `features/` | Lower the gate to 600 lines with a baseline, then split the files above it into a hook plus sections, the same shape as `useMrWorkspace` -> tabs. |
| 5 | 928 `: any` in the client, concentrated in `ManufacturingModals` (38), `app/inventories` (28), `app/sales-workspace` (27), `ProductFormulationStep` (24) and `useBatchStageActions` (24). The `Promise<any>` ratchet only covers API returns, so screen-level `any` is unguarded. | `grep -rc ": any" app features utils components` | Type the props of each extracted dialog (the stage dialog now does), then add a per-file ratchet for screen-level `any` alongside the existing API ratchet. |
| 6 | 68 screens render rows inside a `ScrollView`; 4 use `FlatList`. For the long ledgers (invoices, stock movements, audit) that means every row mounts. | `grep -rl "<ScrollView"` vs `grep -rl "<FlatList"` | Only the unbounded lists: swap to `FlatList` where the row count is data-driven, keep `ScrollView` for forms. |

### UI: what still reads as dated, with counts

The visual system is already restrained (one accent, warm neutrals, no hex
literals, `off-scale-spacing` at 0). What remains is four specific patterns,
each measurable and each removable without touching behaviour:

| Pattern | Count | Where | Replacement |
|---|---|---|---|
| Coloured left accent bars on cards (`borderLeftWidth: 3-5`) | 15 in 12 files | `app/salescrm` (344, 409), `app/queries` (200, 358), `app/pricing` (366, 474), `app/ageing` (297), `app/orders` (391, 697), `app/inventorydispatch` (344), `ManufacturingUnitsTab` (37), `ProductionSchedulerTab` (38), `useProfileWorkspace` (765), `components/Sidebar` (185, 212) | The status pill or the row's own `StatusPill` already carries the colour. Drop the bar, keep the pill. Add an `accent-bar` conformance rule so it cannot return. |
| `fontWeight: '700'` and above | 31 | `app/mr/visits` (5), `app/mr` (4), `app/mr/doctors/[id]` (4), `app/factory/batch/[id]` (4), `app/accounts` (3) | Hierarchy from size and colour: 500 for values, 600 for headings. Reserve 700 for the single page title. |
| Off-scale `borderRadius` literals | 4 (`borderRadius: 4`) plus 13 distinct radius values overall | scattered style files | Use `Radius` tokens only; add a `radius-token` rule. Circle radii (50/70/130/160/9999) are legitimate avatar and badge shapes and should be exempt by name. |
| Inline style objects | 794 in 90 files | heaviest: `app/audit` (24), `app/rbac` (23) | Continue batch A of the roadmap, file by file, with the existing ratchet. |

Two structural items belong to the same push:

- The two invoice modals are still 703 (sale) and 666 (purchase) lines with
  roughly 220 identical lines of line-editor layout. The maths is shared
  (`utils/invoiceMath.ts`, `components/InvoiceTotals.tsx`); the rows are not.
  A shared line editor is the last duplication that a reviewer has to read
  twice.
- Loading states are skeletons already: 37 screens render `WorkspaceLoading`,
  which draws a card of `Skeleton` bars. What was missing is the *shape*: a card
  of bars does not match a five-column table, so the table still appeared in one
  jump. `TableSkeleton` takes a row and column count; the audit log and GST
  returns now use it, the other `DataTable` screens (`ageing`) still show the
  generic card.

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
| 19 | Dashboard widgets `PipelineChart`, `ActivityFeed` and `RadialOverviewChart` are exported but rendered nowhere, and the dashboard still fetches activities into state it never shows. Two tests passed only because the route imported them. | Flagged, not decided: either the overview shows them again or the fetch, the state and the components go. The tests now assert the component layer exports them instead of asserting a dead import. |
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
   The remaining work is `ageing` plus the card lists, where the row height is
   known and the generic card still jumps.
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

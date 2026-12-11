# Code and UI analysis (December 2026)

Measured against the current `project/production-readiness` tree. Every number below came from the
repository itself: `admin-crm/scripts/ui-conformance.cjs`, `tests/apiTypingRatchet.test.cjs`,
`server/server.js` route mounts, and greps over `admin-crm/app`, `admin-crm/utils/api` and
`server/routes`.

## 1. What is already aligned

Keep these. They are the reason the gaps below are fixable at all.

| Area | Evidence |
|---|---|
| Client to server paths | 100 mounted API bases; every path the client calls is mounted. Zero dead client calls. |
| UI conformance | 14 of 16 rules at zero: no raw `<Modal>`, no raw `TextInput`, no hand-built labels, no `alert()` or `Alert.alert`, no direct `fetch`, no hard-coded colour outside print and vendor chrome, no stray `console.log`, no unlabelled icon control, no hand-built tabs, badges or add buttons. |
| Server validation | 83 of 101 route files carry a zod schema. |
| Server authorisation | Every non-public router sits behind `authenticateJWT`; public routers are tenant-scoped and signed. |
| Server tests | 271 suites; 1468 tests pass, none blocked. |
| Tenant isolation | `tenantPlugin` on 103 of 109 models (the six exceptions are identity and bootstrap models); `authenticateJWT` wraps each request in `runWithTenant`, so finds, updates, upserts, bulk writes and aggregates are all firm-scoped. |
| Design tokens | Warm neutral canvas `#FAF9F7`, one accent `#A33D2E`, Manrope/Inter, tabular numerals, single shadow vocabulary, `Motion` 160/240ms. |
| Money on screen | No ad-hoc `toLocale*` calls; `invoiceMath` and `invoiceLineModel` are shared and tested. |

## 2. Missing or misaligned code, worst first

### 2.1 Ninety-three non-route files were registered as screens (fixed)

expo-router turns every file under `app/` into a route, so `/inventories/modals/AdjustStockModal` was a real
URL that rendered a modal with no shell, no provider and no permission gate. `app/` also held 21 helper
modules and five tab components, which have no default export at all.

The count was larger than the 59 components I first measured: 65 files under `components/`, `modals/`,
`tabs/` and `hooks/`, 21 helper modules, and seven standalone component files.

They now live in `features/<domain>/`, which mirrors the old layout, so the relative imports inside the
moved files were unchanged and only the importers needed rewriting. `app/` holds 45 screens and their
layouts. Conformance scanning, the accessibility helpers and the affected tests cover both trees.

### 2.2 The most important write path had no HTTP test (fixed)

No test file referenced `/api/invoices`. Every sibling write path had one: `/api/payments` (8 files),
`/api/purchase-orders` (11), `/api/sales-returns` (4), `/api/inventory-entries` (4), `/api/orders` (3),
`/api/customers` (3), `/api/challans` (1), `/api/dispatches` (2).

That route posts stock, writes the ledger, books vendor and customer liability and computes GST, so it
was the highest-consequence untested code in the repository. `__tests__/invoicePosting.test.js` now
covers thirteen cases against a real replica set: draft creation without stock movement, per-firm
document series, duplicate-number rules per supplier, stock plus ledger plus batch entry on
finalization, double-finalize rejection, the missing-warehouse block, raw material lines, cross-firm
read and finalize denial, permission denial, the retired direct sale route, sale finalization without a
challan, and sale finalization booking the receivable without moving stock.

Still without an HTTP-level test: `/api/parties`, `/api/logistics`, `/api/general-expenses`,
`/api/eway-bills`, `/api/debit-notes`, `/api/tds`, `/api/samples`, `/api/campaigns`,
`/api/loyalty-schemes`, `/api/recurring-invoices`, `/api/sales-intelligence`,
`/api/sample-conversions`, `/api/mr-governance`, `/api/analytics/custom-reports`,
`/api/analytics/digests`, `/api/whatsapp-campaigns`, `/api/drip-campaigns`, `/api/social`,
`/api/tally`, `/api/drug-licenses`, `/api/manufacturing-units`, `/api/contacts`, `/api/trace`.

### 2.3 Thirty-four mounted endpoints the admin client never names

Every path the client calls exists. The reverse does not hold: 34 of the 100 mounted bases are never
named in `admin-crm`. That is a review queue, not a delete list — four different situations look
identical from the mount table:

| Group | Endpoints | Status |
|---|---|---|
| Other clients | `/portal`, `/portal/auth`, `/public/products`, `/public/orders`, `/public/queries`, `/orders/public`, `/logistics`, `/docs` | Correct. Customer portal, storefront, public verification, Swagger. |
| Machine-facing | `/system/idempotency-reconciliation`, `/workspace/reminder-deliveries`, `/finance/export/tally` | Correct. Cron and export jobs have no screen. |
| Reached indirectly | `/manufacturing/coa` | The client gets `coaData` inside the batch payload; `CoAModal` never calls the route. Verified. |
| Unresolved | `/stocktakes`, `/debit-notes`, `/general-expenses`, `/eway-bills`, `/production-plans`, `/loyalty-schemes`, `/recurring-invoices`, `/mr-incentives`, `/analytics/custom-reports`, `/analytics/digests`, `/tally`, `/finance/reports`, `/inventory/compliance`, `/manufacturing/line-clearances`, `/manufacturing/quality-audits`, `/manufacturing/training-records`, `/manufacturing/batch-trace`, `/retention-samples`, `/drug-licenses`, `/whatsapp-campaigns`, `/drip-campaigns`, `/sample-conversions` | Needs a decision per row: build the screen, document the indirect path like CoA, or delete the route. |

A route with no reachable screen is still cost: migrations, tenant scoping, tests, audit logging and
permission entries for a feature nobody can open.

### 2.4 Two thirds of the API surface is untyped

204 of ~343 exported API functions return `Promise<any>` (60%). The ratchet test holds the line at 204,
so the debt cannot grow but is not being repaid. Around it: 955 `: any` annotations in
`app/`, `utils/`, `components/`, and 271 `catch (e: any)` handlers that discard the error shape.

Type one domain per change (start with `sales.ts`, 40 functions), lower the ratchet, repeat.

### 2.5 The two invoice forms duplicate their header

`app/invoices/sale/modals/AddInvoiceModal.tsx` (1034 lines) and the purchase twin (1121 lines) share
19% of their text but 15 of 27 state fields: `date`, `dueDate`, `ewayBillNo`, `invoiceNo`,
`transport`, `vehicleNo`, `warehouseId`, `warehouses`, `paymentTermsDays`, `overridePaymentTerms`,
`showTermsDropdown`, `showWarehouseDropdown`, `status`, `products`, `internalFreightExpense` — plus the
same customer lookup, warehouse inventory load and totals wiring.

The line-item editors genuinely differ (table rows versus cards). The header does not. Extract
`useInvoiceHeader` and a `InvoiceHeaderFields` component, keep the two line editors.

### 2.6 Eleven files are too large to change safely

| Lines | File |
|---|---|
| 1182 | `app/medicalreps/index.tsx` |
| 1179 | `app/inventories/index.tsx` |
| 1123 | `app/doctors.tsx` |
| 1121 | `app/invoices/purchase/modals/AddInvoiceModal.tsx` |
| 1120 | `app/campaigns.tsx` |
| 1067 | `app/payments.tsx` |
| 1066 | `app/reports/index.tsx` |
| 1034 | `app/invoices/sale/modals/AddInvoiceModal.tsx` |
| 1033 | `app/profile/index.tsx` |
| 1032 | `app/products/modals/AddEditProductModal.tsx` |
| 885 | `app/_layout.tsx` |

The conformance rule `screen-too-long` now fires above 1000 lines, so those ten files are recorded in the
baseline and the number can only fall. Split one per change, starting with `medicalreps`, `inventories`
and `doctors`.

### 2.7 Spacing was the one design rule the app ignored (fixed)

`off-scale-spacing` counted 1159 literal padding, margin and gap values across 94 files against a scale of
4/8/16/28/40. Five values accounted for 91% of them: `12` (470 uses), `10` (392), `14` (113), `20` (51),
`24` (23). The app had not drifted at random; it had converged on a finer scale than the tokens offered,
and the rule was measuring that gap rather than any sloppiness.

The ladder now steps by 2 below `md` and adds 20/24/32 plus 60/80 for page breathing room, with the
existing keys keeping their values so nothing moved. Every literal became a token, strays within 2px of a
step were snapped to it, and the rule reads zero. It also stops counting `px` lengths inside print CSS,
which were never spacing.

Typography, by contrast, was already disciplined: only six `fontSize` literals sat outside `Typography`. So the
### 2.8 Shared primitives are adopted unevenly

Across 44 screens:

| Primitive | Screens using it |
|---|---|
| `EmptyState` | 31 |
| `WorkspaceLoading` | 23 |
| `WorkspaceError` | 22 |
| `ListToolbar` | 20 |
| `DataTable` | 12 |
| `PageHeader` | 9 |
| `InfiniteScrollList` | 3 |

Every gap is a screen that hand-built its own header, toolbar or empty state — the direct source of
2.7. Two screens out of three also render no error state, so a failed request shows a blank list.

### 2.9 Printed documents format money differently from the screens

`formatMoney` groups digits (`12,345.50`). Printed output bypasses it with raw `toFixed(2)`:
`app/quotations/printQuotation.ts` (32 calls), `app/reports/index.tsx` (19), `app/credit-notes.tsx` (9),
`app/medicalreps/tabs/MrAttendanceTab.tsx` (5), `app/manufacturing/components/ManufacturingModals.tsx`
(5), `app/reports/RawMaterialsReportTab.tsx` (4), `app/ageing.tsx` (4). The same amount reads
`₹12345.50` on paper and `₹12,345.50` on screen.

Of the 135 `toFixed(` calls in `app/`, only 15 are computational rounding; the rest render money.
Route them through `formatMoney` / `formatNumber` so the printed quotation, credit note and report
match what the operator just approved.

### 2.10 Integration tests could not run in this environment (fixed)

38 tests in 9 suites failed before any assertion: `MongoMemoryReplSet.create()` threw
`MongoServerSelectionError: Missing required sub-document 'driver' in the client metadata document`.
Affected: `challanConcurrency`, `materialDispensingPersistence.integration`,
`productionPlanReservationLifecycle.integration`, `productionReceiptTransaction.integration`,
`manufacturingUnitSetup.integration`, `mrAuditHistory`, `mrFootprints`, `mrSamplingEnhancements`,
`mrJourneyPlanScorecard`.

The cause was dependency-level: `mongodb-memory-server` 11.4.0 with an override pinning its bundled
driver to `mongodb@7.8.0`, whose handshake both cached mongod binaries (7.0.14 and 8.2.6) rejected.
Upgrading to `mongodb-memory-server` 12.0.0 and deleting the override fixed it; all nine suites pass.
The lesson is that the override was silently trading a version pin for a test harness that could not
connect, which is worse than either version being wrong.

### 2.11 Documentation has drifted into competing plans

28 files in `docs/`, with three overlapping roadmaps (`PROJECT_DELIVERY_ROADMAP`,
`PRODUCTION_READINESS_ROADMAP` plus its phase plan, `UI_MINIMALISATION_ROADMAP` plus its acceptance
checklist and screen inventory) and two audits that partly contradict them
(`PROJECT_GAP_ANALYSIS`, `CODE_ALIGNMENT_AND_UI_REVIEW`). Collapse to one roadmap per workstream and
delete the superseded ones; the code is the source of truth for what is done.

## 3. Making the UI modern and minimal

The system is already modern-minimal. Warm off-white canvas, one accent, no card shadows, 1px warm
borders, Manrope headings over Inter body, tabular numerals in every table. What reads as "not modern"
is that 60% of screens bypass it. The work is adoption plus a small number of new shared patterns —
not a redesign.

Ordered by visual return per unit of risk.

### 3.1 Enforce one spacing rhythm (highest return)

The 1159 violations are not random. Five values account for 91% of them:

| Value | Uses |
|---|---|
| 12 | 470 |
| 10 | 392 |
| 14 | 113 |
| 20 | 51 |
| 24 | 23 |

The cause is the scale itself: `Spacing` is 4/8/16/28/40, with no 12. But 12px is the correct dense
padding for a table toolbar or a card inset, so every author reached for it and the rule recorded a
violation. The scale is too coarse, not the authors wrong.

1. Add 12, 24 and 32 to `Spacing` under new keys. That alone resolves 501 of the 1159 with no call-site
   change, because those values were already correct. Do not renumber `md` — `Spacing.md` is used 541
   times and a renumber would shift every screen at once with no review trail.
2. Codemod the rest, which is 658 sites and entirely mechanical: `10 → 12` (392), `14 → 16` (113),
   `20 → 24` (51), `7 → 8` and `9 → 8` (50), `11 → 12` (11), `18 → 16` (10). Nothing moves by more than
   4px, so no layout needs rework.
3. Hand pass over the 12 screens with the most violations (`campaigns` 60, `RawMaterialModal` 54,
   `contacts` 35, `payments` 35, `gst-returns` 33, `rbac` 30, `sales-workspace` 30,
   `CompanySettingsTab` 27, `inventorydispatch` 26, `CustomerDetailModal` 25, `salescrm` 25,
   `FullMrAnalyticsTab` 22) for the cases where the number carried meaning.

Then ratchet the allowance file so it can only shrink. Result: every card, section and gutter sits on
one grid — what "clean" actually looks like at this density.

### 3.2 Finish the page chrome on all 44 screens

One `PageHeader`, one `ListToolbar` (search left, filters middle, single primary action right), one
`WorkspaceTabs` row, `EmptyState` / `WorkspaceError` / `WorkspaceLoading` for the three states. 24
screens still lack `ListToolbar`, 35 lack `PageHeader`, 22 render no error state. This removes the
bespoke headers, ad-hoc filter rows and blank failure screens in one sweep, and it is the change users
notice first.

### 3.3 Delete inline style objects

3038 `style={{ ... }}` props across `app/`. They defeat memoisation and hide the spacing audit. The
pattern already exists in the codebase (`useStyles(createStyles)` in the invoice modals). Convert per
screen while doing 3.1, worst first: `BMRReportModal` 143, `StockTraceModal` 121, `RawMaterialModal` 89,
`payments` 88, `BatchProductionsTab` 88, `CompanySettingsTab` 83.

### 3.4 One table grammar, then delete the duplicate card views

`DataTable` is used on 12 of 44 screens. Adopt it for the rest of the list screens with a fixed row
grammar: 44px rows, single-line cells, `NumericText` for money and counts, decision columns first and
supporting detail marked `priority: 'secondary'` (already the convention after the tablet pass). Where a
screen renders both a card grid and a table for the same records, drop the card grid.

### 3.5 Two weights, three sizes, no decoration

Headings 700 Manrope (`h1`/`h2`/`h3`), body 500 Inter, section labels `eyebrow`. Remove letter-spacing
tweaks outside the tokens and any `fontWeight` outside 500/600/700. Numerals stay tabular. This is what
separates "minimal" from "plain" — a strict type hierarchy with generous spacing.

### 3.6 Motion only where it explains something

`Motion.fast` 160ms for state changes (hover, press, tab underline), `Motion.base` 240ms for surfaces
entering (drawer, modal, workspace switch). Nothing else animates; the shimmer stays for table
skeletons only. No decorative transitions on cards.

### 3.7 Accessibility as part of the visual language

Enforced by conformance rules: visible labels, `accessibilityLabel` on icon controls. Convention rather
than rule: 44px control height, which `WorkspaceButton` and `ListToolbar` follow but bespoke buttons do
not. Remaining: `FormField` on the long batch and product forms (the invoice forms are done), a visible
focus ring on every interactive element, and error text tied to its field instead of a toast.

## 4. Suggested sequence

| # | Work | Why first | Effort |
|---|---|---|---|
| 1 | ~~Move the non-route files out of `app/`~~ (done) | Removes ghost routes and unblocks clean screen counting | 1 day, mechanical |
| 2 | ~~`POST /api/invoices` HTTP tests~~ (done) | Highest-consequence untested path | 1–2 days |
| 3 | ~~Route printed money through `formatMoney`~~ (done) | Smallest fix with a user-visible defect | Half day |
| 4 | ~~Align `mongodb-memory-server`~~ (done) | Nine suites are unverified locally | Half day |
| 5 | ~~Extend the spacing scale, codemod, hand pass~~ (done) | Largest visible improvement | 3–4 days |
| 6 | `PageHeader` / `ListToolbar` / state coverage to 44/44 | Removes bespoke chrome | 4–5 days |
| 7 | Typed `sales` domain, ratchet 204 → ~160 | Error handling stops being `any` | 2–3 days |
| 8 | Extract the invoice header hook | Kills 15 duplicated state fields | 1–2 days |
| 9 | Decide each unbuilt feature: screen or delete | Stops paying for dead surface | product call |
| 10 | Collapse the competing docs | One roadmap per workstream | Half day |

## 5. Changes made after the first draft

| Change | Effect |
|---|---|
| Upgraded `mongodb-memory-server` to 12.0.0 and removed the `mongodb@7.8.0` override | 38 previously blocked tests now run. The full suite is 271 suites and 1468 tests, all passing. |
| Added `__tests__/invoicePosting.test.js` | Thirteen HTTP cases over the stock, ledger, liability and numbering behaviour of the invoice path. |
| Fixed upsert ownership in `utils/tenantPlugin.js` | Document counters upserted a row with no `firmId`, because MongoDB does not copy filter equality into the inserted document when the filter is wrapped in `$and`. Every firm therefore restarted at `000001` and the second document of the same type hit the per-firm unique index. Upserts now stamp `$setOnInsert.firmId`; the regression is covered in `tenantIsolation`. |
| Moved 93 non-route files into `features/` | `app/` now holds only the 45 screens and their layouts. Ghost URLs are gone. |
| Extended the `Spacing` ladder and converted 1159 literals | `off-scale-spacing` is zero, and the rule no longer counts print CSS. |
| Lowered `screen-too-long` to 1000 lines | Ten screens are recorded in the baseline, so the count can only fall. |
| Grouped printed money through `formatMoney` | Paper and screen now agree on `12,345.50`. A test fails if `toFixed(2)` returns to those files. |

A correction to an earlier reading of this repository: multi-firm isolation is implemented, not
cosmetic. Only six models sit outside `tenantPlugin`, and all six are identity or bootstrap records
(`Firm`, `User`, `UserFirm`, `RefreshSession`, `Otp`, `Job`). The `firmId` columns that appear in only
28 model files are the ones declared explicitly in the schema; the plugin adds the path to the rest, so
a raw grep understates coverage badly.

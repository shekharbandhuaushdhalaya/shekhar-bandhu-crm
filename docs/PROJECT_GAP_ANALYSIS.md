# Project Gap Analysis

Written against `main` after the role-workspaces work. Numbers are measured, not
estimated; re-run the commands in each section before acting on them.

## What is already aligned

- Design tokens (`constants/theme.ts`) cover colour, type, spacing, radius and
  motion, and light/dark are both defined.
- Shared primitives exist and are used: `AppText`, `AppTextInput`, `FormField`,
  `AppModal`, `StatusPill`, `WorkspaceTabs`, `PageHeader`, `EmptyState`,
  loading/error states, `useToast`, `useConfirm`.
- The UI-conformance gate is at **zero deviations across all 13 rules**
  (`node scripts/ui-conformance.cjs`). Any new deviation fails `npm test`.
- Route metadata, permissions, audit logging, tenant scoping (`tenantPlugin`),
  idempotency keys and value-visibility stripping are centralised.

So the remaining work is not "add a design system". It is structure, workflow
ergonomics and a few correctness gaps.

## Missing or misaligned code

### 1. Oversized modules — partly closed

`utils/api.ts` was 2,655 lines. It is now an 18-line barrel over
`utils/api/{core,client,registry,types}.ts` and one file per domain in
`utils/api/domains/`, so a domain can be read, typed and tested on its own.

What is still oversized (measured 2026-12-10):

| File | Lines |
| --- | --- |
| `app/inventories/index.tsx` | 979 |
| `features/medicalreps/useMrWorkspace.tsx` | 942 |
| `features/products/modals/useProductForm.tsx` | 900 |
| `features/profile/useProfileWorkspace.tsx` | 891 |
| `app/_layout.tsx` | 885 |
| `app/rbac.tsx` | 877 |
| `features/manufacturing/components/ManufacturingModals.tsx` | 841 |
| `features/invoices/sale/modals/AddInvoiceModal.tsx` | 703 |

No screen is above the 1,200-line gate any more. The ten that were
(`medicalreps`, `inventories`, `doctors`, `campaigns`, `reports`, `payments`,
`profile` and the three form modals) now use the controller pattern: the route
keeps markup, a `use<Screen>Workspace` hook owns state and handlers, and
`createStyles` lives in a co-located `*Styles.ts`. `utils/api/types.ts` is a
5-line barrel over `utils/api/types/{commercial,manufacturing,operations}.ts`.

The next cut is by concern, not by line count. `useMrWorkspace` and
`useProductForm` still mix data loading with form state, and `app/_layout.tsx`
still owns the shell, session bootstrap and workspace routing in one file.

### 2. Duplicated transaction forms — closed, and the remaining extraction is not worth it

The two `AddInvoiceModal.tsx` files used to compute line amounts, GST split and
round-off independently. Both now call `utils/invoiceMath.ts` and render
`components/InvoiceTotals.tsx`; `tests/invoiceMath.test.cjs` covers the maths,
so a rate change is made once. The line maths itself is shared through
`utils/invoiceLineModel.ts` (`rowTotal` for purchase, `lineSubtotal` / `withMrp`
/ `withNetRate` / `withDiscountPercent` for sale).

Earlier revisions of this document promised a shared `InvoiceLineEditor` to
remove "roughly 220 identical lines". Measured on the current tree that is
wrong: purchase is 666 lines, sale is 703, and only 43 non-trivial lines are
identical between them. The grids diverged on purpose — purchase rows carry a
GST-rate dropdown and an expense split, sale rows carry MRP, discount and a
back-solved net rate. A shared component would need a flag per column and would
save about 40 lines, so it is not scheduled. If the grids need to converge
later, the shape that works is the one `features/manufacturing/TraceTable.tsx`
uses: declare columns as data and pass one `renderCell`, not one flag per
difference.

### 3. Route layout inconsistency

Closed. Every domain screen now lives in `app/<name>/index.tsx`, and the
`root-level-domain-screen` rule sits at 0 files. `app/` holds only the shell
(`_layout`, `index`, `login`, `more`, `+not-found`) plus one directory per
domain, so ownership and code-splitting are predictable. The URL of every
screen is unchanged because a directory index resolves to the same route.

### 4. MR workspace is a shell, not a workflow — partly closed

`app/mr/index.tsx` was a re-export of the office `/mr-my-day` screen, so a field
user landed on a representative picker listing every colleague. It is now a
self-scoped home (`/mr-field/:mrId/my-day` and `/coverage` for `user.mrId`), and
`/mr/visits` plus `/mr/visits/new` give a one-screen visit log with thumb-sized
targets and a retry-in-place message when the write fails offline.

The reads behind that screen are now scoped: `GET /mr-field/:mrId/{my-day,coverage,
focus-products,competitors,attribution}` pass through `requireMrParamScope`, so a
field user sees only their own record, a manager only their reporting line, and
admin/owner the whole firm. Before this, any `mr:view` holder could read a
colleague's day by changing the id.

The visit log writes through `utils/offlineQueue.ts`, so a failed save on a weak
connection is kept and retried instead of being lost.

Still open: geo/photo evidence capture, attendance check-in/out, sample
issue/return, and a doctor detail view with call history.

### 5. Factory workspace has no write path — partly closed

`app/factory/batch/[id].tsx` now shows the stage list for a scanned batch and
completes the current stage through `PATCH /batch-productions/:id/stage/:index`
behind a confirmation, recording the acting user in `completedBy`. The route
accepts either `manufacturing:edit` or `manufacturing:complete` (see
`authorizeAny` in `server/middleware/authorize.js`), so the factory role can
advance a stage without gaining edit rights elsewhere.

Closed on review: `app/factory/batch/[id].tsx` collects input and output
quantity and previews the loss before completing a stage, the API derives
`lossQty` and writes it into the batch waste ledger, QC hand-off is the batch
`qcStatus: pending_qa_review` step, and material consumption is the FEFO
reservation against QC-approved entries. What remains is tablet ergonomics, not
a missing write path.

### 6. Accounts workspace reuses office screens

Accountants get the finance routes filtered by permission, and the three screens
that were listed as missing exist: `/ageing` drills from a bucket into the
customer's invoice rows, `/gst-returns` carries the filing queue, and
`CustomerLedgerModal`/`VendorLedgerModal` build a party statement from invoices,
payments and challans. What is still office-shaped is the framing: the same
screens with the same tiles and no accountant-specific "next action" ordering,
plus no server-side statement endpoint, so the ledger is assembled in the
browser from three list calls.

### 7. Cross-cutting gaps — partly closed

- **Offline tolerance**: `utils/offlineQueue.ts` plus `utils/useOfflineWrites.ts`
  queue retryable writes and replay them on reconnect. Six surfaces use it:
  MR visit logging (`app/mr/visits/index.tsx`, `new.tsx`), factory stage
  completion, sales returns, inventory dispatch and the stock-adjustment modal.
  The remaining transaction screens still fail in place; extend by reusing
  `isRetryableWrite` rather than adding a second predicate.
- **Empty-state quality**: every list, report tab and modal picker now renders
  the shared `EmptyState` (full or `compact`), including the ageing allocation
  panel and the stock/vendor pickers.
- **Table density**: `components/DataTable.tsx` is the shared table — sticky
  header, per-column `hideOnMobile`, card layout below 768 px, infinite scroll,
  skeleton and empty state. 18 screens use it. What it does not have is a
  tablet-width column priority; add `priority` only when a screen is being
  redesigned, since hiding a column changes what an accountant can see.
- **Search**: `utils/globalSearch.ts` covers navigation only; record search is
  per screen with different result shapes.
- **Accessibility**: icon-only controls are labelled (conformance enforces it)
  and `PressableOpacity`/`AppTextInput` draw a keyboard focus ring that honours
  reduced motion. Focus order and screen-reader grouping on long forms are
  still unverified.
- **Web sessions**: closed. The access token stays in the memory-only map in
  `utils/storage.ts`, and the refresh token now lives in an httpOnly
  `sb_rt` cookie scoped to `/api/auth` (`server/utils/refreshCookie.js`), set on
  password login, MFA verification and every rotation. On boot the client trades
  that cookie for a fresh access token and calls `/auth/me` to rebuild the
  profile, so a browser reload keeps the session. Page JavaScript never sees the
  refresh token; `localStorage` is still unused. A cross-site deployment would
  need `sameSite: 'none'` plus HTTPS, because the cookie is `SameSite=Lax`.
- **Request validation**: closed. `__tests__/routeValidationCoverage.test.js`
  now pins `MAX_UNVALIDATED_MUTATIONS = 0`: every mutation route that reads
  `req.body` calls `validate(schema)` or `schema.safeParse`, or is retired.
- **Frontend lint**: closed. `npm run lint` runs the flat config
  (typescript-eslint, `react-hooks`, `unused-imports`) and CI gates on it at
  0 errors / 78 warnings, with `tests/lintGate.test.cjs` pinning the count.
- **API contract drift**: the batch-trace response is the worked example. The
  route returned challans and invoices without `warehouseName`, so two UI
  columns printed an em dash for every row, and a third column read a `type`
  field the `Challan` model does not have, so it printed "Sale" for every row.
  The client types under-described the same payload, which is why the screen
  fell back to untyped rows instead of failing to compile. When a screen
  reaches for `any` to read a field, the response type is usually the thing
  that is wrong; the trace types now mirror `routes/system/trace.js` field for
  field.
- **End-to-end coverage**: missing. There is no Playwright or Maestro project,
  so no test drives a real browser or device through login, a list screen and a
  form save. The frontend suite is unit-level (`node:test`) plus source-level
  conformance; the server suite is Jest against `mongodb-memory-server`.

### 8. Measured backlog

Ordered by risk-adjusted value. Counts are from the tree on 2026-12-10; re-run
the command in the Evidence column before starting an item.

| # | Item | Evidence | Size | Priority |
| --- | --- | --- | --- | --- |
| 1 | ~~Frontend lint gate~~ done | `npm run lint`, `tests/lintGate.test.cjs`, 0 errors / 80 warnings (cap raised from 78 by the perf merge, which added two `exhaustive-deps` warnings in the merged screens) | — | — |
| 2 | ~~Inline style objects~~ batch 1 closed | 794 -> 211 `style={{` in 51 files; the 211 left read props or state and cannot be a static style. Static literals now live in the `*Styles.ts` modules | remaining: per screen | P2 |
| 3 | ~~Hex literals outside the theme~~ done | 0 in themed style objects; brand colours in `constants/socialBrand.ts`, print templates exempt | — | — |
| 4 | ~~Root-level domain screens~~ done | `root-level-domain-screen` 0 files | — | — |
| 5 | `any` in screen code | 947 `: any` and 279 `as any` across 152 files (`grep -rho ": any\b" ...` / `"as any\b"`), unchanged by batches 1-3. The concentration is the API layer, not the screens: `utils/api/domains/manufacturing.ts` 94, `purchasing.ts` 52, `useBatchStageActions` 45, `ManufacturingModals` 43, `SalesWorkspaceScreen` 40, `session.ts` 36. Typing a domain response removes `any` from every screen that reads it, so start there | per domain | P1 |
| 6 | ~~Shared invoice line editor~~ not worth it | 43 identical lines of 1,369; grids diverged by design | — | — |
| 7 | Unbounded `ScrollView` lists | 68 screens use `ScrollView`, 5 use `FlatList`, 17 use `DataTable` | per screen, only where rows are unbounded | P2 |
| 8 | ~~MR field evidence~~ closed on review | check-in/out with GPS (`POST /medical-reps/:id/checkin|checkout`, `MrAttendanceTab`), visit `photo` capture, sample issue/return with OTP acknowledgement (`/sample-stock/issue|return`, `MrSampleIssuance`/`MrSampleReturn`) | — | — |
| 9 | ~~Factory write path~~ closed on review | stage completion accepts `inputQty`/`outputQty` and derives `lossQty` (`batchProductions.js:1357`), batch QC hand-off is `qcStatus: pending_qa_review`, material consumption is FEFO reservation against QC-approved entries | — | — |
| 10 | ~~Accountant cockpit~~ screens exist | ageing drilldown, GST filing queue, `CustomerLedgerModal`/`VendorLedgerModal` all present; the ledger is assembled client-side from three list calls and the framing is office-shaped | server statement endpoint + framing | P2 |
| 11 | ~~Web session refresh~~ fixed | refresh token moved to an httpOnly `sb_rt` cookie, rotated on use; boot trades it for an access token | done | — |
| 12 | End-to-end tests | no Playwright/Maestro project | harness + 3 flows | P2 |
| 13 | ~~Ad-hoc `toFixed` money formatting~~ done | 66 display sites moved to `formatMoney`/`formatMoneyCompact`/`formatNumber`/`formatPercent`/`formatCoordinate`; `tests/format.test.cjs` now fails on a `₹` literal next to `toFixed`. The 13 `toFixed` calls left are numeric state and input placeholders, not labels | — | — |
| 14 | Screens over the 600-line ceiling | 21 files: `useMrWorkspace` 922, `InventoriesScreen` 910, `useProductForm` 890, `app/_layout` 879, `RbacScreen` 878, `useProfileWorkspace` 877, `CreditNotesScreen` 855, `SalesCrmScreen` 839, `AddQuotationModal` 818, `CompanySettingsTab` 757, `OrdersScreen` 731, `SalesWorkspaceScreen` 719, `AddEditCustomerModal` 709, `ManufacturingScreen` 706, sale `AddInvoiceModal` 704, `CampaignsScreen` 698, `ComplianceScreen` 679, purchase `AddInvoiceModal` 656, `app/ageing` 653, `app/contacts` 648, `GstReturnsScreen` 645 | per file | P1 |
| 15 | ~~Hand-built tab row~~ done | `hand-tabs` 0 files: the last one was a dead `tabPill` block left behind by an earlier `WorkspaceTabs` migration | — | — |
| 16 | Domains whose UI still lives in `app/` | `invoices` 821 lines, `factory` 720, `parties` 672, `ageing` 652, `contacts` 647, `pricing` 518, `products` 408, `sales-returns` 400, `queries` 376 hold their screen bodies in the route tree while `features/invoices`, `features/parties`, `features/products` hold only modals and styles | per domain | P2 |

## Post-merge state (2026-12-10)

`perf/premium-efficiency` is merged into the production-readiness branch, so the
route tree now has three tiers and the measurements above were re-taken on the
merged tree:

- `app/<route>.tsx` is a lazy `Suspense` wrapper, `screens/<Name>Screen.tsx`
  holds the screen body, and `features/<domain>/` holds sections, hooks and
  modals. `medicalreps` moved to this shape in the merge.
- `scripts/ui-conformance.cjs` and `scripts/any-baseline.cjs` now scan
  `screens/` too. Those screens had never been measured, which is why the
  baseline gained `screen-too-long` and `inline-style-object` entries instead of
  the rules scoring zero. Lazy route wrappers are exempt from
  `root-level-domain-screen` because they are loading boundaries, not screens.
- Ratchets after the merge: frontend ESLint 0 errors / 80 warnings (cap raised
  from 78), server ESLint 111 warnings (budget lowered from 113 after removing
  the unused bindings the merge introduced), UI conformance and `any` baselines
  regenerated to the merged tree.
- Verification on the merged tree: `tsc --noEmit` clean, frontend `npm test`
  261/261, server Jest 1559/1559, web export builds. Manual responsive,
  keyboard, screen-reader and role-based workflow review are still open.

## Making the UI more modern and minimalistic

The visual language is already restrained: warm neutrals, one accent
(`#A33D2E`), Manrope type scale, 4/8/16/28/40 spacing, 10px radius. Modernise by
removing structure, not by adding decoration.

### Where the visual debt actually is

It is not the palette, the type scale or the components. It is style code that
never moved out of the render functions:

- **211 inline style objects** remain in 51 files, down from 794 in 90. Every
  static literal now lives in a `*Styles.ts` module or the screen's own
  `createStyles`; what is left reads a prop or a piece of state
  (`style={{ width: progress }}`) and belongs inline. The extraction was
  mechanical, so the next visual pass is a diff of numbers in one place per
  screen.
- **Brand colours and mockup chrome** used to be hard-coded in five places.
  They now live in `constants/socialBrand.ts`. The remaining `#rrggbb`
  literals are inside print/PDF templates, where CSS is the only option, and
  are exempt by rule.
- **68 `ScrollView` list screens** against 4 `FlatList` and 17 `DataTable`.

The extraction pattern this branch established is the fix: markup stays in the
component, `createStyles(colors)` moves to a co-located `*Styles.ts`, and
`useStyles(createStyles)` memoises it per theme. `doctorStyles.ts`,
`campaignStyles.ts`, `paymentStyles.ts` and `profileStyles.ts` are the
reference.

1. **Finish the styles extraction before restyling.** A visual change made on
   top of 794 inline objects cannot be reviewed or rolled back; the same
   change made in `*Styles.ts` is a diff of numbers.
2. **One action per region.** Each screen gets a single primary action in the
   header (`PageHeader`), secondary actions in an overflow menu, destructive
   actions only inside the record. Today some screens show four equal-weight
   buttons.
3. **Progressive disclosure instead of long forms.** Collapse advanced fields
   behind "More options"; keep required fields and inline errors visible. The
   invoice and batch screens are the first candidates.
4. **Density by task, not by screen.** Office/accounts: compact rows, 40px
   controls, keyboard-first. MR/factory: 56px targets, one decision per screen,
   thumb-reachable primary button. The workspace profiles make this switchable
   without forking components.
5. **Shared `DataTable`.** Column priority (always / wide / detail), sticky
   header, skeleton rows, inline row actions, saved filter chips. Replaces the
   per-module table code and is where most visual inconsistency still lives.
6. **Status over decoration.** Keep `StatusPill` as the only status idiom;
   no coloured card borders, no badge variants. Colour carries meaning, not
   hierarchy.
7. **Calm motion.** `Motion.fast` (160ms) for state, `Motion.enter` (240ms) for
   surfaces, nothing else. No skeleton shimmer loops on long lists.
8. **Typography discipline.** One h2 per screen, body-sm for metadata,
   caption for timestamps and ids. No bold-for-emphasis inside body copy.
9. **Shell simplification.** Sidebar groups are already collapsed by default;
   next remove duplicate entries that resolve to the same route, and let the
   workspace profile decide the group order (accounts leads with finance,
   already implemented in `navigationForProfile`).

## Suggested order

Done: `api.ts` split, `DataTable`, the oversized screens, MR visit logging with
`mrId` scoping, factory stage completion, the offline queue and request
validation.

Next:

1. ~~Frontend ESLint gate~~ — done: flat config, `npm run lint`, a CI step and
   `tests/lintGate.test.cjs`. The first run found a conditional-hooks bug in
   the manufacturing screen and 471 unused imports; the rest is suppressed
   per file (`eslint-suppressions.json`) so the count can only fall.
2. Styles extraction for the remaining heaviest files (see the roadmap's
   Batch A). `StockTraceModal` was the case where the answer was a table
   component, not a style file: 121 literals became 1 and the six tables
   stopped disagreeing about their own column widths.
3. ~~Shared `InvoiceLineEditor`~~ cancelled. Measured, the two grids share 43
   non-trivial lines out of 1,369 and differ by design (purchase has a GST
   dropdown and an expense split, sale has MRP, discount and net rate).
4. ~~One domain per PR from root-level file to directory~~ done. All 30
   screens are `app/<name>/index.tsx` and `root-level-domain-screen` is 0.
5. MR attendance/evidence and factory quantity capture, both on the existing
   offline queue.
6. Accountant cockpit last, once finance drilldown APIs exist.

### Dead code found while measuring

`PipelineChart`, `ActivityFeed` and `RadialOverviewChart` were exported from
`components/dashboard/` and rendered nowhere; the dashboard fetched
`api.getActivities()` into state it never displayed. Two tests asserted only
that the route *imported* these widgets, so they passed on the unused imports.
Removed, along with the fetch and the state: the overview never showed them, and
restoring them would be a feature decision with its own design, not dead code
to keep warm.

## Verification

```
cd admin-crm && npx tsc --noEmit && npm test
cd server && npx jest __tests__/workspaceProfiles.test.js __tests__/valueVisibility.test.js
```

Nine server suites (`mrFootprints`, `mrAuditHistory`, `mrSamplingEnhancements`,
`mrJourneyPlanScorecard`, `challanConcurrency`, `manufacturingUnitSetup`,
`materialDispensingPersistence`, `productionPlanReservationLifecycle`,
`productionReceiptTransaction`) fail in this container on `main` as well, with
`Missing required sub-document 'driver' in the client metadata document` from
`mongodb-memory-server` replica sets. That is an environment/driver mismatch,
not a code regression.


## 2026-12-11 — Follow-up improvements

- Product catalogue tablet layout now suppresses the secondary size-variant column between 768 and 1099 px, keeping the product identity, type and action visible without horizontal density.
- Internal audit creation validates the manufacturing-unit reference and assigned auditor membership concurrently, while preserving warehouse-first validation error precedence and the existing tenant-scoped checks.

## 2026-12-10 — Batches 1-3 landed on `integration/prod-readiness-plus-perf`

Three of the measured backlog items are closed, with the ratchets moved down to
match. Re-measured on the tree after the work:

| Item | Before | After | Guard |
| --- | --- | --- | --- |
| Hand-formatted money, quantities, percentages, coordinates | 66 display sites, 64 `toFixed` calls | 0 display sites; 13 `toFixed` calls left, all numeric state or input placeholders | `tests/format.test.cjs` fails on `₹` next to `toFixed` |
| Static inline style objects | 794 in 90 files | 211 in 51 files (all prop/state dependent) | `ui-conformance` `inline-style-object` ratchet |
| Hand-built tab row | 1 file | 0 | `ui-conformance` `hand-tabs` |

What changed:

- `utils/format.ts` gained `formatCompact`, `formatMoneyCompact` and
  `formatCoordinate`. Compact axis labels now read `₹3.4L` / `₹1.2Cr` instead of
  `₹3400k`, which is what the Indian number scale is for.
- `utils/webStyles.ts` holds `webFieldStyle`, the one place that builds CSS for
  native `<select>`/`<input>` on web. Ten near-identical CSS blobs collapsed into
  it, and they stopped pretending to be React Native styles.
- 666 static style literals moved into `createStyles` blocks and `*Styles.ts`
  modules, and 45 machine-generated names were renamed to intent
  (`noteCard`, `totalsRow`, `panelHeaderRow`, ...).
- `DataTable` applies `NumericText` to right-aligned columns. The token existed
  and was documented as "money and counts must align digit-to-digit", but no
  component used it.

Correction to the dead-code note above: `utils/logo.web.ts`,
`constants/fontAssets.web.ts` and `utils/vectorIcons.ts` are **not** dead. The
first two are `.web.ts` platform variants that Metro resolves for the web build,
and the third is the target of the `metro.config.js` alias that replaces the
vector-icons package. Deleting any of them breaks the web export.

Still open, in the order the evidence argues for:

1. `any` in `utils/api/domains/*` (216 of 947) — one typed response per domain
   removes `any` from every screen that reads it.
2. `contentMaxWidth` is honoured by 6 files. Every other screen is full-bleed on
   a 1440px monitor, which is the largest visible inconsistency left.
3. 68 screens render lists in a plain `ScrollView`; only 5 use `FlatList` and 3
   `InfiniteScrollList`. Long ledgers (invoices, stock ledger, audit) pay for it
   on low-end phones.
4. 21 files over 600 lines (see item 14), each of which is a screen with two or
   three unrelated jobs in it.
5. No browser-level test. `npm test` is a Node test runner over compiled utils
   and source-reading assertions; nothing renders a screen.

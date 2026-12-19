# Premium performance and efficiency roadmap

## Scope and invariants

This programme follows the master execution prompt supplied on 2026-12-11. The target is faster first load, lower client weight, responsive screens and scalable server reads without changing business behaviour, API shapes, permissions, calculations, approvals, maker-checker controls, tenant isolation, AYUSH traceability or QR/market-release gates.

Working branch: perf/premium-efficiency
Base: main at 45f288ad456601543de8a036359863f027f5c667
Merging: prohibited by the execution prompt. Only a draft PR is permitted until the owner explicitly authorises a merge.
Dependencies: no new runtime or development dependencies are planned.

## Batch 0 — Baseline, tooling and measurement

### Verified baseline from main

| Area | Current evidence |
|---|---|
| Main head | 45f288ad456601543de8a036359863f027f5c667 |
| Active branches / PRs before this branch | Only main; no open PRs |
| Main CI | Project Quality run 4092, CodeQL run 3313 and Dependency/Secret Security run 3315 completed successfully on this exact main head |
| Dependency installation | Frontend and backend npm ci steps completed successfully in Project Quality |
| Frontend typecheck | Passed in Project Quality |
| Frontend tests | 179 passed, 0 failed |
| Web export | Succeeded; Metro bundled 1,356 modules into one web JS bundle |
| Web JS output | One entry bundle, 4.73 MB raw as reported by Expo; gzip size and total exported directory size are to be measured by the new repeatable script |
| Backend lint | Passed |
| Backend Jest | 263 suites and 1,409 tests passed across the three CI shards |
| CodeQL | Analysis and zero-open-alert enforcement workflow succeeded |
| Dependency / secret scanning | Both npm audit jobs and Gitleaks completed successfully |
| UI conformance | The committed conformance baseline currently contains no tracked deviations; the frontend conformance test passed. A standalone report is added to CI for the next exact-head run. |
| Lockfile drift | The prompt's earlier missing-entry warning is stale for this main head: manifest root dependency maps match both lockfiles, and both CI npm ci steps passed. Lockfiles are intentionally unchanged. |

### Current asset evidence from the repository tree

The checked-in font files are Inter 500/600/700, Manrope 500/600/700, and Noto Sans Devanagari Regular/Bold. Their aggregate byte size and the logo byte size are emitted by admin-crm/scripts/performance-source-inventory.cjs; font usage/weight selection still requires source-reference analysis before any font is removed. The checked-in assets/logo.png is 270,703 bytes. No font or logo changes have been made in Batch 0.

### Measurement gaps

- Gzip size and full dist asset size were not present in the main workflow log; the new bundle metrics script measures them after web export.
- Exact source counts (hook calls, inline style objects, list virtualization, long screens), standalone UI conformance totals and the route-query inventory are emitted by the new CI audit scripts.
- Lighthouse LCP/TBT, browser request counts, React Profiler timings and production-like large-tenant query plans have not been measured. No live staging credentials or runtime environment are available in this baseline.
- The local container could not clone GitHub because outbound DNS/network access is unavailable. Verification will therefore use the repository's exact-head GitHub Actions runs; no local test execution is claimed.

### Batch 0 implementation

- Added dependency-free source inventory, web bundle metrics and awaited-query inventory scripts.
- Added a first-pass 600 KiB entry-JavaScript gzip target in performance-budget.json; total export size remains deliberately unset until measured.
- Added the baseline scripts to Project Quality CI so their exact-head results can be captured.
- No lockfile regeneration was performed because the current lockfiles are consistent and CI installation is green.
- No product, API, database, permission or business workflow behaviour was changed.



### First instrumented branch baseline — commit c61b3929ab70dbfea686d2f15a1f8cc5629c325a

The successful Project Quality run generated the tracked source inventory from 101 route files:

| Measure | Count |
|---|---:|
| Route source files scanned | 101 |
| Awaited Model.find calls | 235 |
| With limit() | 29 |
| Without limit() | 206 |
| With lean() | 216 |
| With select() | 49 |
| Inside detected loop bodies | 8 |

- 206 of 235 awaited `Model.find()` calls do not currently have a detected `.limit()`. This is a triage queue, not an instruction to cap every query.
- The 8 detected loop-body queries are based on supported static loop/callback forms only. Helper-wrapped queries, other Mongoose query types and syntax outside the scanner remain for manual review.
- Frontend source metrics: 119 route/screen modules, 112 Expo route files, 7 lazy screen modules, 47,203 lines, 1,172 `useState`, 15 `useMemo`, 111 `useCallback`, 11 memoised components, 2,846 inline style objects, 76 files importing/using ScrollView, 10 virtualised-list files, and no source file above 1,200 lines at this baseline.
- Font metrics: 1,892,228 bytes of source TTFs to 435,216 bytes of web WOFF2 output (1,457,012 bytes / 77.0% smaller). The original TTFs are retained for native.
- Web metrics: 4,125,958 bytes raw initial JS, 1,143,428 bytes gzip, 8 JS chunks and 5,446,672 bytes total export excluding source maps. The 600 KiB target is 529,028 bytes above the current gzip result and is not met.
- The metrics above are from c61b3929; subsequent dashboard tab splitting is pending a fresh exact-head build measurement.

## Batch status

| Batch | Status | Notes |
|---|---|---|
| 0 — Baseline, tooling and measurement | Complete | Clean installs, exact-head source/bundle metrics, UI conformance, and the generated 101-file/235-query inventory are recorded. Query classification itself is Batch 4. |
| 1 — Fonts and first paint | In progress | WOFF2 subsets, system-font fallback and native TTF preservation are implemented. The print logo is now a public web asset rather than embedded entry JS; native retains its base64 fallback. Visual glyph/layout-shift review and favicon audit remain. |
| 2 — Route-level code splitting | In progress | Seven major workspaces are lazy-loaded. The three non-overview dashboard analytics tabs use React lazy/Suspense, but the measured web export remains at 8 JS chunks and the entry gzip size is essentially unchanged; no extra bundle saving is claimed. More measured route/code split work remains. |
| 3 — Rate limiting and scale-readiness | Owner decision pending | Redis adapter vs documented per-process store must be decided before implementation. |
| 4 — Query triage and pagination | In progress | Added a tested strict pagination parser (default 50, maximum 1,000; stable 400 `INVALID_PAGINATION` errors). No route queries or response shapes have been changed yet; endpoint classification and integration remain. |
| 5 — Remove N+1 queries | In progress | First read-only N+1 removal completed in the MRP material-stock aggregation; remaining loop queries require per-route classification. |
| 6 — Auth lookup cache | Owner decision pending | Cache remains off by default; no security-sensitive cache will be enabled without approval. |
| 7 — Screen decomposition and list performance | Not started | Begin with largest current screens and preserve exact user workflows. |
| 8 — Premium UI foundation | Eligible to proceed | Warm-heritage theme work and Phase 4 work are already integrated in the current main baseline; do not duplicate completed theme/modal changes. |
| 9 — Budgets, observability and regression guards | Not started | Enforce budgets only after baseline metrics and route splitting are measured. |

## Decisions and exclusions

- Warm-heritage design work is already part of main's production-readiness/UI consolidation merge; this programme builds on it rather than reimplementing it.
- Phase 4 search, reminder lifecycle, approval queue and BMR audit work are already integrated; avoid touching those protected modules unless a measured performance change requires it and focused tests are added.
- Redis and auth-cache default remain owner decisions. No Redis dependency or active auth cache is introduced by the baseline batch.
- No batch is reported complete until its source changes, documentation, focused tests, typecheck/build where relevant, UI conformance, and exact-head CI evidence exist.


### Batch 2 — Dashboard analytics split — 2026-12-11

- Replaced eager component imports for `FullMrAnalyticsTab`, `FullManufacturingAnalyticsTab` and `DashboardMarketingAnalyticsTab` with React lazy/Suspense rendering. The web export still reports 8 JS chunks (the same as before), so a separate downloaded chunk for each analytics tab has not been demonstrated.
- Added a `WorkspaceLoading` Suspense fallback, so the tab body shows a consistent loading surface rather than a blank area while the selected module downloads.
- Preserved the dashboard's existing tab selection, deferred data-fetch lifecycle, permissions, date-range callbacks, analytics calculations and response contracts.
- Added source-level regression assertions to the existing dashboard drilldown suite; no test-runner configuration was changed.
- Before this change, exact-head c61b3929ab70dbfea686d2f15a1f8cc5629c325a measured the initial JavaScript at 4,125,958 raw bytes / 1,143,428 gzip bytes across 8 web JS chunks. On exact head 8156f5bbb0623b5c6b0e5e78717d74b73da2c961, after the lazy/Suspense change, the export reported 4,126,345 raw bytes / 1,143,597 gzip bytes across the same 8 chunks. This is a 169-byte gzip increase, not a saving; the change is retained for render/evaluation deferral only, subject to browser verification. The 600 KiB (614,400-byte) target remains 529,197 bytes above budget.


## Remaining owner decisions

- **Redis:** choose a shared Redis-backed rate-limit store now, or keep/document the existing per-process single-instance deployment model. No Redis dependency or Socket.IO adapter is being introduced without this decision.
- **Auth cache default:** approve an in-process TTL cache default greater than zero, or retain the secure default-off configuration. No lookup cache is enabled; existing authentication and membership checks remain live on each request.


### Bundle profiler improvement — 2026-12-11

- Extended `performance-bundle-metrics.cjs` to report source module lists against each individual emitted web JavaScript chunk, including the entry. The prior top-module table pooled all source maps and could not establish whether a large module was loaded on first paint.
- This provides concrete entry-only evidence before the next optimisation decision. It does not change app output or the export budget.
- Added a frontend source regression assertion for per-chunk profiling output.


### Batch 4 — Shared pagination parser foundation — 2026-12-11

- Added `server/utils/pagination.js` with strict positive-integer parsing for `page` and `limit`, configurable route defaults, a default limit of 50, a hard default maximum of 1,000, safe skip calculation, and stable 400 errors using `INVALID_PAGINATION`.
- The helper rejects duplicate query parameters, blank/fractional/exponential/negative/zero values and limits above the configured ceiling. It does not silently clamp invalid requests.
- Added unit coverage for defaults, explicit bounds, malformed values, limit overflow, safe-integer overflow and invalid route configuration.
- This is infrastructure only: no endpoint has been wired to the helper, no arrays have been truncated, no response shape or header has changed, and no permission/tenant rule has been touched.


### Batch 4 — Medical representative leave history — 2026-12-11

- Applied the shared pagination parser to `GET /api/medical-reps/leaves`, a growing historical list. The query now has a default and hard maximum of 1,000, optional `page`/`limit`, safe `.skip()`/`.limit()`, and `X-Total-Count`; the JSON response remains an array.
- The count query uses the same existing filter and Mongoose tenant plugin, so active-firm scoping remains enforced. Existing MR self/organization scope and status filters are unchanged.
- Invalid paging values return HTTP 400 with stable `INVALID_PAGINATION`. A structured warning is logged when the default hard ceiling would truncate older history.
- Added focused route tests for explicit paging, total count, array compatibility, default ceiling and validation failures.
- Manually classified the route’s leave-history read as Type B. The tour-plan query is treated as Type A because the model enforces a unique `mrId/month/year` index; it is not capped solely because the static scanner sees no `.limit()`.


### Batch 4 — MR sample distribution history — 2026-12-11

- Added the shared bounded pagination pattern to `GET /api/medical-reps/samples/distribution`, an organization-only historical list of field-visit sample detail.
- Retained the existing array body, sample-presence filter, descending visit date sort, and both populated references. Added safe skip/limit, `X-Total-Count`, strict 400 `INVALID_PAGINATION` responses, and a structured warning if the 1,000-row legacy default would truncate history.
- Both list and count queries remain subject to the Mongoose firm tenant plugin. Existing `mr:view` permission and organization role gate are unchanged.
- Added route tests for pagination, total header, array compatibility, population fields and malformed parameters.


### Batch 1 — Web print logo delivery — 2026-12-11

- Added `admin-crm/public/logo.png` using the existing exact print-logo PNG payload from `utils/logo.ts`.
- Added the Metro web-specific `utils/logo.web.ts`, which points print HTML to `/logo.png`; the native/default `utils/logo.ts` continues to expose the embedded data-URI source.
- Updated both invoice and quotation print HTML templates to consume the platform-resolved `LOGO_SRC`. Existing print formatting and the native web-only print guard are unchanged.
- Added regression tests requiring the static file, the small web source module, both print template references, and the native fallback.
- The previous exact-head entry profile showed `utils/logo.ts` at 271,336 bytes gzip in the initial JavaScript. The next exact-head build must confirm the web resolver selected `logo.web.ts` and quantify the change before savings are reported.


## Premium performance and efficiency — MRP read-query batching — 2026-12-11

- Removed the read-only N+1 pattern from `GET /api/analytics/material-requirements-plan`: approved raw-material lots are now fetched in one tenant-scoped query for the complete set of raw materials, then grouped in memory.
- Preserved the approved-QC filter, descending `createdAt` order, expired-lot exclusion, reserved-quantity subtraction, preferred-vendor selection, and response calculations. The tenant plugin remains active on the bulk query.
- Added a regression assertion that the stock aggregation issues one `RawMaterialEntry.find()` with the full material-ID set.
- This is the first confirmed N+1 read removal in Batch 5. The remaining detected loop queries include both read-only and transactional mutation paths; they will be reviewed individually rather than mechanically parallelised.
- Exact-head CI is running for the resulting branch commit; no passing result is claimed until all required workflows complete on that exact SHA.


## Premium performance and efficiency — production-plan read batching — 2026-12-11

- Refactored production-plan creation to bulk-load active BOMs and products for all planned product IDs, then bulk-load referenced raw materials and eligible stock lots. The previous per-batch/per-ingredient/per-material read pattern is removed from the route.
- Preserved the active recipe preference (`isDefault` descending, then `updatedAt` descending), ingredient validation, packaging classification, formulation scaling, pinned BOM snapshots, target manufacturing warehouse, approved-QC filter, strictly future expiry requirement, and available-quantity calculation (`qty - reservedQty`, floored at zero).
- The bulk loader uses the supplied Mongoose models, retaining their tenant query middleware. It performs no writes and does not alter the separate transactional FEFO reservation/approval path.
- Added service-level regression tests asserting one query per model for recipe, product, material and stock reads; duplicate product IDs are deduplicated, preferred recipe selection is retained, and an empty product set performs no reads.
- The static query inventory has now been expanded to scan both `server/routes/**` and `server/services/**`, so helper-service reads are included. It remains a static inventory of awaited `Model.find()` calls, not a complete runtime or repository-wide query trace.
- Exact-head CI for this batch is running; no passing result is claimed until all required workflows complete on the exact commit.


### Premium performance and efficiency — service-aware query inventory — 2026-12-11

- Expanded `server/scripts/performance-query-inventory.js` to scan both `server/routes/**` and `server/services/**`, and report paths relative to the server root. This makes reads moved into helper services visible in the inventory.
- Added focused Jest coverage for service-file query detection and the updated report scope.
- The next successful Project Quality run will regenerate `docs/PERFORMANCE_QUERY_INVENTORY.md` with the expanded file/query totals. Until that run completes, no new totals are claimed.
- The inventory remains a static scan of awaited `Model.find()` call sites; it does not cover every Mongoose operation or replace runtime query profiling.


## Batch 5 — Batch preview stock-read batching — 2026-12-11

- Refactored `GET /api/batch-productions/preview` to load all referenced raw-material metadata with one tenant-scoped `RawMaterial.find({_id: {$in: ...}})` and all eligible stock with one tenant-scoped `RawMaterialEntry.find(...)`, instead of two reads per ingredient.
- Manufacturing-warehouse resolution now occurs once per preview request when a manufacturing unit is supplied. Without a unit, the original all-warehouse stock scope is preserved.
- Preserved approved-QC and unexpired-lot filters, reserved-quantity subtraction, packaging classification, ingredient calculations, missing-material skipping, response fields and shortage/sufficiency semantics. Read data is lean because this path performs no writes.
- Added focused service tests for deduplication, one-query-per-model behaviour, warehouse scoping, reserved stock subtraction and empty ingredients. Transactional batch creation and FEFO reservation writes are deliberately unchanged.
- The change is pending exact-head CI; it is not counted complete until the focused tests and full CI pass.


## Batch 5 — Batch backward-trace read batching — 2026-12-11

- Refactored batch backward traceability to bulk-load referenced raw-material lot entries and raw-material metadata rather than issuing per-consumed-line reads.
- Explicit lot-entry IDs are still authoritative: missing or mismatched explicit references produce the same warnings and are never substituted by a legacy lot match.
- Legacy records still resolve only when their material/lot match is unique; ambiguous and missing lots remain unassigned with their existing warning codes. Tenant-scoped Mongoose models remain in use.
- Forward invoice, dispatch and stock-ledger trace logic is unchanged. This is a read-only optimisation and does not modify manufacturing or inventory records.
- Added service tests for one-query batching, duplicate legacy references, broad legacy matching only when material identity is absent, and empty-reference behaviour; existing route tests cover broken explicit links and ambiguous legacy lots.

## Batch 5 — Stocktake completion read batching — 2026-12-11

- Replaced per-stocktake-row inventory-slot and product reads with one tenant-scoped bulk inventory query and one tenant-scoped product query inside the existing transaction.
- Only rows with a non-zero variance are included in the read set. Existing exact-slot ambiguity checks, current-quantity concurrency checks, aggregate-stock guard, sequential document saves, stock-ledger entries, transaction boundaries and completion state transition remain in place.
- Inventory entries are reused by product and optional batch identity; products are reused by ID. Stock and ledger writes remain sequential and transactional.
- Added a regression test to prevent per-row InventoryEntry.find() and Product.findById() reads from returning to the completion loop.
- This reduces completion read round trips from up to two per changed row to at most two total reads per stocktake, without changing the write path.

## Batch 5 — MR sample consumption read batching — 2026-12-11

- Consolidated doctor-handover field-bag stock reads into one tenant-scoped `MrSampleBag.find()` for all requested product/batch scopes, and recall screening into at most one `Recall.find()` for the eligible product+batch pairs.
- Kept batch-specific requests isolated from other lots; batch-less requests still include only non-empty string batch labels. Recall matching remains scoped by both product and batch, including when batch labels are shared across products.
- Preserved each sample line's expiry cutoff, FEFO ordering, availability and fractional-stock checks, source-lot lineage validation, cost recalculation, allocation output, and sequential transactional bag saves. No stock mutation was parallelised.
- Added regression coverage for one-query batching, recall scope, FEFO consumption across products, and protection against consuming an unrelated batch.
- This is a static/read-path optimisation; exact-head backend tests and full CI must pass before the batch is considered complete.


## Batch 5 — Production-plan approval stock-read batching — 2026-12-11

- Replaced per-required-material metadata and eligible-lot reads during production-plan approval with one tenant-scoped raw-material query and one tenant-scoped stock-lot query, both using the existing transaction session.
- Grouped the loaded lots by raw material and retained FEFO ordering, approved-QC and strictly future-expiry filters, manufacturing-warehouse scope, available-quantity calculation, shortage reporting and the existing per-lot conditional reservation updates.
- Reservation writes remain sequential and transactional; this change batches reads only. Added service tests for query counts, tenant-session propagation, deduplicated material IDs, FEFO grouping and empty input.
- Exact-head CI is required before this batch is considered complete.


## Batch 5 — Batch creation BOM and stock-read batching — 2026-12-11

- Replaced per-ingredient raw-material metadata reads and per-required-material eligible-lot reads during unplanned batch creation with one tenant-scoped material query and one tenant-scoped stock-lot query for the complete BOM.
- Grouped stock lots by material and retained FEFO ordering, manufacturing-warehouse scope, approved-QC and strictly future-expiry filters, available-quantity calculation, shortage errors and the existing reservation allocation semantics.
- Stock-lot documents are reused in memory across duplicate BOM lines so later lines see earlier in-transaction reserved-quantity changes. Reservation saves remain sequential and transactional; linked production-plan reservation handoff is unchanged.
- Added focused tests for two-query batching, duplicate-ID normalization, transaction-session propagation, FEFO grouping and empty BOMs. Exact-head CI remains the acceptance gate.


## Batch 5 — MR sample return re-entry read batching — 2026-12-11

- Replaced per-source-allocation reads for inventory entries, products, recalls and manufacturing release records with deduplicated bulk reads scoped to the exact source entry IDs, product IDs, product+batch pairs and referenced production batches.
- Preserved tenant-scoped Mongoose models and the existing transaction session. Live inventory-entry and product documents are retained for writes; recall and batch records remain read-only.
- Preserved sealed-condition, complete-lineage, expiry, packing, warehouse, QC, market-release, recall and manufacturing-batch release checks. Missing or mismatched source lots still block re-entry.
- Stock-entry, product aggregate and stock-ledger writes remain sequential and transactional. Repeated references reuse the same loaded documents so in-memory quantity changes accumulate.
- Added regression assertions for one bulk read per model and batched manufacturing release verification. Exact-head CI remains the acceptance gate.


## Batch 5 — MR sample issuance read batching — 2026-12-11

- Replaced per-request-line product and warehouse-lot reads with one tenant-scoped product query and one tenant-scoped inventory-lot query for all requested product/batch scopes.
- Existing MR field bags are preloaded in one product+batch-scoped query for eligible source lots. Batch labels remain paired with product IDs so identical labels on different products cannot cross-link.
- Reused live product, inventory-entry and field-bag documents across repeated request lines. Later lines therefore see earlier in-transaction stock deductions and bag-quantity/lineage changes.
- Preserved each request line's expiry cutoff, FEFO order, approved-QC and market-release gates, non-empty batch requirement, aggregate product-stock guard, source-lot lineage, weighted cost calculation, sequential saves and stock-ledger writes in the existing transaction.
- Added focused tests for one-query batching, duplicate-line accumulation, batch isolation, and avoiding a field-bag read when no eligible lot exists. Writes remain deliberately sequential; this is a read-path optimisation.
- Exact-head CI is the acceptance gate for this batch.


### Batch 5 — Linked production-plan reservation read batching — 2026-12-11

- Replaced the per-reservation `RawMaterialEntry.findById()` loop during linked-plan batch creation with one tenant-scoped bulk read for all unique reserved lot IDs in the existing transaction session.
- Reused the loaded lot documents for the existing per-reservation eligibility checks. Missing, mismatched, wrong-warehouse, non-approved, under-quantity, inconsistent-reserved-balance and expired lots still block batch creation.
- Reservation transfer semantics and production-plan handoff remain unchanged; no stock writes were parallelised. Added regression assertions for a single bulk query and no per-lot lookup.
- Exact-head CI remains the acceptance gate.


### Batch 5 — Sales-order fulfillment product/history read batching — 2026-12-11

- Replaced per-fulfillment-line product lookups with one deduplicated product query and replaced repeated finalized/posted challan-history reads with one order-scoped read.
- Precomputed per-product physical, billable and free fulfillment totals from the loaded history; the existing billing allocation rules and stock-lot selection/FEFO logic remain unchanged.
- Existing warehouse-lot reads and market-release validation remain intact. Added focused tests for query counts, duplicate product IDs, legacy billable-quantity fallback and empty input. Exact-head CI remains the acceptance gate.

### Batch 5 — BMR pharmacopoeia verification read batching — 2026-12-11

- Replaced the per-raw-material PharmacopoeiaEntry.findOne() loop in pre-execution BMR approval with one exact-name bulk query covering the Ayurvedic and botanical names of the batch's referenced raw materials.
- The read helper maps returned monographs back to each material in memory, keeps case-insensitive exact matching and the original Ayurvedic-name/botanical-name fields, and skips the query when no material has a searchable name.
- The unverified-citation warning, acknowledgement requirement, approver identity, approval timestamp, and batch save/event flow are unchanged. This is read-only batching; no approval gate was relaxed.
- Added focused tests for one-query batching, per-material matching, blank names and regex metacharacters.
- The current backend CI failure was isolated to the MongoMemoryServer teardown hook in customerPortalAuth.test.js: all 456 tests in that shard passed, but teardown exceeded Jest's default five-second hook timeout. Raised only that teardown allowance to 30 seconds so CI runner shutdown has an appropriate window.
- Exact-head CI remains the acceptance gate for this batch.

### Batch 5 — MR sample ROI independent-read parallelisation — 2026-12-11

- The MR sample ROI endpoint now loads assigned doctors, sample issuance cost records, sample conversions and sample-handover evidence concurrently because those four reads are independent for the selected MR.
- Invoice matching still waits for the assigned-doctor result so the existing doctor-ID/name attribution filter is unchanged; credit-note aggregation still waits for the resulting invoice IDs.
- Response fields, invoice eligibility filters, sample-cost completeness rules and the policy that ROI remains null until attribution is approved are unchanged.
- Extended the existing MR sample ROI route test to assert each evidence read is performed once.
- Exact-head CI remains the acceptance gate.

### Batch 5 — MR footprint-trail independent-read parallelisation — 2026-12-11

- The footprint-trail endpoint now loads the daily log, non-cancelled visits and preferred-day doctor portfolio concurrently after MR access and existence are confirmed.
- The MR existence check remains first, preserving the previous 404 behaviour without issuing report reads for a missing MR. Date boundaries, visit filters, planned-doctor count and response payload remain unchanged.
- Existing MR footprint integration tests continue to cover breadcrumbs, visit verification, planned-doctor count and MR access scoping.
- Exact-head CI remains the acceptance gate.

### Batch 6 — Manufacturing analytics independent-read parallelisation — 2026-12-11

- The manufacturing analytics endpoint now executes its five independent batch-status count queries concurrently over the same validated start-date cohort.
- Raw-material and finished-goods valuation source reads now run concurrently; their existing valuation formulas and daily snapshot upsert remain unchanged.
- Historical snapshot selection, snapshot visibility redaction, batch yield calculations, summaries, timeline, filters and response fields are unchanged.
- Extended the manufacturing analytics integration test to assert each valuation source is read once with its original positive-stock filter.
- Exact-head CI remains the acceptance gate.

### Batch 7 — MR field-intelligence independent-read parallelisation — 2026-12-11

- The MR coverage endpoint now loads active assignment and non-cancelled visit evidence concurrently; the coverage matching and priority calculations are unchanged.
- The focus-products endpoint now loads active focus-product definitions, monthly visit evidence and monthly eligible-order evidence concurrently, sharing one month-start boundary.
- Preserved MR scoping, active/validity filters, excluded draft/cancelled orders, promoted-product call counts, order counts, sales totals and achievement calculations.
- Added static regression tests to protect both route query groupings and their key filters.
- Exact-head CI remains the acceptance gate.

### Batch 8 — Customer 360 outstanding-invoice read parallelisation — 2026-12-11

- The customer 360 endpoint now loads the outstanding-invoice balance set concurrently with its independent order, challan, invoice, payment, visit and payment-promise activity reads after the customer existence check.
- Preserved the existing customer-scoped outstanding-invoice filter, selected fields, balance calculation, credit-health scoring and response shape.
- Added a regression test that protects the parallel query grouping and outstanding-invoice dependency.
- Also updated the BMR verification route test fixture to return the bulk PharmacopoeiaEntry.find result introduced in the prior optimisation; no production BMR behaviour was changed in this test-only correction.
- Exact-head CI remains the acceptance gate.


### Premium performance and efficiency — doctor matrix independent-read parallelisation — 2026-12-11

- The doctor classification/compliance matrix now resolves the caller's visible-MR hierarchy once, then loads the scoped doctor list and current-month visit evidence concurrently.
- Removed the duplicate hierarchy traversal previously performed between the doctor and visit reads. The same visible-MR set scopes both collections for non-admin users; explicit MR filters outside that scope still return 403.
- Preserved active/approval/category filters, populated MR fields, current-month boundaries, doctor-ID-first/name-fallback visit matching, category visit targets, compliance percentages and response fields.
- Added integration coverage for category targets, visit aggregation and response compliance values. Exact-head CI is the acceptance gate for this change.


### Batch 4 — Legacy debit-note history pagination — 2026-12-11

- Added opt-in `page`/`limit` pagination to `GET /api/debit-notes` using the shared strict pagination parser (default 50, maximum 500).
- Existing callers that omit both parameters retain the original unpaginated array response, filter semantics and descending date sort. Opt-in callers receive `{ items, total, page, limit, totalPages }`; the count uses the exact same filter and is executed concurrently with the page read.
- Invalid paging is rejected before a database query is built, with the shared 400 `INVALID_PAGINATION` code. The endpoint remains read-only; retired create/update/finalize/cancel paths are unchanged.
- Added route-level Supertest coverage for legacy compatibility, filtered page totals, offsets, defaults and invalid input.
- This provides bounded reads for callers that opt in; existing clients are not silently switched to a partial result set.

## Premium performance and efficiency — demand-forecast read parallelisation — 2026-12-11

- The live three-month demand forecast now starts its product-catalogue and finalized invoice-history reads concurrently; the backtest likewise starts its product metadata and six-month invoice-history reads concurrently.
- Preserved the exact completed-UTC-month windows, sale/finalization/cancellation filters, selected fields, box-quantity fallback rules, forecast coverage, moving-average calculations, reorder recommendations, backtest holdout windows and response structures.
- Added a deferred-query regression test proving the invoice read starts before the product read resolves in both forecast paths. No writes, forecast assumptions or inventory recommendations were changed.
- Exact-head CI remains the acceptance gate.


## Premium performance and efficiency — doctor visibility-scope read parallelisation — 2026-12-11

- After resolving the manager hierarchy, the doctor visibility helper now starts the reporting-MR lookup and the caller's own active-MR email fallback concurrently.
- Preserved the administrator bypass, hierarchy traversal, reporting-line filter, explicit MR-ID precedence, normalized email matching, and final visible-MR union.
- Added focused tests for concurrent start, explicit MR identity precedence, and administrator no-query behaviour. This is a read-only access-scope optimisation; the resulting visible-MR set and authorization decisions are unchanged.
- Exact-head CI is the acceptance gate.


## Premium performance and efficiency — AI insights signal read parallelisation — 2026-12-11

- The AI insights endpoint now starts its low-stock product, completed-batch yield and recent customer-order reads together after role permissions and reporting windows are resolved.
- Each read remains independently permission-gated; users without the corresponding permission still trigger no query and receive the same unavailable/null signal treatment.
- Preserved the low-stock expression and selected fields, completed-batch/90-day filter, customer-order date/status filter, signal calculations, aggregate-only AI prompt and response contract. Financial invoice comparisons were already parallel and remain unchanged.
- Added a source-level regression guard for the three-read Promise.all grouping; the existing AI insights integration test continues to cover signal and response semantics.


## Premium performance and efficiency — raw-material list stock aggregation — 2026-12-11

- The raw-material list now constrains stock-entry aggregation to the raw-material IDs actually returned for the requested page, while retaining the optional warehouse filter and the existing total/blocked/available quantity arithmetic.
- Empty pages skip the stock aggregation entirely. Paginated list retrieval and its matching count query now start concurrently because they share only the same filter and neither depends on the other's result.
- Preserved simple-mode and enriched response shapes, pagination defaults/caps, search filters, material ordering, and unpaginated behaviour (the aggregation still covers all returned materials when no page is requested).
- Added regression coverage for page-scoped aggregation, warehouse scoping, calculated quantities, pagination totals, and empty-page query suppression.


### Manufacturing — QC retest CAPA read batching — 2026-12-11

- Replaced per-failed-test `DeviationCapa.findById()` reads in both the preflight and transaction-revalidation stages of `PATCH /api/batch-productions/:id/qc-tests` with one deduplicated, selected-field bulk read per stage.
- The transactional recheck remains session-bound and is performed against the current batch QC history, so concurrent changes are still revalidated before any QC history write.
- Missing CAPA links, missing CAPA records and non-closed CAPAs retain their existing rejection codes/messages; a failed retest cannot proceed unless every latest failed result has a linked closed CAPA.
- Added focused service tests for deduplication, selected fields, session binding and empty input. No schema, API response, QC approval, CAPA lifecycle or audit behaviour changed.


### CRM — MR scorecard read parallelisation — 2026-12-11

- The MR monthly scorecard now starts its independent PJP, non-cancelled visit-count, sample-conversion and incentive-calculation reads together with `Promise.all`.
- Preserved the local-calendar month boundaries, MR scoping, cancelled-visit exclusion, conversion date window, all score calculations, incentive service behaviour and response fields.
- Added a focused regression test to guard the four-way parallel read and key filters. This changes read scheduling only; it does not alter incentive policy or payout calculations.

## Premium performance and efficiency — inventory reconciliation challan reads — 2026-12-11

- The reconciliation utility now starts the finalized-challan count and bounded finalized-challan detail query concurrently because both use the same filter and neither depends on the other's result.
- Preserved the exact finalized-status/warehouse filter, selected fields, stable `_id` ordering, `safeLimit + 1` truncation detection, and the subsequent ledger-reference lookup dependency on the fetched challan numbers.
- No reconciliation arithmetic, tenant scoping, aggregation pipelines, output fields or completeness semantics changed.
- Added a focused regression test for concurrent start, matching filters, projection, ordering, limit and the dependent ledger-reference lookup.
- Exact-head CI remains the acceptance gate; this optimisation is not considered verified until all required workflows pass on the resulting commit.


## Premium performance and efficiency — stocktake creation reference reads — 2026-12-11

- Stocktake draft creation now resolves the warehouse metadata and the deduplicated product-reference list concurrently; neither lookup depends on the other.
- Preserved tenant-scoped model access, selected fields, missing-warehouse and missing-product rejection codes, product-name snapshots, generated stocktake numbering, and the draft creation payload.
- Added a regression assertion that both lookups are grouped in the concurrent read stage and still precede the write. No stocktake lifecycle, inventory, or ledger behaviour changed.
- Exact-head CI remains the acceptance gate.


## Premium performance and efficiency — BMR and genealogy lot-read batching — 2026-12-11

- Batch genealogy now loads all referenced raw-material lot entries in one deduplicated, tenant-scoped query rather than issuing one read per consumed ingredient.
- BMR generation now loads its raw-material lot evidence and unique pharmacopoeia matches through a shared traceability read service; repeated materials/lots are deduplicated and the independent reads start together.
- Preserved the BMR/genealogy response fields, lot fallback behaviour, purchase-rate calculations, pharmacopoeia matching rules and verification status. No QC, batch-release or inventory-write behaviour changed.
- Added service tests for deduplication, selected fields and empty input, plus route guards against reintroducing per-ingredient reads. Exact-head CI remains the acceptance gate.


## Premium performance and efficiency — manufacturing traceability and release reads — 2026-12-11

- Batch genealogy now loads all referenced raw-material lot entries in one deduplicated, tenant-scoped query instead of one read per consumed ingredient.
- BMR generation loads raw-material lot evidence and unique pharmacopoeia matches through a shared traceability service; repeated materials/lots are deduplicated and the independent reads start together.
- Market-release calibration validation now loads all unique equipment evidence in one selected-field query during preflight and repeats the bulk read inside the release transaction. Stage-order validation and the transactional freshness check are retained.
- Added service and route regression tests for deduplication, selected fields, empty inputs, session binding and prevention of per-stage/per-ingredient reads. No release criteria, QC decisions, response fields or inventory writes changed.
- Exact-head CI remains the acceptance gate.


## Premium performance and efficiency — batch cancellation lot prefetch — 2026-12-11

- Batch cancellation now preloads all unique consumed raw-material lot documents in the active transaction before restoring stock, instead of reading each lot separately.
- The documents remain live Mongoose documents bound to the same transaction; quantity/issued-balance validation, sequential saves, ledger movement keys, reservation release order and rollback behaviour are preserved.
- Added service and route regression tests for deduplication, transaction-session binding, missing/empty input and preservation of sequential ledger writes. Exact-head CI remains the acceptance gate.


## Premium performance and efficiency — genealogy search lot batching — 2026-12-11

- Finished-batch genealogy search now reuses the deduplicated raw-material lot lookup instead of issuing one database read per consumed ingredient.
- Batch genealogy detail, genealogy search and BMR all share the same bounded lot-read helper; output order, source-lot fields and missing-lot fallback remain unchanged.
- Added a route regression guard against reintroducing per-ingredient lookups. Exact-head CI remains the acceptance gate.

## CRM — MR sample return field-bag read batching — 2026-12-11

- Sample returns now preload the unique product/batch field-bag documents in one tenant-scoped, transaction-bound query instead of one `findOne` per return line.
- The preloaded documents remain mutable Mongoose documents and are reused sequentially for repeated lines, preserving cumulative quantity and source-allocation decrements, cost calculations, saves, return-record contents and rollback behaviour.
- The unique `(mrId, productId, batchNo)` index remains the identity constraint. Per-line quantity checks still run in input order and retain the same stock-conflict error.
- Added regression tests for one-query batching, repeated-line cumulative updates and insufficient-balance rejection. Exact-head CI remains the acceptance gate.

## Manufacturing — market-release preflight evidence parallelisation — 2026-12-11

- Independent line-clearance, material-dispensing, retention-sample, open-deviation and recall evidence reads now start together before the existing validation sequence.
- The response/error validation order remains material genealogy, retention, packaging, deviations, line clearance and recall. Transactional re-reads remain sequential on the MongoDB session; no parallel operations were introduced inside the transaction.
- Added a route regression guard for the preflight query grouping. Exact-head CI remains the acceptance gate.


## Premium performance and efficiency — configurable layered API rate limits — 2026-12-11

- Increased the default global edge budget from 100 to 300 requests per minute per IP, configurable with `API_RATE_LIMIT_PER_MINUTE`.
- Added an authenticated per-user, per-selected-firm budget of 240 requests per minute, configurable with `AUTHENTICATED_USER_RATE_LIMIT_PER_MINUTE`; it runs only after JWT verification and active firm membership validation.
- Retained the existing 600 requests/minute per-firm ceiling as a separate tenant-wide guard. Authentication endpoints retain their stricter 20/minute limiter.
- The layered limits use the existing in-process express-rate-limit store. They are per application instance; distributed enforcement across multiple instances requires a separately approved shared store and is not claimed here.
- No Redis dependency, token/session caching, authorization bypass or tenant-scope change was introduced.


## Premium performance and efficiency — additional workspace route lazy loading — 2026-12-11

- Extracted Payments, Doctors, Sales Workspace, Sales CRM and Credit Notes into dedicated screen modules and replaced their route modules with React lazy/Suspense wrappers using the shared accessible route-loading skeleton.
- This keeps the router entry points small and defers each large workspace module until its route is visited, reducing eager route-module loading on initial navigation.
- Screen implementations and their existing relative imports were moved without changing component logic, API calls, permissions, tenant scoping, list behavior or business workflows.
- The existing font and workspace accessibility conventions remain in force; exact-head typecheck, frontend tests, UI conformance and export bundle measurements remain required.


## Premium performance and efficiency — MR portfolio and journey-plan history bounds — 2026-12-12

- Bounded the medical representative assigned-doctor portfolio and undated journey-plan history to a maximum default of 1,000 records per response, with deterministic sorting, opt-in page metadata, total-count headers and an explicit truncation header/log when legacy array responses reach the ceiling.
- Preserved existing array response shapes for clients that do not request pagination. Explicit page/limit requests receive the standard `{ items, total, page, limit, totalPages }` response.
- The date-specific journey-plan endpoint remains a single-record lookup and does not fetch the full history.
- Existing MR scope and access checks remain before portfolio queries; tenant-aware model middleware continues to scope the database reads.
- Added regression guards for the bounds, page metadata, legacy shape and daily single-record behavior.

- Extended the same bounded, backward-compatible list policy to the medical-representative master directory: deterministic newest-first sorting, a 1,000-row default ceiling, total-count/truncation headers, explicit page metadata and invalid-pagination errors.


## Premium performance and efficiency — additional route-level screen splitting — 2026-12-12

- Extracted Profile, RBAC, Orders, GRN, Incoming QC, Inventory Dispatch and GST Returns into dedicated screen modules and lazy-loaded them behind the shared route loading skeleton.
- Kept the route wrappers and original screen implementations behaviorally unchanged; no API, role/permission, tenant-scope or workflow logic was altered by the extraction.
- Extended the route-splitting regression test to cover these seven routes in addition to the prior Payments, Doctors, Sales Workspace, Sales CRM and Credit Notes routes.

- Compatibility detail: explicit page-only requests retain a 25-row default; callers that do not request pagination retain the legacy array response with a bounded 1,000-row default. Both paths expose total-count metadata, and the legacy response explicitly marks truncation.

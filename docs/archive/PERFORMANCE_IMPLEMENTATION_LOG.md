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

## Batch status

| Batch | Status | Notes |
|---|---|---|
| 0 — Baseline, tooling and measurement | In progress | Clean installs and exact-head baseline metrics are verified. The generated query inventory still needs to be materialised and reviewed into the tracked documentation. |
| 1 — Fonts and first paint | In progress | WOFF2 subsets, system-font fallback and native TTF preservation are implemented. Logo resizing/favicons and visual glyph/layout-shift review remain. |
| 2 — Route-level code splitting | In progress | Seven major workspaces are lazy-loaded; the three non-overview dashboard analytics tabs are now split into on-demand chunks. Initial gzip target is still unmet; additional large screens and exact after-metrics remain. |
| 3 — Rate limiting and scale-readiness | Owner decision pending | Redis adapter vs documented per-process store must be decided before implementation. |
| 4 — Query triage and pagination | Not started | Classify every unbounded read; preserve array response shapes, permission filtering and tenant predicates. |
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

- Replaced eager imports for `FullMrAnalyticsTab`, `FullManufacturingAnalyticsTab` and `DashboardMarketingAnalyticsTab` with React lazy imports. These modules now load only when their dashboard tab is selected.
- Added a `WorkspaceLoading` Suspense fallback, so the tab body shows a consistent loading surface rather than a blank area while the selected module downloads.
- Preserved the dashboard's existing tab selection, deferred data-fetch lifecycle, permissions, date-range callbacks, analytics calculations and response contracts.
- Added source-level regression assertions to the existing dashboard drilldown suite; no test-runner configuration was changed.
- Before this change, exact-head c61b3929ab70dbfea686d2f15a1f8cc5629c325a measured the initial JavaScript at 4,125,958 raw bytes / 1,143,428 gzip bytes across 8 web JS chunks. The 600 KiB (614,400-byte) target remained 529,028 bytes above budget. This is the pre-change comparison; no post-change savings are claimed until the next CI build reports its chunk count and gzip size.


## Remaining owner decisions

- **Redis:** choose a shared Redis-backed rate-limit store now, or keep/document the existing per-process single-instance deployment model. No Redis dependency or Socket.IO adapter is being introduced without this decision.
- **Auth cache default:** approve an in-process TTL cache default greater than zero, or retain the secure default-off configuration. No lookup cache is enabled; existing authentication and membership checks remain live on each request.


## Premium performance and efficiency — measured route query baseline — 2026-12-11

- Committed the generated `docs/PERFORMANCE_QUERY_INVENTORY.md` from the successful Project Quality source scan on `c61b3929ab70dbfea686d2f15a1f8cc5629c325a`.
- The static inventory scanned 101 server route files and found 235 awaited `Model.find()` call sites: 29 with `.limit()`, 206 without; 216 with `.lean()`, 49 with `.select()`, and 8 inside detected loop bodies.
- These are static source counts, not runtime query counts. The 206 unbounded reads require A/B/C classification before changes; they must not be blindly capped. Unsupported query syntax and non-`find` reads remain a manual-review gap.
- Batch 0 baseline tooling and documentation are complete. Query classification/pagination remains Batch 4 and has not been reported complete.


## Premium performance and efficiency — measured dashboard tab result and bundle profiler — 2026-12-11

- Dashboard MR/manufacturing/marketing analytics components now use React lazy/Suspense with a shared loading fallback. Existing tab state, permission gates, analytics data requests and calculations are unchanged.
- Measured exact-head web export did not demonstrate a bundle split: JS chunk count remained 8; entry gzip changed from 1,143,428 bytes to 1,143,597 bytes (+169 bytes). This change is not counted as a first-load size saving.
- Improved `performance-bundle-metrics.cjs` to list source modules per emitted chunk, especially the entry bundle, because the earlier global source list pooled modules from all chunks. This will guide the next safe first-load optimisation.


## Premium performance and efficiency — pagination helper foundation — 2026-12-11

- Added `server/utils/pagination.js`, a strict reusable parser for optional `page` and `limit` query parameters. Default is 50 rows, maximum is 1,000 unless a route explicitly configures tighter bounds; malformed parameters return a structured 400 error with stable code `INVALID_PAGINATION`.
- Added unit tests for valid paging, bounds, malformed/duplicated input, overflow and configuration safety.
- No route is wired to the helper yet. No existing response shape or endpoint behaviour has changed; route-by-route triage is still required before applying limits.


## Premium performance and efficiency — MR leave-history pagination — 2026-12-11

- `GET /api/medical-reps/leaves` now uses strict optional pagination with a default/hard maximum of 1,000, preserves its existing array response, and reports `X-Total-Count`.
- Existing `mrId` scope, organization-admin access for unfiltered lists, status filter, population and sort order are retained. Mongoose tenant scoping applies to both list and count queries.
- Invalid page/limit parameters return 400 with `INVALID_PAGINATION`; the route logs a structured warning if the 1,000-row default ceiling would truncate history.
- Added route tests for paging, headers, array payload compatibility, defaults and malformed values. Other medical-rep query call sites remain pending classification and optimisation.


## Premium performance and efficiency — MR sample distribution pagination — 2026-12-11

- `GET /api/medical-reps/samples/distribution` now uses optional page/limit with a default and hard ceiling of 1,000, preserves its array response, and exposes the filtered total in `X-Total-Count`.
- The sample-detail filter, descending visit-date order, MR/product populations, organization-only role gate, `mr:view` permission and tenant plugin are retained. Exceeding the default ceiling emits a structured warning.
- Added route tests for the paged result, total count, array shape, population fields and invalid pagination.


## Premium performance and efficiency — web print logo delivery — 2026-12-11

- Moved the exact existing print-logo PNG payload into `admin-crm/public/logo.png` for web builds. The web-specific `utils/logo.web.ts` exports a small `/logo.png` source, while the native/default logo module retains the embedded data URI.
- Invoice and quotation print templates now use `LOGO_SRC`; print layout, calculations and the native print guard remain unchanged.
- Added regression tests for the web asset, platform-specific logo module resolution and both templates. The source-map profiler will confirm whether the 271 KB gzip embedded logo has left the web entry on the next successful build.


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
- The static query inventory now scans both `server/routes/**` and `server/services/**`, so helper-service reads are included. It remains a static inventory of awaited `Model.find()` calls, not a complete runtime query trace.
- Exact-head CI for this batch is running; no passing result is claimed until all required workflows complete on the exact commit.


## Premium performance and efficiency — service-aware query inventory — 2026-12-11

- Expanded the static awaited-query inventory to scan both `server/routes/**` and `server/services/**`. Report paths are now relative to the server root, making service-level query call sites visible alongside route-level reads.
- Added Jest coverage for scanning a service source file and for the expanded report scope.
- The next successful Project Quality run will regenerate `docs/PERFORMANCE_QUERY_INVENTORY.md` with updated totals; no new totals are claimed before that exact-head run.
- This static inventory remains limited to awaited `Model.find()` call sites and supported loop patterns. It is not a runtime query trace and does not include all Mongoose query APIs.


## Batch 5 — Batch preview stock-read batching — 2026-12-11

- Refactored `GET /api/batch-productions/preview` to load all referenced raw-material metadata with one tenant-scoped `RawMaterial.find({_id: {$in: ...}})` and all eligible stock with one tenant-scoped `RawMaterialEntry.find(...)`, instead of two reads per ingredient.
- Manufacturing-warehouse resolution now occurs once per preview request when a manufacturing unit is supplied. Without a unit, the original all-warehouse stock scope is preserved.
- Preserved approved-QC and unexpired-lot filters, reserved-quantity subtraction, packaging classification, ingredient calculations, missing-material skipping, response fields and shortage/sufficiency semantics. Read data is lean because this path performs no writes.
- Added focused service tests for deduplication, one-query-per-model behaviour, warehouse scoping, reserved stock subtraction and empty ingredients. Transactional batch creation and FEFO reservation writes are deliberately unchanged.
- The change is pending exact-head CI; it is not counted complete until the focused tests and full CI pass.


## Premium performance and efficiency — batch backward-trace read batching — 2026-12-11

- Batched backward-trace raw-material entry and material metadata reads into one query per model for the consumed ingredient set.
- Preserved explicit lot-reference authority, broken-link and mismatch warnings, unique-only legacy lot resolution, ambiguity handling, and tenant-scoped model middleware.
- Forward trace and all inventory/manufacturing writes are unchanged. Added service-level query-count and legacy-resolution tests.

## Premium performance and efficiency — stocktake completion read batching — 2026-12-11

- Batched stocktake completion's inventory-slot and product reads into one tenant-scoped query per model, instead of querying both models for each changed row.
- Only rows with a non-zero variance are included. Existing ambiguity detection, current-stock concurrency checks, aggregate-stock protection, transaction boundaries, sequential saves, stock-ledger movements and completion state changes are preserved.
- Added regression coverage to ensure per-row inventory and product reads do not return to the completion loop.

## Batch 5 — MR sample consumption read batching — 2026-12-11

- Consolidated doctor-handover field-bag stock reads into one tenant-scoped `MrSampleBag.find()` for all requested product/batch scopes, and recall screening into at most one `Recall.find()` for the eligible product+batch pairs.
- Kept batch-specific requests isolated from other lots; batch-less requests still include only non-empty string batch labels. Recall matching remains scoped by both product and batch, including when batch labels are shared across products.
- Preserved each sample line's expiry cutoff, FEFO ordering, availability and fractional-stock checks, source-lot lineage validation, cost recalculation, allocation output, and sequential transactional bag saves. No stock mutation was parallelised.
- Added regression coverage for one-query batching, recall scope, FEFO consumption across products, and protection against consuming an unrelated batch.
- This is a static/read-path optimisation; exact-head backend tests and full CI must pass before the batch is considered complete.


## Batch 5 — Production-plan approval stock-read batching — 2026-12-11

- Batched production-plan approval's raw-material metadata and eligible stock-lot reads into one query per model for all required materials, rather than two reads per material.
- Preserved the transaction session, tenant-scoped model middleware, manufacturing warehouse, approved-QC and strictly future-expiry filters, FEFO ordering, shortage calculations and conditional reservation semantics.
- Per-lot reservation updates remain sequential and transactional. Added regression tests for bulk query counts, deduplication, FEFO grouping and empty input.


## Batch 5 — Batch creation BOM and stock-read batching — 2026-12-11

- Batched raw-material metadata and eligible manufacturing stock-lot reads during batch creation into one query per model for the complete BOM, replacing per-ingredient and per-material reads.
- Preserved FEFO allocation, warehouse/QC/expiry filters, reserved-quantity availability, shortage handling and sequential transactional stock reservation saves. Duplicate BOM material lines reuse the same loaded documents so in-memory reservation changes are cumulative.
- Linked production-plan reservation handoff remains unchanged. Added regression coverage for query counts, session propagation, FEFO ordering and empty BOMs.


## Premium performance and efficiency — MR sample return re-entry read batching — 2026-12-11

- Batched original inventory-entry, product, recall and manufacturing-batch reads across all sealed sample-return allocations, rather than issuing separate lookups per allocation.
- Retained tenant-scoped models, transaction session, source-lot lineage and release eligibility checks, expiry/QC/market-release rules, and product+batch recall matching.
- Reused live documents for sequential transactional stock, aggregate-product and ledger writes; no writes were parallelised. Regression coverage verifies query counts and batch release checks.


## Premium performance and efficiency — MR sample issuance read batching — 2026-12-11

- Batched MR sample issuance reads across all requested lines: one tenant-scoped product query, one warehouse-lot query covering the requested product/batch scopes, and one field-bag query for eligible product+batch pairs.
- Reused loaded live documents across repeated request lines so in-transaction stock deductions, field-bag quantities and source-lot allocations accumulate correctly.
- Preserved expiry cutoffs, FEFO, approved QC, market-release checks, aggregate stock validation, batch isolation, lineage and cost calculations. Stock, field-bag and ledger writes remain sequential inside the existing transaction.
- Added regression coverage for query counts, duplicate-line accumulation, batch isolation and empty eligible-lot handling. Exact-head CI remains the acceptance gate.


## Premium performance and efficiency — linked production-plan reservation read batching — 2026-12-11

- Replaced per-reservation raw-material lot reads during linked-plan batch creation with one tenant-scoped query for the deduplicated reservation-entry IDs, retaining the active transaction session.
- Preserved all lot identity, warehouse, QC, quantity, reserved-balance and expiry checks; missing or ineligible lots continue to block creation.
- Kept reservation handoff and all transactional writes unchanged and sequential. Added regression coverage for the bulk query and removal of per-lot `findById` calls.


## Premium performance and efficiency — sales-order fulfillment product/history read batching — 2026-12-11

- Batched product metadata and finalized/posted challan history reads across all requested fulfillment lines rather than repeating one product lookup and one history query per line.
- Reused product records and precomputed physical/billable/free fulfillment totals by product while preserving the existing line-level stock-lot selection, FEFO and billing allocation behaviour.
- Warehouse lot reads, market-release checks and all fulfillment writes remain unchanged. Added query-count and aggregation regression tests.

## Premium performance and efficiency — BMR pharmacopoeia verification read batching — 2026-12-11

- Pre-execution BMR approval now bulk-loads the pharmacopoeia monographs matching all batch raw materials in one query rather than issuing one findOne() per material.
- Exact case-insensitive Ayurvedic and botanical name matching remains; blank material names still skip lookup, and returned entries are mapped to each material before evaluating unverified citations.
- The existing unverified citation response, explicit acknowledgement requirement, approver identity/timestamp, batch save and event emission are unchanged.
- Added unit coverage for query count, per-material matching, empty-name handling and escaped regex metacharacters. No writes or approval controls were changed.
- Increased only the MongoDB memory-server teardown timeout in customerPortalAuth.test.js to 30 seconds after the latest backend shard showed all 456 tests passing but teardown exceeded Jest's default five-second hook limit.

## Premium performance and efficiency — MR sample ROI independent-read parallelisation — 2026-12-11

- Assigned doctors, MR sample issuances, sample conversions and sample-handover evidence are now loaded concurrently in the MR sample ROI endpoint.
- Invoice lookup remains dependent on the returned doctor identities and retains its exact MR and doctor attribution filters; credit-note lookup remains dependent on invoice IDs.
- Preserved cost completeness, invoice/credit-note totals, response shape and the existing null ROI policy until sample attribution is formally configured.
- Extended route-test assertions for the four independent evidence reads and the dependent invoice read.

## Premium performance and efficiency — MR footprint-trail independent-read parallelisation — 2026-12-11

- Daily MR log, non-cancelled visit history and preferred-day doctor portfolio reads now run concurrently after the MR has been confirmed.
- Kept the MR existence check first, preserving 404 behaviour and avoiding unnecessary report reads for unknown MRs.
- Date handling, tenant-scoped model access, visit filters, counts and response structure are unchanged. Existing footprint integration coverage exercises the endpoint.

## Premium performance and efficiency — manufacturing analytics read parallelisation — 2026-12-11

- Five independent manufacturing batch-status counts now execute concurrently after date-filter validation.
- Raw-material and finished-goods valuation reads now execute concurrently because they use separate source collections.
- Preserved positive-stock filters, valuation calculations, daily snapshot upsert, historical snapshot selection, role-based value redaction and analytics response structure.
- Extended `manufacturingAnalyticsDateRange.test.js` with assertions for both valuation source reads.

## Premium performance and efficiency — MR field-intelligence read parallelisation — 2026-12-11

- MR coverage assignment and visit-history reads now execute concurrently.
- Focus-product definitions, monthly visits and eligible monthly orders now load concurrently using one shared month-start boundary.
- Preserved MR scope, active and validity filters, cancelled/draft exclusions, coverage matching, promoted-product counts, order/sales aggregation and achievement calculations.
- Added `mrFieldIntelligenceReadParallelism.test.js` to guard both independent-read groupings and their filters.

## Premium performance and efficiency — customer 360 outstanding-invoice read parallelisation — 2026-12-11

- Customer 360 now fetches outstanding invoice balances concurrently with its independent customer activity datasets after customer existence is confirmed.
- Preserved customer scope, invoice status/type filters, selected fields, balance calculations, credit-health scoring and response shape.
- Added `customer360ReadParallelism.test.js` to protect the concurrent read grouping.
- Corrected `bmrVerificationGate.test.js` fixtures to model the bulk PharmacopoeiaEntry.find read; production behaviour unchanged by this test-only correction.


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

- Parallelised independent product-catalogue and invoice-history reads in both the live demand forecast and its historical backtest.
- Retained all date windows, finalized-sale filters, box conversion rules, forecast calculations, backtest metrics and response fields.
- Added a deferred-query regression test that proves both reads start concurrently in each path; no forecast logic or stock writes changed.


## Premium performance and efficiency — doctor visibility-scope read parallelisation — 2026-12-11

- Parallelised the independent reporting-MR and caller-own-MR lookups after the existing hierarchy traversal.
- Preserved administrator bypass, hierarchy membership, explicit MR-ID precedence, email fallback and the resulting authorization scope.
- Added focused concurrency and access-scope regression tests; no permissions or data visibility rules were changed.


### 2026-12-11 — Premium efficiency: AI insights read parallelisation

- Parallelized the independent low-stock product, recent completed-batch and customer-order reads in the AI insights endpoint after permission checks and reporting-window calculation.
- Retained permission-based query suppression, existing filters/projections, signal calculations, aggregate-only external AI prompt and response shape.
- Added a regression guard for the parallel read grouping and recorded the change in `docs/archive/PERFORMANCE_ROADMAP.md`.
- Exact-head CI is required before this optimisation is considered verified.


### 2026-12-11 — Premium efficiency: raw-material list aggregation

- Scoped the live raw-material stock aggregation to the material IDs on the requested result page; empty pages no longer scan/group stock entries.
- Kept warehouse filtering, quantity/reservation arithmetic, legacy unpaginated arrays, simple mode, and enriched paginated response contracts unchanged.
- Started the page query and filtered count query concurrently; added tests for page-scoped aggregation and no-row query suppression.
- Documented the optimisation in `docs/archive/PERFORMANCE_ROADMAP.md`; awaiting exact-head CI verification.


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


### 2026-12-11 — Premium efficiency: stocktake creation reference reads

- Parallelised independent warehouse and deduplicated product lookups before stocktake draft creation.
- Retained tenant scoping, reference validation, stored names, error codes, document numbering and create semantics.
- Added a regression assertion for concurrent lookup grouping; exact-head CI remains required.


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

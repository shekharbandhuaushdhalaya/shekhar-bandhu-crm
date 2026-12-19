## 2026-12-09 — Phase 4: AI analytics metric governance and access controls

- Reworked AI query and ask handlers to validate prompt size and enforce financial, customer, inventory and manufacturing permissions before data access.
- Sales analytics now use finalized non-cancelled invoices, separate currencies, and avoid treating invoice amount as profit; unsupported profit, margin, COGS and GST queries return a governed-metric error.
- Corrected AI insight comparisons to equivalent month-to-date periods, use the Product `minReorder` schema field, exclude each batch from its own yield baseline, and use three completed months for customer order-frequency baselines.
- Omit unauthorized metric groups and send aggregate-only summaries to the external AI narrative model.
- Expanded the versioned metric dictionary to six definitions, with limitations and source/permission metadata.

## 2026-12-09 — Phase 4: sales return discovery

- Added permission-scoped sales return number search to Global Search.
- Added bounded (1–80 character), regex-literal server matching and exact-record deep links to the sales return workspace.
- Added regression coverage for literal metacharacters and oversized search terms.

## 2026-12-09 — Phase 4: versioned overdue-task escalation

- Added a versioned default reminder policy: immediate overdue alert to the assignee and a single escalation after 72 hours to the assigning user.
- Persisted reminder/escalation timestamps and policy versions; made both stages firm-scoped and idempotent across overlapping scheduler runs.
- Reset reminder state on task reschedule, reassignment and reopening, with dedupe keys scoped to the assignment and due-date generation.
- Added integration coverage for concurrent reminder creation, completed-task suppression and the 72-hour escalation.
- Configurable policy ownership and other reminder domains remain open.

## 2026-12-09 — Phase 4: metric governance, wider search and reminder reliability

- Corrected demand forecasting to use only the three completed UTC calendar months; exposed window bounds and no-history/limited-history coverage states.
- Expanded Global Search with permission-scoped GRN and dispatch results, in addition to manufacturing batches; dispatch links search all dates so historical results remain visible.
- Added a versioned metric dictionary API and AI Analytics glossary for finalized sales invoice amount and demand forecasting, with explicit currency, unit and calculation limitations.
- Made overdue-task reminders retry-safe and idempotent across overlapping workers using a unique firm-scoped notification event key.
- Added regression tests for forecast boundaries/coverage, metric metadata and overdue reminder concurrency.
- Broader search sources, full KPI reconciliation/backtesting, policy-versioned escalation, cross-firm acceptance and final exact-head CI remain open.

## 2026-12-09 — Phase 4: permission-scoped manufacturing batch search

- Added manufacturing batch-number results to Global Search for users with `manufacturing:view`.
- Added bounded, regex-escaped server-side batch matching while preserving existing firm authorization, status filtering and pagination.
- Added deep links from search results to the filtered BMR Production Runs tab.
- Confirmed all three required CI/security workflows passed on the merged Phase 3 baseline; physical QR, staging lifecycle/recall rehearsal and quality-owner acceptance remain open.

## 2026-12-09 — Phase 4 kickoff: explainable demand forecasting

- Corrected demand forecasting to use finalized, non-cancelled sales and a consistent box-based unit for demand and stock comparison.
- Legacy invoice lines derive boxes from units and packing only when an explicit box count is absent; incomplete lines do not invent demand.
- Removed the undocumented 10% growth uplift. Forecasts now disclose the three-calendar-month moving-average method and return separate historical, average, projected and advisory reorder values.
- Added focused forecast regression tests and `docs/archive/PHASE_4_ACCEPTANCE_CHECKLIST.md`.
- Phase 3's last verified Project Quality and CodeQL workflows passed; the Dependency/Secret Security workflow remains blocked by 3 critical and 18 moderate backend transitive dependency advisories. Fresh CI is required after the Phase 4 implementation commits.
- No dependency manifests, lockfiles or production stock/financial records were changed.

## 2026-12-09 — Phase 3 manufacturing lifecycle cockpit kickoff

- Added a tenant-scoped, read-only batch lifecycle cockpit joining BMR approval, production stages, QC specification/test evidence, independent QA disposition, market release, QR issue/revocation, line clearance, dispensing, retention samples, open deviations/CAPA, recall records, finished stock and linked challans.
- The cockpit returns bounded source evidence and explicit snapshot blockers. It cannot approve, release, post stock or alter source records; the transactional market-release workflow remains authoritative.
- Added a Lifecycle Cockpit action and evidence modal to the manufacturing workspace, with responsive scrolling and explicit read-only messaging.
- Added route regression coverage and a Phase 3 acceptance checklist. No package manifests, lockfiles or dependencies were changed.

## 2026-12-09 — MR posted collection visibility

- MR My Day now includes actual active customer receipt records for currently assigned, approved Doctor accounts with explicit Doctor-to-Customer links and directly assigned chemist, stockist, institution and distributor IDs that resolve to Customer records.
- Collection promises remain separate and are never represented as posted receipts; receipt links open the exact payment record.
- Cash receipts are excluded unless the signed-in user has cash access. The endpoint requires payment:view, returns only a bounded set of today's receipts, resolves assignments against Customer records (never names), and uses tenant-scoped models.
- Added regression assertions for account-link attribution, cash filtering, source navigation and promise/receipt distinction.

## 2026-12-09 — Phase 2 exact financial ledger navigation

- Party-ledger rows now carry source type and linked invoice reference so workspaces can navigate to authoritative financial records rather than a generic list.
- Customer and vendor payment entries open the exact payment detail using a validated, tenant-scoped, cash-permission-aware read-only endpoint.
- Customer and vendor credit/debit-note entries open the exact note record; invoice entries open the corresponding invoice search.
- Added focused service tests for source identifiers and cash-entry filtering. No dependency manifests or lockfiles were changed.

## 2026-12-09 — Phase 2 source navigation and validation

- Added Customer 360 activity links to the selected Sales Workspace order and relevant invoice, challan, dispatch, return and payment workspaces.
- Added supplier GRN/return links to the associated GRN workspace, with search and status deep-link support.
- Added regression coverage for supplier source routes and GRN deep-link filters.
- Validation on `024dcae5b319afa3a5ce3ebab5057101e1cc838b`: backend ESLint/Jest, frontend typecheck/unit tests/web export and CodeQL passed; Gitleaks and frontend npm audit passed. Backend npm audit remains failing on 3 critical and 18 moderate dependency advisories.

## 2026-12-09 — Phase 2 workspace integration

- Extended Customer 360, supplier, MR and inventory activity histories with read-only source-record timelines.
- Expanded Approval Centre live counts to include MR expense and supplier-return approvals with source-matched permission scope.
- Added regression coverage for supplier activity chronology, inventory movement query safety and approval queue permission boundaries.
- CI on the implementation commit: CodeQL, backend lint/Jest and frontend typecheck/unit tests/web build passed; backend npm audit remains failing on existing critical/moderate dependency advisories.

## 2026-12-09 — Integrated supplier history

- Vendor detail now presents procurement milestones separately from posted supplier financial ledger activity.
- PO, GRN and supplier-return events are sourced from their authoritative records; receipt/return events are not treated as ledger postings.

## 2026-12-09 — Supplier procurement timeline

- Added a read-only vendor activity endpoint for purchase orders, goods receipts and supplier returns.
- Added a procurement timeline to vendor details and regression tests for source scoping and chronology.

## 2026-12-09 — MR and inventory activity timelines

- Added an MR My Day timeline for visits, collection commitments and active sales orders, with explicit distinction between commitments and posted payments.
- Added a read-only, permission-scoped recent StockLedger feed to inventory reconciliation.
- Added query validation and regression coverage for recent movement filters and results.

## 2026-12-09 — Customer 360 partial-load recovery

- Added an accessible retry action for Customer 360 activity-load failures.
- Kept the existing request-sequencing and unmount guards so retries cannot apply stale responses to another selected customer.

## 2026-12-09 — Supplier financial timeline

- Added a permission-aware recent supplier-ledger activity section to vendor details using the existing read-only Vendor ledger API.
- Preserved server-side firm scoping and cash-access filtering; no financial records are created or changed.
- Added explicit loading, empty and error states.

## 2026-12-09 — Phase 2 Customer 360 fulfillment timeline

- Extended Customer 360 activity history with linked sales challans, invoices and dispatches from the existing read-only order enrichment response.
- Preserved source event dates and invoice amounts in the backend response; timeline events are deduplicated and date-sorted.
- Added regression coverage for linked fulfillment records and their timeline fields.

## 2026-12-08 — Phase 2 Unified Business Workspaces

- Expanded customer details into a permission-aware 360 view with orders, the existing posted party ledger, customer-filtered sales returns and a recent activity timeline. Ledger access remains read-only and honours server-side cash visibility.
- Added a permission-filtered Approval Centre that routes users to existing doctor, MR, procurement, GRN/QC, manufacturing, sales-return, bank-verification and compliance review modules. Source modules retain all decision authority and audit controls; live aggregate queue counts are not yet implemented.
- Replaced the web-only MR My Day selector with the shared responsive selector so manager users can select representatives on mobile as well as web.
- Kept the existing inventory control workspace and reconciliation view; no duplicate stock-control screen was introduced.
- Phase 2 remains in progress pending a tenant/permission-scoped approval aggregation API, broader transaction event coverage and role-specific mobile/web acceptance.

## 2026-12-08 — Phase 1 integration verification and bank review queue fairness

- Confirmed all required workflows passed on `60710bc328fb4e4c208dc46037d0132ec89654f0`: Project Quality, CodeQL, and Dependency/Secret Security.
- Backend lint/Jest, frontend typecheck/unit tests/web export, both dependency audits and Gitleaks completed successfully.
- Bank reconciliation now fetches pending and exception review queues independently with separate bounded limits and explicit partial-result indicators, preventing a large exception backlog from hiding pending statement lines.
- Phase 1 remains subject to finance-owner policy/settlement decisions, legacy-data reconciliation, field/mobile and staging UAT, physical quality evidence, and recovery/restore drills.


### Phase 1 — explicit quota authority and commission safety
- Removed category-derived MR doctor sample quotas from both visit and direct handover routes. A configured whole-unit quota is required; only firm administrators/owners can set it. MR nominations and resubmissions cannot set quota policy, and the doctor form hides the setting from field users.
- Removed the legacy sales-target report's hard-coded 5% commission fallback and caller-supplied rate override. It reports gross finalized invoice activity while clearly marking commission as unavailable until approved policy and payout reconciliation are implemented.
- Added regression coverage for unconfigured sample quota blocking and the legacy commission report's no-invented-payout contract. Latest full CI verification passed on `60710bc328fb4e4c208dc46037d0132ec89654f0` (Project Quality, CodeQL, Dependency/Secret Security).

### Phase 1 — require an approved MR sample quota
- Removed category-based sample quota defaults (A/B/C) from both visit-linked and direct doctor handover paths. A doctor must have an explicit whole-unit monthly quota configured before any sample handover can consume stock. Missing policy returns a conflict without consuming field-bag stock or creating an issuance.
- Only firm administrators/owners can change the quota; assigned MRs cannot self-authorise a higher sample allowance. Negative and fractional quota values are rejected. The doctor form now makes the required explicit limit clear.

### Phase 1 — remove legacy invented commission payout
- The legacy sales-target commission report no longer defaults to 5% or accepts a caller-supplied rate. It reports finalized invoice activity separately and returns commission as unavailable until an approved effective-dated policy and reconciled payout workflow exist.
- Invalid/incomplete month-year filters are rejected; the report groups by stable agent identity where available and does not expose raw internal errors.

### Payment approving authority
- Payment entry captures the authenticated signed-in user as the approving authority. The server derives the authority identity and timestamp from the authenticated session; client-supplied names are not trusted. Payment details display the recorded authority and approval time. Legacy records without approval metadata are clearly marked as not recorded.
### Bank statement authority verification gate
- Every imported bank statement line is visible in a bounded review queue with pending, verified-posted, or exception status.
- Finance authorities with `payment:create` permission must verify a line against an existing active ledger payment before it is marked posted/reconciled; the reviewer, timestamp, match basis, and notes are retained.
- Lines not found in the ledger can be marked as exceptions with a substantive reason. This does not create a payment or ledger entry; the normal finance posting workflow remains responsible for posting after party/source-document details and approvals exist.
- Previously matched legacy lines remain visible for explicit verification. Suggestions remain non-posting and never satisfy the verification gate by themselves.
## 2026-12-08 — Phase 1: controlled bank reconciliation review and confirmation

- Bank statement/payment matching remains suggestion-only and is explicitly marked incomplete when either bounded scan reaches its 2,000-row safety limit.
- Candidate matching is indexed by direction and cents, preserves the one-cent tolerance, prioritises exact references and avoids suggesting one ledger payment against multiple statement lines.
- Manual confirmation requires an active payment, matching direction/amount plus exact reference or the permitted date window, authenticated reviewer identity and substantive review notes.
- Confirmation uses a transaction, conditional unmatched-row update, tenant-scoped uniqueness and conflict responses to prevent duplicate payment assignment under concurrency. It does not create, reverse or post a ledger transaction.
- Added API regression tests for bounded scans, successful confirmation, mismatched evidence, already-reconciled payments, missing review evidence and concurrent update conflicts.
- Full CI verification is running on the resulting branch commit; do not treat the change as accepted until all workflows pass.

## 2026-12-08 — Phase 1: commission policy approval governance

- Added commission policy view/manage/approve permissions.
- Commission rules now retain pending/approved/rejected lifecycle, maker-checker identities and timestamps.
- Added firm-scoped API endpoints for policy listing, proposal, independent approval and rejection.
- Prevented self-approval, invalid rates/slabs and overlapping approved effective periods; policies remain inactive until approval.
- Added regression tests. Commission payout remains unavailable until approved policy semantics and finance reconciliation are connected.

## 2026-12-08 — Phase 1: accepted-stock supplier returns

- GRN items retain the exact inventory-entry or raw-material-entry ID created by the receipt.
- Supplier returns now distinguish rejected quantities (not inwarded) from accepted stock later returned after QC release.
- Accepted-stock return requests require a verified GRN, exact source entry, current QC approval, valid expiry and available quantity; finished products also require market release and no recall.
- Physical dispatch atomically reduces the exact source entry and aggregate product stock where applicable, writes an OUT ledger movement, respects raw-material production reservations, and marks the supplier return dispatched. Dispatch eligibility is rechecked inside the transaction.
- Regression tests cover accepted-stock request creation and finished/raw-material dispatch; backend lint/Jest, frontend checks/build, CodeQL, dependency audits and Gitleaks all passed on commit `a01855983ddb81e2038b2041e927a1566220cb60`.

## 2026-12-08 — Phase 1: accepted-stock supplier returns

- GRN lines now retain the exact raw-material or finished-product inventory entry created at receipt.
- Supplier returns distinguish rejected quantities (never inwarded) from accepted stock (already in inventory).
- Accepted-stock return requests require the original lot to remain QC-approved, unexpired and, for finished products, market-released and not recalled. Raw-material reservations are respected.
- Physical dispatch now atomically decrements the exact source entry and aggregate product stock where applicable, writes an OUT stock ledger movement, and marks the supplier return dispatched. The operation is idempotent and rechecks stock eligibility at dispatch time.
- Rejected-quantity return behaviour remains unchanged because rejected goods were never posted to usable stock.

## 2026-12-08 — Phase 1: controlled MR sample return re-entry and legacy lineage exceptions

- Added an independent-QC `returned_to_warehouse` disposition for sealed MR samples only. It requires a different quality approver, an independent same-firm witness, evidence reference, exact original inventory entry and warehouse, matching batch/packing/expiry, current market release, no recall and current manufacturing release where applicable.
- The receipt updates the original inventory lot, product aggregate and stock ledger in one transaction; damaged, expired, recalled or untraceable returns remain blocked.
- MR field-bag exception reporting now separately identifies missing source-lot allocation lineage, so legacy records can be reconciled rather than silently treated as traceable.
- Updated regression coverage for valid source-lot re-entry, missing-lineage rejection and legacy field-bag records.

## 2026-12-08 — Phase 1: preserve MR sample source allocations

- Retain exact source inventory-entry and warehouse allocation, expiry, manufacturing, release and purchase-cost evidence in MR field bags.
- Consume source allocations by lot during doctor handovers and preserve the exact split in visit-linked issuance records.
- Return stock by exact source allocation into quarantine records; reject reusable returns and doctor handovers for legacy field-bag quantities whose source lineage cannot be proven.
- Recalculate field-bag and returned quantities' weighted cost from the remaining/returned source lots, rather than carrying a stale average after partial consumption or return.
- Added regression coverage for source references, partial return persistence and legacy-lineage fail-closed behaviour.

## 2026-12-08 — Phase 1: persist exact inventory lot on posted Challans

- Challan inventory posting now snapshots the exact InventoryEntry selected for the transactional stock deduction.
- Preserve production batch, manufacturing unit, manufacture/expiry dates, market-release state and explicit purchase-rate basis on each posted Challan line.
- Add concurrency-workflow regression assertions proving the source inventory entry and lot dates survive posting.

## 2026-12-08 — Phase 1: reject unsupported sales-return resolutions

- Sales returns no longer accept `replacement` as a completed resolution until an explicitly linked and approved replacement Sales Order workflow exists.
- The same guard is enforced again when posting older or manually-created drafts, preventing silent return posting without the promised replacement fulfilment.
- Cash/bank refunds remain explicitly separate from payment reversal and require a dedicated authorised refund workflow.
- Added service-level regression tests for both unsupported resolutions.

## 2026-12-08 — Phase 1: preserve sales-return source-lot lineage

- Snapshot the original inventory-entry reference, production batch, manufacturing unit, manufacture/expiry dates, market-release state and purchase-rate basis on returned lines.
- Carry source-lot metadata into the QC-hold inventory entry instead of creating an untraceable batch-label-only stock slot.
- Block saleable QC approval when source lineage is unverified, expiry is missing/invalid/expired, the source lot was not market-released, or the linked production batch no longer satisfies release checks.
- Add regression coverage for missing lineage and missing expiry; CI verification passed on `60710bc328fb4e4c208dc46037d0132ec89654f0`; remaining acceptance gates are listed in the Phase 1 audit.

## 2026-12-08 — Workspace navigation overflow controls

- Added accessible left/right arrow controls to shared workspace tab strips when the pill list exceeds the viewport.
- Arrow actions scroll the tab strip by a viewport-relative page; controls appear/disappear at the relevant scroll boundaries.
- Added regression assertions for the controls and scroll behavior.

## 2026-12-08 — Public batch verification requires a valid expiry date

- Public QR scans now fail closed with `EXPIRY_UNKNOWN` when a batch has no valid recorded expiry date; a QC-approved and released batch is not presented as verified without this consumer-critical field.
- Added regression coverage for missing expiry while preserving recalled, revoked and expired status precedence.
- Physical label inspection, legacy data reconciliation and manufacturer UAT remain required.

## 2026-12-08 — Sales fulfillment and collection reconciliation view

- Added a bounded read-only finance report correlating finalized sales invoices with direct- and challan-linked dispatch/delivery records, posted returns and QC disposition, finalized customer credit notes, and active payment allocations.
- Added discrepancy flags for partial dispatch/delivery, returns awaiting/failing QC, missing dispatch batch references, credit-note overages and payment-allocation mismatches.
- Avoided foreign-currency payment comparisons where payment records do not establish a comparable currency.
- Added regression tests for challan-linked dispatch/returns, partial delivery, QC disposition, credits, payment allocations, currency safety, bounded pagination and empty results.
- The report is advisory only; refunds/chargebacks, controlled posting corrections and staging/field UAT remain separate acceptance gates.

## 2026-12-08 — Operator reconciliation for uncertain idempotent requests

- Added a firm-scoped administrator/owner queue for requests left in `needs_review` after an interrupted mutation.
- Require an explicit committed/not-committed decision, substantive reason, operator identity and reconciliation reference; transitions are conditional and audited on the idempotency record.
- Resolved keys remain permanently non-replayable; the middleware returns a conflict rather than automatically repeating an uncertain stock or finance mutation.
- Added a compound queue index and regression coverage for access control, bounded queue output, evidence validation and concurrent resolution.
- CI passed; production-like crash-window and operator UAT remain required.

## 2026-12-08 — Enterprise MR hierarchy and customer lifecycle

- Added tenant-scoped configurable sales hierarchy seats for area/territory, regional, zonal, national and custom reporting levels.
- Added sequential superior approval for MR doctor nominations, duplicate review, 48-hour SLA, delegation, return-for-correction/resubmission and auditable decisions.
- Added superior-controlled territory, reporting-line and doctor-book transfers with effective-dated assignment history and transaction-backed audit.
- Restricted hierarchy and doctor-book access to the caller's reporting subtree; only firm admins/owners retain organisation-wide scope.
- Added distinct B2C, B2B and Doctor/HCP directory segmentation, with HCP profiles kept separate from debtor ledgers by default.
- Added MNC operating-model guidance, KPIs and staging UAT gates. CI must pass on the integrated branch before merge.

## 2026-12-08 — Source-batch MR sample COGS traceability

- Added explicit per-box/per-piece purchase-rate basis to inventory entries; legacy/unknown basis is never inferred.
- Added an inventory UI editor for purchase rate and basis.
- Propagated verified weighted-average per-box cost through MR field bags, visit-linked and direct sample issuance, exact batch allocations and quarantined returns.
- Updated MR profitability to report sample COGS only when every visit handover and source allocation is traceable and verified; unknown legacy rates remain unavailable.
- Added regression coverage for rate conversion, weighted averaging, missing-cost handling, visit-linked issuance grouping and return cost retention.

## 2026-12-08 — Phase 1 MR controls verified

- Merged RWA-012 witnessed MR sample-return destruction and RWA-013 finance-referenced approved expense claim reversal into `audit/production-readiness`; `main` was not changed.
- CI for the feature PRs passed: 217 backend Jest suites, 1,144 backend tests, backend ESLint, frontend TypeScript/unit tests/web export, CodeQL, backend/frontend dependency audits and Gitleaks.
- Remaining Phase 1 gaps include source-batch cost propagation, safe return-to-warehouse/reissue, damage/expiry/recall reconciliation, owner-approved commission/quota policy, offline/geofence evidence and full invoice-to-dispatch/collection/returns reconciliation. Staging/field UAT remains required.

## 2026-12-08 — Controlled MR expense claim reversal

- Added a terminal reversed state for approved MR expense claims, with a finance journal/settlement reference, substantive reason, reversing actor and timestamp.
- Enforced separation from both the original submitter and original approver and guarded the transition with optimistic concurrency.
- Added audit logging, reversed status filtering, an API client method and an admin UI reversal flow.
- Blocked legacy approved claims without both submitter and approver identities pending a controlled finance migration policy.
- Clarified that the feature records a claim correction only; it does not move money or post a ledger journal automatically.
- Added regression tests for validation, state conflicts, maker-checker and concurrent reversal.

## 2026-12-08 — MR sample return quality disposition

- Added a firm-scoped, paginated quality queue and quality-authorised terminal disposition for quarantined MR sample returns.
- Required a separate approver and a third-party witness who is an active member of the same firm.
- Recorded destruction method, reason, evidence reference, approver and witness with optimistic concurrency and audit logging.
- Kept all returned samples outside saleable inventory; warehouse re-entry remains intentionally unsupported pending source-lot lineage and independent reinspection.
- Added regression coverage for maker-checker, firm membership, evidence validation and duplicate/concurrent disposition attempts.

# Changelog

### Real-world operations hardening — 2026-12-08
- Reject malformed, empty, zero, negative and fractional MR sample allocation/consumption lines before stock mutation; fail closed on fractional legacy stock balances and do not silently skip invalid lines.
- Restrict MR field-bag allocations to QC-approved, explicitly market-released, non-expired inventory with a traceable batch number.
- Block doctor handovers from recalled field-bag batches and persist the actual batch/quantity split on visit and direct issuance records.
- Add batch-specific MR sample return records: decrement the exact field-bag lot transactionally, preserve server-derived expiry and condition evidence, and hold returned stock in quarantine pending quality disposition.
- Generate the BMR batch QR label after independent QC signoff; public scans remain `NOT_RELEASED` until the separate independent market-release gate passes.
- Add regression coverage for sample-line validation, batch genealogy, recall blocking, pre-release QR status and QR activation after market release.

All notable changes to this project are documented here. This project uses the Keep a Changelog format and Semantic Versioning.

## [Unreleased]

- Fail closed on raw-material lots with missing expiry dates during manufacturing availability checks, production-plan approval, batch reservations and both dispensing submission and independent verification.
- Added regression coverage proving unknown-expiry raw material cannot be reserved for a new batch or approved in a production plan.

- Added a firm-scoped, admin/owner-only MR sample-stock exception queue with bounded results and explicit truncation metadata.
- Added regression coverage for recall matching by product plus batch, expiry exceptions, missing batch lineage and quarantined-return isolation.

### MR sample handover and record-scope integrity
- Closed the monthly quota bypass in direct MR-to-doctor sample issuance by reserving quota atomically in the same transaction as field-bag consumption and issuance/conversion writes.
- Reject zero, negative, fractional and invalid-date direct sample handovers before stock mutation; respect explicitly configured zero doctor quotas in the visit flow.
- Removed caller-supplied sample cost and selling-price/MRP fallback from direct handovers; source-batch COGS remains unknown until it can be traced through the field bag.
- Enforced MR self-scope on ID-addressed MR detail, update and deactivation routes; added regressions for cross-MR denial.
- Added tests for quota reservation, invalid quantities and incomplete sample-cost evidence. Fresh branch-head CI is required before treating these changes as verified.
### MR financial reporting integrity
- Replaced visit-declared order values in MR DCR, dashboard, leaderboard and incentive reporting with finalized invoice sales net of finalized customer credit notes; enquiry values remain separate.
- Removed default monthly sales targets and hard-coded commission slabs; incentive payouts remain unavailable until an approved policy is configured.
- Removed fabricated sample-cost and ROI calculations; profitability is explicitly incomplete until verified sample costs and commission policy are recorded.
- Updated MR reporting tests and UI labels to distinguish enquiries, invoiced sales and unavailable profitability.
- Updated MR sales-performance and incentive scorecards to use net invoiced sales and configured targets; removed fallback commission payouts and exposed incomplete profitability explicitly.

### Medical Representative audit-preserving lifecycle
- Replaced destructive visit and pending-expense deletion with reasoned cancellation records; visits with sample handovers cannot be cancelled until sample reconciliation is complete.
- Made visit sample handovers immutable through ordinary edits and added expense submitter identity, maker-checker approval and optimistic review-state checks.
- Added a manager rejection-reason modal, a cancelled-expense filter state, and reason-required expense-cancellation API support.
- Excluded cancelled visits and unapproved expenses from selected operational reporting totals; approved expense deletion now requires a controlled reversal.
- Visit cancellation now updates the visit and reverses its PJP target/adherence in the same transaction, unless another active same-doctor visit still satisfies that target.
- Unified the legacy MR analytics leaderboard with invoice-backed sales and cancellation-aware field metrics.

### Medical Representative sample quota integrity
- Replaced read-before-write monthly sample quota checks with an atomic tenant-scoped monthly reservation inside the visit/sample-consumption transaction.
- Added service and concurrent integration regressions; preserved quota rejection details and rejected a single request above the full monthly allowance.
- Historical category fallback quota values were removed; sample handover now requires an explicit whole-unit quota configured by an authorised administrator/owner.
- First-use monthly counters are seeded conditionally from historical visit sample details so legacy handovers remain part of the quota calculation.

### Medical Representative field-operations hardening
- Added reusable MR record, body-selector and query-selector access guards; applied self-scope to ID-addressed field records and organisation-role checks to cross-MR reporting and approval routes.
- Added focused regression coverage for own-record access, cross-MR denial, malformed identifiers and manager-only aggregate access.
- Corrected MR leave approval status persistence. CI verification for this milestone is pending.
- Scoped doctor matrix and event views to the caller's MR identity unless an explicitly privileged organisation role requests an unfiltered view.
- Updated MR removal confirmation and success feedback to describe history-preserving deactivation; added a frontend regression assertion.

### Project roadmap
- Reorganised the complete project into three business-outcome phases: Business Operations Foundation; Manufacturing, Quality and Traceability; and Intelligence, Automation and Production Readiness.
- Added `docs/archive/PROJECT_DELIVERY_ROADMAP.md` with detailed workstreams, dependencies, phase exit criteria and execution order; aligned `project.md` to the master roadmap while preserving historical production-readiness verification evidence.


### Real-world scenario hardening
- Added the real-world MR field-operations scenario track: territory/account assignment, approved tour plans, attendance, doctor visits, follow-ups, batch-tracked sample handover, order capture, expense approval, offline retries and manager oversight.
- Corrected MR tour-plan status persistence and GPS coordinate edge cases, including valid zero-valued coordinates and invalid latitude/longitude ranges.
- Extended the MR real-world audit after inspecting `medicalRepService.js`: daily/leaderboard/profitability metrics currently treat visit-declared order amounts as sales and use fallback target, commission and sample-cost values. These are not ledger-backed or policy-approved figures; realised revenue, commission and ROI must be derived from posted orders/invoices/collections and reversals, with explicit configured policy values.
- Closed the fail-open MR self-scope gap: unmapped and conflicting identities are denied, and authenticated self-scope middleware now covers all 24 routes carrying an MR identifier. Added tests for missing, mismatched and conflicting MR identity. Replaced destructive MR deletion with auditable deactivation, linked-user session revocation and assignment closure while preserving visit, attendance, expense, tour-plan and sample history. Updated route fixtures to use valid ObjectId-shaped MR identifiers. Routes addressed by visit/expense/assignment IDs or query selectors still require a full scope review; concurrent sample quotas, sample-ledger reconciliation, geofence evidence, sample returns/recalls and posted-order sales attribution remain open. CI verification is pending.
- Added a scenario-driven operational review covering multi-firm access, role separation, procurement/GRN, concurrent inventory, manufacturing exceptions, QC/release, batch traceability, dispatch/returns, finance retries and disaster recovery.
- Added firm-membership validation for internal-audit assignments and manufacturing training-record operators, plus tenant-scoped validation of the audit location reference.
- Reworked inventory reconciliation to compare stored and ledger-only lots in tenant-scoped database aggregations, bound returned discrepancy details, expose full counts and mark capped scans incomplete.
- Added an explicit `needs_review` state for idempotent requests abandoned for more than 15 minutes; ambiguous mutations are not automatically replayed. Invalid supplied idempotency keys now return HTTP 400.
- Added regression tests for quality-audit tenant references, reconciliation scale/isolation/truncation, and idempotency recovery; CI verification is pending.
- Hardened Razorpay checkout verification to fetch provider payment state and record only captured INR payments at the exact captured amount; overpayments remain unallocated customer credit.
- Added stale webhook claim recovery with per-attempt tokens, and explicitly ignore `order.paid` payloads that lack the payment entity while requiring the `payment.captured` event for posting.
- Removed the undeclared Razorpay SDK runtime import and use a bounded request to the fixed provider API host.
- A controlled operator workflow for resolving uncertain idempotency outcomes and production-like reconciliation query-plan verification remain outstanding.
### Manufacturing traceability
- Completed batch QR traceability: the QR is issued only after finished-product QC approval and independent market release, printed with a label on the BMR, and resolves to the approved consumer-facing medicine and batch details.
- Added regression coverage for QR issuance, firm/batch token scoping, release eligibility, revocation and safe token-hash persistence; documented the staging scan and recall/expiry/revocation acceptance checks.

### Reliability and operations
- Added a daily encrypted off-site MongoDB backup workflow using a dedicated self-hosted Linux runner and an rclone crypt remote, with local/remote verification, retention and deduplicated failure/recovery alerts. Runner, secret and storage setup remain deployment prerequisites.
- Added checksum-verified local backup retention pruning with explicit production confirmation and regression coverage for invalid archives, symlinks and paired checksum deletion.
- Added release/rollback procedure and CSP report-only header regression tests for Vercel and Nginx.
- Escaped all dynamic BMR print HTML fields, validated the generated QR image source, and kept BMR retrieval available when QR rendering fails so issuance can be retried.

### Security
- Rate-limited MFA login/setup verification and self-service MFA disable attempts to reduce TOTP brute-force exposure.
- Rate-limited password-reset request and completion endpoints to reduce reset-code brute force and email-abuse exposure.
- Replaced payment gateway and webhook raw exception responses with controlled errors and sanitized webhook failure codes.
- Added regression tests for MFA attempt throttling and payment gateway error-response privacy.

### Security
- Enabled quality, CodeQL and dependency/secret security workflows on the active `audit/**` branches.
- Hardened password recovery with HMAC-hashed, expiring, attempt-limited reset codes and one-time atomic consumption.
- Added report-only Content Security Policy and complementary browser security headers to the Vercel and Nginx frontend configurations.
- Escaped dynamic credit/debit note print content and restricted signature image sources to safe HTTPS or raster data URLs.
- Improved request throttling order and authentication-related protections.

### Reliability and operations
- Added accessible offline-state feedback and safer socket listener/cache-invalidation lifecycle handling.
- Memoized the sidebar and top header, stabilizing drawer callbacks to reduce avoidable navigation-shell renders.
- Added development-time database index verification and documented database backup, verification, and guarded restore procedures.
- Added health and readiness endpoint verification coverage.
- Made upload caching revalidate files instead of treating mutable upload URLs as fresh for a full day.
- Added sanitized frontend error-boundary diagnostics; remote crash reporting remains a deployment/integration task.

### User experience and accessibility
- Improved form labels and input semantics in audited GRN, incoming-QC, and QC-signoff workflows.
- Standardized the medical-representatives creation action in the list toolbar.
- Replaced browser/native alert dialogs in payment creation and gateway settlement flows with shared toast feedback for validation, success, and errors.
- Reconciled the loading and sticky-header audit against the shared `DataTable` skeleton and header behavior; removed obsolete list-toolbar violations from the UI conformance baseline.
- Hardened Sales Intelligence refresh handling so overlapping requests cannot apply stale results or update state after unmount.
- Hardened dashboard MR & Field analytics against stale date-range responses and state updates after tab unmount.
- Made dashboard pull-to-refresh single-flight, surfaced refresh failures, and prevented refresh state updates after unmount.
- Extracted the reusable dashboard pulse metric into a dedicated dashboard component module.
- Extracted dashboard pipeline, activity feed, low-stock and expiry widgets into `DashboardOverviewWidgets.tsx`, and monthly sales and ledger charts into `DashboardFinancialWidgets.tsx`; reduced the dashboard route by approximately 510 lines overall.
- Added regression tests to keep dashboard overview and financial widgets isolated from the route module.
- Added expandable, permission-filtered workspace groups and accessible child-route controls to the shared Sidebar used by desktop navigation and the mobile More drawer.
- Hardened Compliance, Medical Representatives and Campaigns request lifecycles against stale responses and unmounts; added an actionable retry button for partial Compliance data-load failures.
- Added focused screen-reliability regression tests and reduced the dashboard hard-coded-colour baseline from 18 to the measured 10 remaining occurrences.
- Invalidated pending Medical Representative My Day workboard requests when the screen unmounts.
- Improved Receivables Ageing failure recovery with a retryable initial-load state, visible refresh errors, and non-blocking toast feedback for pagination and bill allocation.
- Hardened AI Analytics request and settings lifecycles, preventing duplicate queries, stale responses, and state updates after unmount.
- Replaced Inventory Dispatch status-update and deletion alerts/silent failures with shared toast feedback and duplicate-submit protection.
- Hardened Purchase Requisitions against duplicate review/draft submissions and stale supplier-quotation responses after modal changes.
- Hardened warehouse address entry against stale postal-PIN lookups and duplicate save/delete submissions.
- Reconciled production-readiness findings with the implemented per-firm rate limiter and the current raw-input conformance baseline.
- Replaced native alert-based document-opening feedback with platform URL handling and toast feedback.
- Improved login recovery, field navigation, placeholder text, and unsupported security-claim copy; migrated login and recovery labels to the shared FormField component.
- Replaced hand-built contact interaction, credit/debit-note creation and payment action buttons with accessible shared WorkspaceButton controls.
- Added an accessible label and hint to the Medical Representative sample-quantity increment control.
- Updated dashboard drilldown regression coverage to follow the extracted DashboardPulseMetric component rather than assuming its implementation remains in the route.
- Hardened GRN list/detail request sequencing and unmount cleanup; invalidated incoming-QC list and pagination requests when the screen unmounts.
- Improved screen-reader announcement of the current user role.

### Maintenance
- Fixed three frontend TypeScript import errors surfaced by the first branch-triggered CI run: the missing `WorkspaceError` import in Receivables Ageing and missing React Native `Alert` imports in GST Returns and purchase-invoice attachment flows.
- Corrected a stale dashboard accessibility test after component extraction and resolved the newly detected UI-conformance deviations in login, contacts, credit notes and payments.
- Removed duplicate Docker, ignore, and font-license files.
- Reduced UI conformance drift in the audited screens and updated the production-readiness audit.

### Verification
- Phase 1 is complete on `audit/production-readiness`. Commit `5bdc05057139e09bd0bf250787ac0ae763263d9d` passed project quality (backend ESLint/Jest, frontend TypeScript/tests/web export), CodeQL, both npm dependency audits, Expo tooling verification and Gitleaks. This is not a release certification; deployment validation remains Phase 3.


### Phase 2 verification update — 2026-12-07
- Fixed the geofenced MR visit test's unmocked Permanent Journey Plan lookup to keep the unit test isolated from a live database.
- Verified commit `f726884fd9f88650a11c2ba2aadd8577b38f62e8`: backend ESLint and Jest (204 suites, 1,052 tests), frontend TypeScript/tests/web export, CodeQL zero-open-alert enforcement, both npm audits and Gitleaks all passed.
- Added regression tests for MFA TOTP timing-safe comparison (including all three permitted time steps), print HTML escaping and signature image URL allowlisting, and password-reset expiry, failed-attempt increments, maximum-attempt handling, successful completion, session revocation and replay rejection.
- Extracted the credit/debit-note print HTML escaping and signature image allowlist into a focused utility with direct tests.
- Completed Phase 2 on `10b3fb6c68473a22e0e17714016a9402e0ad3575`. GitHub Actions runs `47857014638` (project quality), `47857014940` (CodeQL), and `47857014561` (dependency and secret security) all passed: backend ESLint/Jest (204 suites, 1,059 tests), frontend TypeScript/tests/web export, CodeQL zero-open-alert enforcement, both npm audits and Gitleaks.


### MR finance correctness
- Prevented MR invoiced-sales KPIs from mixing foreign-currency invoices and credit notes into INR totals; retained per-currency breakdowns without inventing exchange-rate conversions.
- Added regression coverage for mixed-currency MR sales and credit-note attribution.


### MR field-stock safety
- Blocked MR sample allocation from warehouse lots and doctor handover from MR field-bag stock when expiry is missing or unknown.
- Scoped recall screening by both product and batch identifiers to prevent cross-product batch-label collisions.
- Added regression coverage for unknown-expiry stock exclusion and exact product-plus-batch recall matching. Full warehouse/MR stock exception reconciliation remains in progress.


### Public batch expiry verification — 2026-12-08
- Public QR verification now fails closed with `EXPIRY_UNKNOWN` when a released batch has missing or invalid expiry evidence; it cannot appear as verified based on QC and market release alone.
- Added regression coverage and updated the project roadmap and real-world scenario audit.
- Verified PR #143 on `audit/production-readiness`: backend ESLint/Jest, frontend typecheck/unit tests/web export, CodeQL zero-alert gate, both dependency audits and Gitleaks passed. Physical BMR label inspection, legacy expiry reconciliation and manufacturer/staging UAT remain pending.
- Confirmed the operator idempotency-reconciliation queue and invoice-to-dispatch/collection exception report are already present on the integration branch; stale PRs #134/#135 are not required to introduce those implementations.


### MR location evidence hardening
- Validate GPS ping coordinates, speed and accuracy; correctly accept valid zero coordinates.
- Bound retained MR location breadcrumbs to 500 points and expose explicit truncation metadata instead of allowing unbounded growth.
- Preserve unknown accuracy as unknown, accept pings only during active attendance, and ensure check-in/check-out timestamps are server-owned.
- Add regression coverage for invalid coordinates, bounded retention and client timestamp spoofing. Client-reported GPS is still supporting evidence, not proof of physical presence.

### Consolidated working branch — 2026-12-08
- Created `project/production-readiness` from the verified integration tip after PR #144 merged; this is now the single long-lived branch for all future project work.
- Reviewed older feature branches for content already present and closed stale duplicate PRs #131–#135 instead of merging their divergent historical snapshots.
- Retained `main` untouched. The older `feat/ui-gaps-qa-colours` branch has divergent UI snapshots; any useful remaining changes must be selectively ported after review, not merged wholesale.


### Bounded bank reconciliation suggestions
- Cap each bank-statement and active-payment scan at 2,000 records, using stable date/ID ordering and a one-record lookahead.
- Return explicit completeness and truncation metadata; partial suggestions are visibly marked and cannot be mistaken for a complete reconciliation.
- Keep suggestions read-only: no ledger posting or automatic match confirmation is performed.
- Add API regression tests for capped and complete scans.

## 2026-12-09 — Phase 3 cockpit permission isolation

- Hardened the read-only batch lifecycle cockpit so linked challan, dispatch and invoice records are queried only when the signed-in firm role also has the corresponding `challan:view`, `dispatch:view` or `invoice:view` permission.
- Manufacturing visibility alone no longer exposes customer names, commercial dispatch details or invoice amounts through the batch cockpit. The underlying source workflows remain authoritative.
- No dependencies or lockfiles were changed. Regression/CI verification for this commit remains pending.

## 2026-12-09 — Phase 2 engineering completion review

- Consolidated the Customer 360, Supplier 360, exact financial drilldown, MR posted-receipt attribution, Approval Centre and inventory movement work as the completed engineering scope for Unified Business Workspaces.
- Updated the Phase 2 acceptance checklist to distinguish repository implementation evidence from live business UAT; desktop/mobile role rehearsals, cross-firm checks and business-owner sign-off remain explicitly open.
- No dependency manifests or lockfiles were changed. Existing backend dependency advisories remain outside this phase's scope and are documented rather than silently bypassed.

## 2026-12-09 — Phase 3 recall/release concurrency and evidence hardening

- Added a permanent batch-level recall hold written in the same transaction as recall creation and inventory containment.
- Market release now rejects existing recall records/holds and revalidates current approved specification, line clearance, material dispensing/genealogy, packaging reconciliation, retention sample, calibration and deviation evidence inside the release transaction before stock is marked saleable.
- Added regression coverage for recall/release concurrency and transaction evidence revalidation.
- Recorded Phase 3 implementation evidence separately from staging and quality-owner acceptance. Final-head CI is running; backend npm audit currently reports 3 critical and 18 moderate existing dependency advisories. No dependency manifests or lockfiles were changed.

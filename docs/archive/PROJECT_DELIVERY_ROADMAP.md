
### Phase 1 — explicit quota authority and commission safety
- Removed category-derived MR doctor sample quotas from both visit and direct handover routes. A configured whole-unit quota is required; only firm administrators/owners can set it. MR nominations and resubmissions cannot set quota policy, and the doctor form hides the setting from field users.
- Removed the legacy sales-target report's hard-coded 5% commission fallback and caller-supplied rate override. It reports gross finalized invoice activity while clearly marking commission as unavailable until approved policy and payout reconciliation are implemented.
- Added regression coverage for unconfigured sample quota blocking and the legacy commission report's no-invented-payout contract. The implementation commit `60710bc328fb4e4c208dc46037d0132ec89654f0` passed all required CI workflows; the latest documentation-only commit is undergoing fresh validation.

### Phase 1 — require an approved MR sample quota
- Removed category-based sample quota defaults (A/B/C) from both visit-linked and direct doctor handover paths. A doctor must have an explicit whole-unit monthly quota configured before any sample handover can consume stock. Missing policy returns a conflict without consuming field-bag stock or creating an issuance.
- Only firm administrators/owners can change the quota; assigned MRs cannot self-authorise a higher sample allowance. Negative and fractional quota values are rejected. The doctor form now makes the required explicit limit clear.

### Phase 1 — remove legacy invented commission payout
- The legacy sales-target commission report no longer defaults to 5% or accepts a caller-supplied rate. It reports finalized invoice activity separately and returns commission as unavailable until an approved effective-dated policy and reconciled payout workflow exist.
- Invalid/incomplete month-year filters are rejected; the report groups by stable agent identity where available and does not expose raw internal errors.
### Finance reconciliation delivery note — 2026-12-08

The Phase 1 finance work now includes a bounded bank reconciliation review API and explicit manual confirmation of evidence-backed matches. It does not automatically post money or create ledger entries. Scan caps are visible as incomplete results; confirmation is tenant-scoped, transactional, reviewer-attributed and guarded against duplicate payment assignment. API tests cover normal confirmation and key conflict paths. Staging validation with the deployed MongoDB topology and finance-owner acceptance remain exit gates.

# Shekhar Bandhu CRM — Master Five-Phase Improvement Roadmap

**Working branch:** `project/production-readiness`  
**Status:** Active master delivery plan  
**Purpose:** Organise all remaining improvements into five sequential delivery phases. Earlier three-domain phase sections below remain a detailed scope inventory; the five-phase plan at the top is the authoritative execution order.

## Approved five-phase execution order

| Phase | Name | Main outcome | Exit condition |
|---|---|---|---|
| 1 | Business Process Integrity | Reconcile sales, dispatch, delivery, returns, procurement, inventory, collections and finance; close critical transaction and stock-lineage gaps | Normal, partial, reversal, retry and concurrency scenarios reconcile to authoritative records |
| 2 | Unified Business Workspaces | Customer 360, MR My Day, approval centre, inventory control centre and transaction timelines | Role-based users can complete common tasks without assembling status across separate modules |
| 3 | Manufacturing and Quality Excellence | Connected batch cockpit, BMR evidence, QC/QA, release, genealogy and recall | Full batch lifecycle passes automated and controlled staging rehearsal |
| 4 | Intelligence and Automation | Universal search, reminders, escalation, policy automation and actionable analytics | Automated actions are permission-safe, explainable and auditable |
| 5 | Enterprise Readiness and Acceptance | Multi-company onboarding, mobile/offline, scale, security, backup/restore, monitoring, deployment and UAT | Named business owners accept the workflows and operational recovery evidence is recorded |

**Execution rule:** Complete Phase 1 before beginning Phase 2, and continue sequentially. Each phase includes backend, frontend, data integrity, tenant/role controls, regression tests and documentation. CI success is necessary but does not substitute for staging, physical or business-owner acceptance.

## Delivery principles

1. Deliver one cohesive phase at a time. Do not jump between unrelated workstreams.
2. Audit existing routes, models, services, screens and tests before changing or duplicating functionality.
3. Complete backend, frontend, mobile, permissions, tenant isolation, data migration and documentation work required by each scenario.
4. Treat stock, money, manufacturing, quality approvals and audit history as controlled state transitions—not generic CRUD.
5. Add negative, tenant-isolation, role, retry, concurrency and regression tests where applicable.
6. Never weaken tests or CI baselines just to obtain a green result.
7. Update `project.md`, `CHANGELOG.md`, this roadmap and the real-world scenario audit as work progresses.
8. A phase is complete only when its exit criteria are met, all required CI workflows pass on the exact phase commit, and environment-dependent acceptance evidence is recorded separately.
9. Keep `main` untouched unless the user explicitly authorises a merge.
10. Do not claim AYUSH/GMP/legal compliance from software implementation alone; obtain responsible quality/regulatory review and deployment evidence.

## Master roadmap at a glance

| Phase | Business outcome | Scope | Current status |
|---|---|---|---|
| 1 — Business Operations Foundation | Reliable daily business operations | CRM, MR field operations, sales, procurement, inventory, dispatch, finance, tenancy and operational controls | Engineering implementation substantially complete and CI green; exact-lot sales/sample/supplier-return controls, authority bank verification, idempotency recovery and exception reporting are implemented. Formal exit remains blocked on legacy data reconciliation, owner-approved finance policy/settlement, cross-domain acceptance and staging/field/restore evidence |
| 2 — Unified Business Workspaces | Role-based, connected daily work | Customer 360, MR My Day, permission-aware approval entry point, inventory control workspace and transaction timelines | Engineering substantially implemented — customer/supplier timelines, MR My Day, inventory movement feed, permission-scoped approval counts, partial-load recovery and exact source links for customer/vendor ledger payments and credit/debit notes are in place. MR My Day now includes actual posted receipts for explicitly linked customers of approved assigned doctors and directly assigned chemist, stockist, institution and distributor customer records; collection promises remain separate. Final CI/security verification and role-specific responsive/mobile UAT remain; see `docs/archive/PHASE_2_ACCEPTANCE_CHECKLIST.md` |
| 3 — Manufacturing and Quality Excellence | Controlled, traceable medicine lifecycle | BOM, planning, raw materials, BMR, QC/QA, CAPA, equipment, training, batch QR, release, recall and regulatory records | Engineering and all required CI/security workflows passed on merged baseline `a93cf564adc50487d884540478669467efab321e`. Transactional recall hold and release-evidence revalidation are in place. Staging lifecycle rehearsal, physical QR scan, mock recall reconciliation, role UAT and quality-owner sign-off remain. |
| 4 — Intelligence and Automation | Measurable, explainable business decisions | Analytics, profitability, forecasting, reminders, escalation and policy automation | **In progress** — completed-UTC-month forecasting with coverage labels, permission-scoped batch/GRN/dispatch/sales-return search, a versioned initial metric dictionary and firm-scoped idempotent overdue-task alerts and a versioned 72-hour escalation to the task assigner are implemented. Metric expansion/backtesting, remaining search domains, configurable policy ownership and exact-head CI/owner acceptance remain. |
| 5 — Enterprise Readiness and Acceptance | Operable, recoverable and accepted production service | Multi-company onboarding, mobile/offline, scale, security, backup/restore, monitoring, deployment, training and UAT | Later phase — real environment and owner acceptance evidence required |

---

## Phase 2 — Unified Business Workspaces delivery (2026-12-08)

- Customer detail now acts as a role-aware 360 workspace: it combines customer orders, the existing read-only posted party ledger (subject to `payment:view` and the server's cash-access filtering), customer-filtered sales returns (subject to `salesreturn:view`), and a date-sorted recent activity timeline. The workspace does not create or mutate ledger entries.
- Added a permission-filtered Approval Centre entry point for doctor onboarding, MR field/expense governance, procurement, GRN/incoming QC, manufacturing sign-offs, sales-return disposition, bank verification and compliance. It routes users to the authoritative source modules; it does not invent queue counts or bypass their approval, maker-checker or audit controls.
- MR My Day now uses the shared responsive selector on web and native mobile, so authorised managers can select a representative on both clients.
- The inventory workspace already provides stock, transfer, warehouse and ledger tabs, summary totals, dead-stock/expiry visibility and a separate reconciliation view; this was retained rather than duplicated.
- The Approval Centre client calls `GET /workspace/approval-summary` and displays returned live counts where configured, with a graceful unavailable state. The backend summary route filters each queue by the caller's permissions; its model queries execute inside the authenticated firm AsyncLocalStorage context and the tenant plugin adds the active `firmId` filter. Regression tests now assert the active firm context as well as permission-scoped queue selection. Source modules remain authoritative for every decision.
- Customer timeline order links now use a dedicated `viewOrderId` parameter that selects the Orders tab and highlights the exact order without invoking the existing `orderId` website-fulfilment flow (which prepares a draft challan). Customer challan links use `viewChallanId`, load the authorised challan by ID even when it is outside the first list page, and highlight it without initiating a mutation. Dispatch links carry the dispatch number as a search term plus `viewDispatchId`; the existing permission- and tenant-scoped dispatch search loads the matching record and highlights the exact ID in the dispatch workspace. Sales-return links use a validated `returnId` query filter, fetch the exact authorised return record even outside the first page, and highlight it without opening a QC or posting action. These read-only history links do not start stock, fulfilment, return posting or QC workflows.
- Phase 2 remains in progress. Customer 360 has read-only exact-record drilldowns for sales orders, challans, dispatches, sales returns, payments and credit/debit notes; finalized invoice events open the invoice list by invoice number. Vendor financial ledger events now open their exact payment or note source and purchase invoices by reference. Vendor procurement events expose their source routes, MR My Day distinguishes collection commitments from posted receipts and shows exact receipt links for currently assigned approved doctors with explicitly linked customer accounts; cash receipts remain hidden without cash access. Inventory control has a tenant-scoped stock-movement feed. Approval Centre counts are permission-scoped and execute in authenticated firm tenant context. Remaining engineering work is focused validation of collection attribution and regression coverage for exact source navigation. Role-specific web/mobile acceptance remains a separate exit gate.

## Phase 1 — Business Operations Foundation

**Outcome:** Staff can run ordinary day-to-day operations reliably, from customer/account management through field activity, orders, stock movement, dispatch, collections and returns.

### 1. CRM and account lifecycle
- Review customer, doctor, chemist, stockist, supplier and contact records.
- Validate firm-scoped ownership, duplicate detection, status changes, contact history and activity timelines.
- Support follow-up ownership, reminders, escalation and auditable reassignment.
- Prevent cross-firm references and unauthorised access to another user's or territory's records.

### 2. Medical Representative field operations
- Complete MR onboarding, activation/deactivation and effective-dated territory/account assignments.
- Validate manager-approved tour/PJP plans, attendance, visit check-in/out and privacy-aware location evidence.
- Support doctor/chemist/stockist visit outcomes, approved product detailing, follow-ups and offline retry.
- Make sample allocation, monthly quota reservation, handover, acknowledgement and return batch-aware and transaction-safe; exact source inventory-entry/warehouse/expiry/manufacturing/cost allocations now flow through field bags, doctor handovers and quarantined returns. Legacy bags without lineage fail closed. Sealed returns can re-enter only the exact original released lot after independent QC and a witnessed stock-ledger receipt. Supplier returns distinguish rejected GRN quantities from accepted stock; accepted stock is removed from the exact original inventory lot only on approved physical dispatch.
- Ensure visit edits cannot silently alter sample consumption or erase activity history.
- Route expenses through policy validation and maker-checker approval, preserving reversal history.
- Attribute actual sales and commissions only to valid posted commercial records and configured policies—not visit-entered estimates.
- Review every route addressed by MR, visit, expense, assignment or query IDs for firm, role and self-scope enforcement.
- Deliver manager views for coverage, overdue follow-ups, samples, expenses and actual order performance.

### 3. Sales, orders and customer fulfilment
- Review quotations, orders, pricing, discounts, credit limits, approvals and stock availability.
- Support partial fulfilment, backorders, dispatch retries, cancellations, returns and credit notes.
- Prevent duplicate orders, dispatches and financial postings under retries or concurrent requests.
- Preserve order-to-invoice-to-dispatch-to-payment traceability.

### 4. Procurement and inventory
- Validate purchase requisitions/orders, supplier controls, partial GRNs, excess/damaged/rejected quantities and supplier returns.
- Reconcile warehouse, finished-goods and raw-material ledgers.
- Enforce atomic stock reservation/issue/transfer, FEFO, expiry, quarantine and recall blocking.
- Ensure interruption and retry cannot create duplicate or negative stock.
- Bound reconciliation workloads and make truncated results explicitly incomplete.

### 5. Finance and operational controls
- Reconcile invoices, captured payments, receipts, customer credits, refunds, returns, GST documents and outstanding balances.
- Handle duplicate/out-of-order provider webhooks and ambiguous request outcomes safely.
- Add controlled operator resolution for transactions marked `needs_review`.
- Verify roles, maker-checker controls, firm membership, audit history and operational reporting.

### Phase 1 exit criteria
- The complete CRM-to-order-to-dispatch-to-collection flow works for normal and exception scenarios.
- MR workflows pass access-scope, quota concurrency, sample lifecycle, expense and offline/retry tests.
- Procurement and inventory remain consistent under concurrent issue, partial receipt, transfer, return and recall.
- Sales, collections and returns reconcile to posted records.
- No known critical cross-firm or privilege-escalation path remains in the reviewed workflows.
- Backend/frontend/mobile checks and all required CI workflows pass on the phase completion commit.
- Staging evidence is recorded for integrations and workflows that cannot be validated in CI.

---

## Phase 3 kickoff — connected batch lifecycle evidence (2026-12-09)

- Added `GET /batch-productions/:id/cockpit`, a tenant-scoped, read-only aggregation of batch/BMR state, production-stage progress, approved QC specification and latest mandatory-test status, QA disposition, market release, QR issue/revocation state, line clearances, material dispensing, retention samples, open deviations/CAPA, recall records, finished-stock release flags and linked challan/dispatch documents.
- The cockpit bounds related record reads, validates the batch ID, returns a not-found result for inaccessible/nonexistent batches, and does not mutate source records. It reports explicit evidence blockers and labels the result `EVIDENCE_SNAPSHOT_ONLY`; the transactional market-release endpoint remains the sole release authority.
- Added the manufacturing-workspace Lifecycle Cockpit action and a read-only evidence modal so operators can inspect connected records without jumping between unrelated tabs.
- Added focused route tests for malformed IDs, tenant-scoped not-found behavior and evidence/blocker reporting.
- Added `docs/archive/PHASE_3_ACCEPTANCE_CHECKLIST.md` for formula, material lot, BMR, QC/QA, QR, genealogy, recall, tenant, role, concurrency and physical-label rehearsal.
- This is the first Phase 3 increment, not a phase completion claim. Further work must validate exact lot genealogy, material issue/consumption reconciliation, equipment calibration and training at execution time, physical QR/BMR output, recall reconciliation and staging lifecycle rehearsal.

## Phase 3 — Manufacturing, Quality and Traceability (reclassified under the five-phase plan)

**Outcome:** Each medicine batch is controlled from approved formulation and raw-material issue through production, quality approval, market release, dispatch and public verification.

### 1. Product, BOM and production planning
- Validate product/formula masters, units of measure, approved BOM versions and effective dates.
- Snapshot the approved BOM at plan/batch creation so later edits cannot rewrite historical production inputs.
- Validate capacity, material availability, lot eligibility and reservations.
- Handle shortages, substitutions, rejected/expired raw materials, cancellations and reservation release with audit evidence.

### 2. BMR and shop-floor execution
- Validate BMR generation, stage sequencing, line clearance, actual quantities, yields, losses and deviations.
- Record operator identity, qualification/training status, equipment identity and calibration status.
- Prevent skipped mandatory stages and unauthorised edits after sign-off.
- Preserve correction and rework history; require deviation/CAPA workflows where configured.

### 3. QC, QA and release
- Validate sampling plans, specifications, test results, failed tests, invalidations and retests.
- Keep QC approval distinct from independent QA/market release.
- Enforce role separation, electronic sign-off evidence and immutable actor/time/reason history.
- Prevent failed, quarantined or unreleased batches from becoming saleable or dispatchable.

### 4. Batch QR and end-to-end traceability
- Generate the firm-and-batch-scoped QR label in the BMR after independent QC signoff; retry deterministic issuance when the BMR is reopened or reprinted.
- Keep public verification separate: a QC-approved but unreleased batch scans as `NOT_RELEASED`; only independent market release changes the scan to `VERIFIED`.
- Test printed labels, token/hash handling, consumer-field allowlists, recalled/expired/revoked outcomes and cross-firm isolation.
- Validate public scans for valid, unknown, expired, recalled, revoked and superseded batches.
- Link batch genealogy to raw-material lots, production records, finished stock, dispatch and customer destinations.
- Support recall initiation, affected-stock blocking, customer/dispatch identification and closure evidence.

### 5. Quality systems and compliance records
- Validate deviations, CAPA, complaints, change control, internal audits, training, equipment maintenance and calibration.
- Ensure controlled documents have versions, effective dates, review/approval history and obsolete-document controls.
- Map configurable records and controls to requirements confirmed by the organisation's quality/regulatory personnel.

### Phase 3 exit criteria
- A representative batch can be followed from approved BOM and raw-material lots through BMR, QC, QA release, finished stock, dispatch and consumer QR verification.
- Invalid, expired, recalled, quarantined and unreleased materials/batches are blocked at every relevant transition.
- Every controlled transition has authorised actor, timestamp, reason and immutable/reversal evidence.
- Batch genealogy and recall simulations reconcile affected stock and destinations.
- Cross-firm, role-separation, concurrency and failure/retry regression suites pass.
- Physical BMR/QR label and scan workflows pass staging/manufacturing UAT.
- Quality/regulatory owners approve applicable procedures and records; software tests alone do not constitute compliance certification.

---

## Phase 4 — Intelligence, Automation and Production Readiness (reclassified under the five-phase plan)

**Outcome:** Management can make decisions using trustworthy data, and the application can be deployed, monitored, recovered and maintained responsibly.

### Phase 4 kickoff — explainable demand forecasting (2026-12-09)

The first Phase 4 increment audits and corrects the existing demand forecast rather than introducing a new, duplicate analytics surface:

- Only finalized, non-cancelled sales invoices contribute to demand.
- Sales and current stock are compared in boxes; legacy lines can derive boxes from quantity and packing when explicit box count is absent.
- The projection uses a three-calendar-month moving average and removes the previous undocumented 10% uplift.
- The response states its unit and forecast method, and exposes historical total, monthly average, projected demand and advisory reorder quantity as distinct values.
- Added focused regression tests for the query basis, box conversion, no arbitrary uplift and incomplete legacy lines.

This is an advisory estimate, not a purchase order, reservation or accounting valuation. Staging must validate the product stockLevel unit against physical inventory before any automated replenishment action is considered. The complete scope and exit evidence are tracked in `docs/archive/PHASE_4_ACCEPTANCE_CHECKLIST.md`. All three required workflows passed on the merged Phase 3 baseline; Phase 4 forecasting and global-search commits are tracked separately and need fresh CI on the feature head.

### 1. Management intelligence
- Consolidate role-appropriate dashboards for sales, collections, receivables, inventory, manufacturing, quality and field operations.
- Define metric dictionaries and drilldowns so every KPI has a traceable source and calculation.
- Separate enquiries, quotations, booked orders, invoiced sales, dispatched sales, collections, returns and credit notes.
- Calculate gross margin and profitability from approved cost, invoice, return and expense data.
- Use effective-dated target and commission policies; never treat fallback constants or visit-entered amounts as realised results.

### 2. Forecasting and automation
- Add demand/replenishment and expiry-risk forecasting with transparent assumptions and human review.
- Automate reminders for overdue follow-ups, receivables, approvals, expiring stock, calibration and training.
- Add exception queues for reconciliation differences, ambiguous idempotent outcomes and failed integrations.
- Keep automated actions idempotent, permission-checked and auditable.

### 3. Performance, accessibility and maintainability
- Profile critical API, aggregation, dashboard and mobile flows using production-like datasets.
- Add indexes only with query-plan and write-cost evidence.
- Review pagination, bounded queries, caching, request cancellation and offline synchronisation.
- Complete accessibility, responsive layouts, UI consistency and technical-debt follow-ups without weakening conformance checks.

### 4. Security and resilience
- Maintain authentication, MFA, password recovery, rate limiting, tenant isolation, secure file handling and public data minimisation.
- Keep CodeQL, dependency audits, secret scanning, lint, type checks and regression suites in required CI.
- Verify secrets/configuration, health/readiness checks, deployment gates and incident alert routing.
- Configure encrypted off-site backups, checksum verification, retention and access separation.
- Perform and document real restore drills; verify recovery objectives with business owners.
- Test release, rollback, database migration and disaster-recovery procedures.

### 5. Deployment and adoption
- Complete staging UAT with role-based test scripts and representative operational data.
- Train administrators, managers, sales/MR teams, warehouse operators, production and quality staff.
- Publish user guides, support/escalation ownership, release notes and incident procedures.
- Obtain business, security, operations and quality sign-off before production release.

### Phase 4 exit criteria
- Management KPIs reconcile to underlying operational and financial records.
- Forecasts and automated actions disclose assumptions, ownership and audit history.
- Performance and accessibility targets are measured and accepted.
- All required CI/security checks pass on the release candidate.
- Monitoring, alert routing, backup delivery and restore drills are evidenced in the target environment.
- Staging UAT, training, rollback rehearsal and named operational ownership are complete.
- Production release is authorised by the organisation's responsible owners.

---

## Existing work and sequencing

- Historical application-reliability Phase 1 and security/correctness Phase 2 evidence remains documented in `docs/archive/PRODUCTION_READINESS_PHASE_PLAN.md`; it is retained as completed engineering groundwork, not confused with the new business-outcome phases.
- Existing Phase 3 backup, CSP, health-check and rollback repository work is retained and will be validated during Master Phase 3.
- Batch QR traceability is existing implementation to preserve and validate in Master Phase 2, not a reason to restart the feature.
- The scenario-by-scenario findings and evidence ledger remain in `docs/archive/REAL_WORLD_SCENARIO_AUDIT.md`.
- Latest known MR issues and the visit-declared sales/profitability attribution risk are tracked in the scenario audit and must be addressed in Master Phase 1.
- Do not call a master phase complete based only on prior CI green status; run the complete current phase suite against its final commit.

## Immediate execution order — 2026-12-09

### Phase 1 — Business Process Integrity: close remaining engineering and acceptance gaps
1. Keep the completed controls intact: exact-lot inventory and return lineage, supplier-return posting, bank statement authority verification, payment approver audit, MR hierarchy/quota safeguards, sample return/re-entry, idempotency exception handling and invoice-to-dispatch/collection reconciliation.
2. Complete the remaining safe engineering work only where the source records, permissions and accounting semantics are explicit; do not infer missing legacy lot/cost data or financial policy.
3. Obtain finance-owner decisions for effective-dated commission/quota policy and the refund/chargeback settlement process. Do not activate rates or mark refunds settled without those decisions and a verified settlement workflow.
4. Reconcile legacy field-bag/sample lineage and purchase-cost records through controlled migration evidence.
5. Run staging rehearsals for procurement/GRN, partial and damaged receipts, accepted-stock supplier returns, sales dispatch/returns, sample re-entry, bank verification, payment gateway/webhooks and recovery/restore.
6. Close field/mobile privacy, anti-spoofing and operational UAT; record quality/finance/operations owner acceptance separately from CI.

### Phase 2 — Unified Business Workspaces: complete the connected daily-work experience
1. Implement a read-only, tenant-scoped approval aggregation API. Each queue must be permission-filtered server-side, bounded, source-attributed and explicit about partial results; the API must never approve, post or mutate source records.
2. Connect the Approval Centre to live pending counts and deep links for doctor governance, purchase requisitions, GRN verification, sales-return QC disposition and bank statement verification. The new read-only `/api/workspace/approval-summary` endpoint computes counts only for users with the corresponding decision permission, scopes doctor requests to the current/delegated approver, and leaves all decisions in the source modules. MR expenses, incoming QC, BMR and compliance remain source-workspace links without aggregated counts until their distinct action queues and scopes are modelled.
3. Complete Customer 360 transaction coverage across orders, challans, invoices, dispatches, posted ledger entries, payments/allocations and returns/credit notes, with each category hidden unless the caller has its corresponding permission. Keep cash visibility server-enforced.
4. Add consistent transaction timelines and cross-links from customer, supplier, MR and inventory workspaces to their authoritative source records. Do not duplicate mutable financial or stock state in summary views.
5. Complete responsive web/mobile UAT for MR My Day, Approval Centre, Customer 360 and inventory control centre; verify loading, empty, partial-failure, retry and large-list states.

### Sequencing after Phase 2
- Phase 3 is Manufacturing and Quality Excellence: BOM/planning, BMR, QC/QA, independent market release, QR label/scan, genealogy, recall and quality-system validation. Manufacturing lifecycle work is not a substitute for Phase 2 workspace delivery.
- Phase 4 is Intelligence and Automation.
- Phase 5 is Enterprise Readiness and Acceptance.

**Current verified branch:** `project/production-readiness` at `2a6a3246ee6ea559cfdd92d6c92ff4a476ffe750`.
**Current CI:** Project Quality, CodeQL and Dependency/Secret Security all completed successfully on that exact SHA.
**Phase 1 status:** Engineering implementation is substantially complete, but operational sign-off remains blocked by finance-owner decisions, legacy-data reconciliation, staging/field rehearsals and recovery/restore evidence. A green CI run does not waive these gates.
**Phase 2 status:** In progress. A read-only, tenant-context-aware approval summary now returns live pending counts for doctor approvals, purchase requisitions, GRN verification, sales-return QC disposition and bank verification, filtered by each decision permission. The Approval Centre displays those counts and filters decision queues by action permission. Customer 360, cross-platform MR My Day selection and the existing inventory workspace are present; broader customer transaction coverage, additional workflow-specific queue aggregation and role-specific workspace UAT remain.


## Phase 2 — Customer fulfillment timeline extension (2026-12-09)

- Customer 360 now expands each visible sales order into its linked sale challans, invoices and dispatch records using the existing authoritative order enrichment endpoint.
- The order endpoint now selects and returns the source dates and invoice amount needed for an accurate timeline; it remains read-only and permission-gated by `order:view`.
- The customer timeline merges those fulfillment events with posted party-ledger activity and sales returns, filters undated records, deduplicates source IDs, sorts newest first and shows up to 20 events.
- Added a backend regression test proving the customer order response carries linked challan, invoice and dispatch records with their dates and amounts.
- This closes the Customer 360 sales-fulfillment history gap. It does not yet provide full transaction timelines in supplier, MR and inventory workspaces or make the source records themselves clickable from the timeline.


### Phase 2 — supplier financial activity (2026-12-09)

- Vendor details now show a recent supplier-ledger activity timeline for users with `payment:view`.
- The view uses the existing read-only Vendor party-ledger endpoint, preserving server-side firm scoping and cash-access filtering; it does not calculate balances or post payments locally.
- Loading, empty and failure states are explicit. Purchase-order/GRN/supplier-return source-event drilldowns and MR/inventory timelines remain follow-up work.


### Phase 2 — Customer 360 resilience (2026-12-09)

- Added a visible, accessible retry action when one or more customer activity sources fail to load. Retrying re-fetches the role-permitted order, ledger and return sources without changing source records.
- Existing request sequencing and unmount protection prevent stale responses from overwriting a newly selected customer.


### Phase 2 — MR and inventory activity timelines (2026-12-09)

- MR My Day now combines today's source visit records, collection commitments and active sales orders into a newest-first activity view. Collection promises are explicitly labelled as commitments and are not presented as posted receipts.
- Inventory reconciliation now includes a recent movement feed from the append-only StockLedger, with movement type, quantity, running balance, warehouse, reference, batch and timestamp. The feed is read-only and uses the existing `inventory:view` permission and tenant-scoped ledger model.
- Added strict query allowlisting, identifier validation and a capped result limit to the recent movement endpoint, with regression tests for malformed filters.
- Phase 2 remains open for role-specific UAT, mobile acceptance, supplier PO/GRN/return source drilldowns, and any additional approval queue counts whose actual authority and delegation scope is verified.


### Phase 2 — supplier source-document timeline (2026-12-09)

- Vendor details now show a chronological procurement history containing purchase orders, goods-received notes and supplier returns.
- The read-only endpoint scopes all three source collections to the selected vendor and current tenant, validates the vendor identifier, selects only timeline fields and caps each source query at 20 records.
- Added regression coverage for vendor scoping, event chronology, key source details and invalid identifiers.


### Phase 2 — integrated supplier procurement history (2026-12-09)

- Vendor detail now combines a procurement timeline (PO, GRN, supplier return) with its separate posted financial ledger timeline.
- This keeps operational procurement milestones distinct from posted financial activity and avoids treating receipt or return events as ledger postings.


### Phase 2 — workspace timelines and approval queue coverage (2026-12-09)

- Customer 360 activity includes linked sales orders, challans, invoices, dispatches, posted ledger activity and sales returns, with retry handling for partial source failures.
- Vendor details expose separate read-only procurement (PO, GRN, supplier return) and posted financial ledger histories. Procurement history is available under `vendor:view`; financial history requires `payment:view`.
- MR My Day combines visits, collection commitments and active orders; collection promises are explicitly not treated as posted receipts.
- Inventory reconciliation shows recent append-only stock movements with batch, warehouse, reference, quantity and running balance. Its feed uses `inventory:view`, tenant-scoped StockLedger records, validated filters and a bounded result size.
- Approval Centre live counts now include doctor onboarding, MR expenses (organisation admins/owners only, matching the source queue scope), purchase requisitions, GRN verification, supplier return approvals, sales-return QC and bank statement verification.
- Added backend regression coverage for customer fulfillment enrichment, supplier timeline scoping/chronology, recent stock movement filters, MR-expense reviewer scope and supplier-return queue counts.

### Phase 2 — remaining completion gates

- Supplier operational drilldowns are visible as a consolidated timeline; direct navigation from each timeline event to its source record remains a usability enhancement.
- Additional incoming QC, BMR and compliance queue counts are intentionally not fabricated until their exact actionable record scopes and reviewer authority can be modelled safely.
- Role-specific web/mobile UAT, small-screen acceptance, large-list/performance checks and real operator workflow sign-off remain required before Phase 2 is declared complete.
- The latest CodeQL, backend lint/Jest and frontend typecheck/unit-test/web-build jobs passed. Backend dependency audit still fails on existing critical/moderate transitive vulnerabilities; major-version dependency upgrades require a separate compatibility-tested change.

### Phase 3 — lifecycle cockpit permission isolation (2026-12-09)

The connected batch cockpit now resolves the current firm's effective role permissions and conditionally queries challan, dispatch and finalized invoice sources only when the caller has the matching view permission. This prevents `manufacturing:view` from implicitly granting commercial/customer visibility. No source record is mutated and the cockpit remains an evidence snapshot, not a release authority. Focused regression coverage and required CI on the resulting commit are still pending; this change is not yet accepted as verified.


### Phase 4 increment — permission-scoped manufacturing batch search (2026-12-09)

Global Search now searches manufacturing batch numbers only for users with `manufacturing:view`. The server uses a bounded 1–80 character query, escapes regex metacharacters, composes the search with the existing status filter, and retains authenticated firm scoping and pagination. Selecting a result opens the Manufacturing BMR Production Runs tab with a batch-number search parameter; the tab reloads the matching server-side page and preserves the filter while paging. This is read-only discovery, not a new permission path. Route-level regression tests and all required CI workflows on the feature head remain acceptance tasks.


### Phase 4 progress update — 2026-12-09

- Forecast window corrected to three completed UTC calendar months; current partial-month and future invoices are excluded. Coverage metadata distinguishes no history, limited history and three-month observed history.
- Global Search now covers manufacturing batches, GRNs and dispatches only through existing permission-gated endpoints. Dispatch deep links bypass the screen's default current-month date filter so an older search result remains discoverable.
- A versioned metric dictionary (`docs/METRIC_DICTIONARY.md`) and authenticated metadata endpoint define finalized sales invoice amount and demand forecast, including currency/unit limitations and advisory status. The AI Analytics workspace can display these definitions.
- Overdue task alerts now use a unique firm-scoped deduplication key and retry-safe task marker update, preventing duplicate reminders across overlapping hourly checks.
- New regression coverage exists for completed-month forecasting, metric definitions, batch search and overdue reminder concurrency. Final exact-head CI, cross-firm/role integration coverage, policy-versioned escalation and business acceptance remain open.


### Phase 4 reminder policy update — 2026-12-09

The existing hourly overdue-task checker now applies policy `task-overdue-reminder@1.0.0`: notify the assignee when overdue; after 72 hours, send one escalation notification to the assigning user when that recipient differs from the assignee. The escalation does not reassign the task or change its status. Both stages use firm-scoped unique event keys; the task stores reminder/escalation timestamps and policy versions. Rescheduling, reassignment and reopening reset the markers and create a new deduplication generation. Configurable policy ownership and other reminder domains remain out of scope for this increment.


### Phase 4 search coverage update — 2026-12-09

Global Search now includes sales returns for users with `salesreturn:view`. The server validates a 1–80 character search term, escapes regular-expression metacharacters and matches the return number within the existing authenticated, firm-scoped route. Selecting a result opens the exact return record by its validated ObjectId. Purchase orders, approvals and audit events remain future search sources until their destination and access contracts are verified.


### Phase 4 AI analytics governance update — 2026-12-09

The AI `/query` and `/ask` routes now validate prompt size, enforce domain permissions before data access, use finalized non-cancelled sales, and group amounts by month and currency. Profit, margin, COGS and GST liability are explicitly not governed and return a clear error instead of a misleading revenue proxy. The AI insights route now compares equivalent month-to-date windows, uses the schema's `minReorder` field, excludes each batch from its own yield baseline, uses three completed months for customer order-frequency baseline, and omits unauthorized signal groups. External narrative prompts receive aggregate counts only, not customer or batch identifiers. Seven current metrics are now documented in the versioned dictionary, including rolling forecast backtest error; profit/net sales after credits and tax metrics remain blocked pending accounting reconciliation.


### Phase 4 increment — forecast backtesting and MRP integrity (2026-12-09)

The demand forecast now has a rolling-origin backtest endpoint that evaluates the three most recent completed UTC months. Each held-out month's forecast uses only its three preceding completed months, and returns MAE (boxes), WAPE, MAPE, evaluated/zero-actual sample counts and explicit history/evaluation windows. Zero-actual periods are excluded from MAPE, and undefined percentage metrics remain null. AI Analytics displays the summary only to users with `report:view`; the metric dictionary is version 1.1.0.

The MRP integration was aligned with the forecast's canonical box-based recommendation field. Draft production-plan creation now prevalidates a configured manufacturing warehouse and an active BOM for every selected product, refuses partial creation when prerequisites are missing, and snapshots the selected BOM into each planned batch. The current Product/ProductionPlan schema is therefore respected rather than generating an incomplete plan.

Exact-head backend Jest, frontend, CodeQL, dependency and secret checks remain required after this increment. Forecast interpretation, box/stock unit semantics and recipe scaling still require staging review with procurement/manufacturing owners.


### Phase 4 increment — audit event search (2026-12-09)

Global Search now includes audit events only for users with `audit:view`, using the existing firm-scoped audit API. Selecting an event deep-links to the audit workspace with the event action/description as its search query; the audit screen retains its existing server-side filtering and pagination. Purchase-order search remains deferred until a record-level destination route is available, and Approval Centre currently exposes queues rather than a unified approval-record API.


### Phase 4 increment — purchase order search and exact record workspace (2026-12-09)

Global Search now includes purchase orders for users with `vendor:view`. A dedicated read-only Purchase Orders workspace supports PO-number/supplier search and opens the exact selected record. The procurement list endpoint caps responses at 100 records (Global Search requests 20); the exact detail endpoint validates the identifier and retains existing authorization and tenant context. Approval Centre still has queue navigation rather than a canonical approval-record search API, so approval-record search remains deferred pending source/API design.

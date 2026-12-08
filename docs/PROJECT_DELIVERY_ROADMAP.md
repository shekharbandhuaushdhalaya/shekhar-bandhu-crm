
### Phase 1 — explicit quota authority and commission safety
- Removed category-derived MR doctor sample quotas from both visit and direct handover routes. A configured whole-unit quota is required; only firm administrators/owners can set it. MR nominations and resubmissions cannot set quota policy, and the doctor form hides the setting from field users.
- Removed the legacy sales-target report's hard-coded 5% commission fallback and caller-supplied rate override. It reports gross finalized invoice activity while clearly marking commission as unavailable until approved policy and payout reconciliation are implemented.
- Added regression coverage for unconfigured sample quota blocking and the legacy commission report's no-invented-payout contract. The implementation commit `60710bc328fb4e4c208dc46037d0132ec89654f0` passed all required CI workflows; the latest documentation-only commit is undergoing fresh validation.
\n### Phase 1 — require an approved MR sample quota\n- Removed category-based sample quota defaults (A/B/C) from both visit-linked and direct doctor handover paths. A doctor must have an explicit whole-unit monthly quota configured before any sample handover can consume stock. Missing policy returns a conflict without consuming field-bag stock or creating an issuance.\n- Only firm administrators/owners can change the quota; assigned MRs cannot self-authorise a higher sample allowance. Negative and fractional quota values are rejected. The doctor form now makes the required explicit limit clear.\n\n### Phase 1 — remove legacy invented commission payout\n- The legacy sales-target commission report no longer defaults to 5% or accepts a caller-supplied rate. It reports finalized invoice activity separately and returns commission as unavailable until an approved effective-dated policy and reconciled payout workflow exist.\n- Invalid/incomplete month-year filters are rejected; the report groups by stable agent identity where available and does not expose raw internal errors.\n### Finance reconciliation delivery note — 2026-12-08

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
| 2 — Unified Business Workspaces | Role-based, connected daily work | Customer 360, MR My Day, permission-aware approval entry point, inventory control workspace and transaction timelines | In progress — customer detail now combines orders, posted ledger position, returns and recent activity; an approval centre routes authorised users to source queues; MR My Day now has a mobile-friendly representative selector; live cross-module queue counts and complete transaction timelines remain |
| 3 — Manufacturing and Quality Excellence | Controlled, traceable medicine lifecycle | BOM, planning, raw materials, BMR, QC/QA, CAPA, equipment, training, batch QR, release, recall and regulatory records | Partially implemented — BMR QR label issues after independent QC signoff while public verification remains blocked until separate market release; full lifecycle validation remains |\n| 4 — Intelligence and Automation | Measurable, explainable business decisions | Analytics, profitability, forecasting, reminders, escalation and policy automation | Later phase — existing analytics/security foundations will be audited after Phase 3 |\n| 5 — Enterprise Readiness and Acceptance | Operable, recoverable and accepted production service | Multi-company onboarding, mobile/offline, scale, security, backup/restore, monitoring, deployment, training and UAT | Later phase — real environment and owner acceptance evidence required |

---

## Phase 2 — Unified Business Workspaces delivery (2026-12-08)

- Customer detail now acts as a role-aware 360 workspace: it combines customer orders, the existing read-only posted party ledger (subject to `payment:view` and the server's cash-access filtering), customer-filtered sales returns (subject to `salesreturn:view`), and a date-sorted recent activity timeline. The workspace does not create or mutate ledger entries.
- Added a permission-filtered Approval Centre entry point for doctor onboarding, MR field/expense governance, procurement, GRN/incoming QC, manufacturing sign-offs, sales-return disposition, bank verification and compliance. It routes users to the authoritative source modules; it does not invent queue counts or bypass their approval, maker-checker or audit controls.
- MR My Day now uses the shared responsive selector on web and native mobile, so authorised managers can select a representative on both clients.
- The inventory workspace already provides stock, transfer, warehouse and ledger tabs, summary totals, dead-stock/expiry visibility and a separate reconciliation view; this was retained rather than duplicated.
- Phase 2 remains in progress. The next engineering slice is a true cross-module pending-approval aggregation API with per-queue permission/tenant scoping, plus complete customer transaction timeline coverage and role-specific mobile/web UAT. Existing approval decisions remain in their source modules until the aggregation contract is implemented and tested.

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

### Phase 4 exit criteria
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

### Phase 3 exit criteria
- Management KPIs reconcile to underlying operational and financial records.
- Forecasts and automated actions disclose assumptions, ownership and audit history.
- Performance and accessibility targets are measured and accepted.
- All required CI/security checks pass on the release candidate.
- Monitoring, alert routing, backup delivery and restore drills are evidenced in the target environment.
- Staging UAT, training, rollback rehearsal and named operational ownership are complete.
- Production release is authorised by the organisation's responsible owners.

---

## Existing work and sequencing

- Historical application-reliability Phase 1 and security/correctness Phase 2 evidence remains documented in `docs/PRODUCTION_READINESS_PHASE_PLAN.md`; it is retained as completed engineering groundwork, not confused with the new business-outcome phases.
- Existing Phase 3 backup, CSP, health-check and rollback repository work is retained and will be validated during Master Phase 3.
- Batch QR traceability is existing implementation to preserve and validate in Master Phase 2, not a reason to restart the feature.
- The scenario-by-scenario findings and evidence ledger remain in `docs/REAL_WORLD_SCENARIO_AUDIT.md`.
- Latest known MR issues and the visit-declared sales/profitability attribution risk are tracked in the scenario audit and must be addressed in Master Phase 1.
- Do not call a master phase complete based only on prior CI green status; run the complete current phase suite against its final commit.

## Immediate execution order

- Provide a bounded read-only invoice-to-dispatch/return/collection exception report and require controlled operator corrections.
- Resolve interrupted idempotent mutations through the firm-scoped operator queue; never replay uncertain financial or stock mutations.

- Phase 1 MR enterprise lifecycle extension: configurable reporting hierarchy, multi-level doctor onboarding approvals, peer delegation, duplicate review, 48-hour approval SLA, territory/doctor-book transfers with history, and B2C/B2B/HCP customer directory segmentation. Staging must validate actual reporting seats and territory scopes before production use.


1. Finish the active Phase 1 real-world operations pass, starting with MR route scope, sample quota/ledger lifecycle, and posted-order sales attribution.
2. Complete the remaining sales, procurement, inventory, dispatch and finance scenario tests.
3. Close Phase 1 exit criteria and obtain fresh full CI evidence.
4. Begin Phase 2 with a full manufacturing/BMR/QC/release/recall lifecycle audit, preserving and testing the existing QR path.
5. Complete Phase 2 staging manufacturing rehearsal and quality-owner review.
6. Begin Phase 3 with metric definitions and ledger-backed analytics, then finish automation, performance, recovery and deployment evidence.

**Current master phase:** Phase 1 — Business Process Integrity. Engineering CI is green on `60710bc328fb4e4c208dc46037d0132ec89654f0` (backend lint/Jest, frontend typecheck/unit tests/web export, CodeQL, dependency audits and Gitleaks).  
**Current status:** Engineering implementation is substantially complete; Phase 1 is not operationally signed off until the remaining finance-owner decisions, legacy-data reconciliation, field/mobile and staging rehearsals, integration settlement tests, and recovery/restore evidence are recorded. Existing module availability or green CI alone is not treated as proof of end-to-end completion.

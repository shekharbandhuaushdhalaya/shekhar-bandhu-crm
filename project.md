> **Status note (2026-12-21).** This file is a delivery log: each section records what was
> true on the date in its heading. The pull requests it tracks have since merged — #109,
> #146 and #178 are all merged into `main`, and the whole workstream programme landed on
> 2026-12-21 (`docs/PROGRAMME_LOG.md`, *Landing — every workstream on `main`*). Read the
> "open and unmerged" lines below as history, not as current state.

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
## Bank reconciliation review — 2026-12-08

The finance reconciliation API now provides bounded suggestion-only matching (2,000 rows per side), explicit partial-result warnings, exact-reference preference, one-cent tolerance and date-window fallback. A reviewer can confirm a match with authenticated identity and notes; the server revalidates evidence and applies a transactional conditional update with duplicate-payment protection. This links an existing bank statement line to an existing payment only—it does not post or alter money. Automated tests cover success, mismatch, duplicate assignment, missing evidence and concurrency conflicts. CI and production-like finance UAT must pass before this work is considered accepted.

# Shekhar Bandhu CRM — Project Status

> **Archived.** This file records how the product was planned at the time and is kept for
> history, not for guidance. The current entry point is [docs/INDEX.md](docs/INDEX.md);
> the open work is tracked in [docs/PROFESSIONALISATION.md](docs/PROFESSIONALISATION.md).

**Working branch:** `project/production-readiness`  
**Status date:** 2026-12-09  
**Current milestone:** Production-readiness consolidation PR #145 has been merged to `main` at `a93cf564adc50487d884540478669467efab321e`. The long-lived `project/production-readiness` branch has been recreated from that merged baseline for the next improvement cycle. Future implementation belongs on this branch; `main` remains the release baseline. The post-merge commit passed Project Quality, CodeQL and Dependency/Secret Security workflows. Staging, field, finance, physical-label and production-operations acceptance gates remain distinct from CI and are not claimed complete.

## Project objective

Maintain a reliable, accessible CRM and operational workspace for Shekhar Bandhu Aushadhalaya, including sales, customer/vendor management, inventory, manufacturing, quality/compliance, medical-representative workflows, finance and public batch verification.

## Master project delivery phases

The complete remaining improvement programme is now organised into five sequential phases: (1) Business Process Integrity, (2) Unified Business Workspaces, (3) Manufacturing and Quality Excellence, (4) Intelligence and Automation, and (5) Enterprise Readiness and Acceptance. The authoritative scope, deliverables and exit criteria are maintained in [`docs/archive/PROJECT_DELIVERY_ROADMAP.md`](docs/archive/PROJECT_DELIVERY_ROADMAP.md).

| Master phase | Focus | Current status |
|---|---|---|
| 1 — Business Operations Foundation | CRM, MR field operations, sales, procurement, inventory, dispatch, finance and operational controls | **Engineering implementation substantially complete; operational sign-off pending** — MR hierarchy/doctor approvals, explicit quota authority, sample COGS and exact-lot return controls, supplier returns, bank statement authority verification, payment approver audit, operator idempotency recovery, sales-fulfillment reconciliation and currency-safe KPIs are integrated; owner policy, legacy-data, finance settlement, staging, quality and field acceptance gates remain |
| 2 — Unified Business Workspaces | Customer 360, MR My Day, approval centre, inventory control centre and transaction timelines | **Engineering substantially implemented; verification and operational acceptance pending** — exact customer/supplier source drilldowns, permission-scoped approval counts, inventory movements and MR posted-receipt separation are implemented. Final CI/security validation and role-specific web/mobile UAT remain; see `docs/archive/PHASE_2_ACCEPTANCE_CHECKLIST.md`. |
| 3 — Manufacturing and Quality Excellence | BOM, production planning, BMR, QC/QA, release, batch QR, recalls and quality systems | **Engineering and CI/security gate complete on merged baseline; operational acceptance remains open** — controlled BOM/reservation, BMR, qualification, QC/QA, release, QR, genealogy, recall and read-only lifecycle cockpit are implemented. Project Quality, CodeQL and Dependency/Secret Security all passed on merged baseline `a93cf564adc50487d884540478669467efab321e`. Physical BMR/QR inspection, staged batch lifecycle and recall rehearsal, and quality-owner sign-off remain open; see `docs/archive/PHASE_3_ACCEPTANCE_CHECKLIST.md`. |
| 4 — Intelligence and Automation | Management analytics, forecasting, automation and actionable insights | **In progress** — forecasting now uses the three completed UTC calendar months and exposes sparse/no-history coverage; Global Search includes permission-scoped batch, GRN, dispatch and sales-return results with exact destination deep links; a versioned seven-metric dictionary (including rolling-origin forecast error) is exposed and shown in AI Analytics; AI query/ask/insights endpoints now enforce domain permissions, reject unsupported profit/GST metrics, use finalized currency-separated sales, and send aggregate-only context to the external narrative model; overdue-task reminders now have firm-scoped idempotency and a versioned 72-hour escalation to the assigning user. Remaining reconciled financial/inventory/quality KPIs, approval-record search, configurable policy ownership, cross-firm/role tests, exact-head CI and business acceptance remain; see `docs/archive/PHASE_4_ACCEPTANCE_CHECKLIST.md` and `docs/METRIC_DICTIONARY.md`. |
| 5 — Enterprise Readiness and Acceptance | Multi-company, mobile/offline, scale, security, backup/restore, monitoring, deployment and UAT | **Later phase** — real environment and owner acceptance evidence required |


The earlier three-domain roadmap and historical engineering milestones remain useful as domain inventories and verification history; they do not override the new five-phase execution order. Phase 2, Phase 3 and Phase 4 acceptance evidence is tracked separately in `docs/archive/PHASE_2_ACCEPTANCE_CHECKLIST.md`, `docs/archive/PHASE_3_ACCEPTANCE_CHECKLIST.md` and `docs/archive/PHASE_4_ACCEPTANCE_CHECKLIST.md`.


## Real-world operating scenario pass

A new end-to-end review is underway in [`docs/archive/REAL_WORLD_SCENARIO_AUDIT.md`](docs/archive/REAL_WORLD_SCENARIO_AUDIT.md). It covers tenant membership, roles and separation of duties, procurement/GRN, concurrent inventory, manufacturing exceptions, QC and release, batch/pack traceability, sales/dispatch/returns, finance, offline retries and disaster recovery. The first pass added firm-membership checks for quality-audit assignments and training-record operators, and tenant-scoped validation of audit locations. Inventory reconciliation now uses bounded database-side comparison and marks capped reports incomplete. Idempotent requests abandoned for more than 15 minutes move to an explicit `needs_review` state instead of being replayed automatically. Razorpay checkout verification now confirms provider-side capture and exact amount; webhook processing supports stale-claim recovery, and overpayments remain unallocated customer credit. Focused tests cover these paths. All three required workflows passed on `566a67423837c158246a3e542eaf722d42d3b88b` (Project Quality, CodeQL, Dependency/Secret Security); subsequent documentation reconciliation is being revalidated on the latest branch head. The controlled operator workflow for resolving uncertain idempotency outcomes and the read-only invoice-to-dispatch/collection reconciliation report are implemented on this branch. Production-like query-plan verification, live payment sandbox/webhook delivery, settlement/refund/chargeback handling and finance UAT remain open.


## Phase 1 implementation summary

**Current delivery state:** Phase 1 engineering is substantially implemented with external acceptance gates still open; Phase 2 — Unified Business Workspaces engineering is now underway on the same canonical branch. Initial source review identified a sales-return stock-lineage gap. Sales-return lot lineage and unsupported-resolution safeguards, MR sample source-lot allocation/cost propagation, and controlled sealed-sample warehouse re-entry are implemented on `project/production-readiness`. Legacy field-bag stock without source lineage is separately classified for reconciliation. Full CI passed on `566a67423837c158246a3e542eaf722d42d3b88b`; all three required workflows completed successfully.

An effective-dated commission policy proposal/independent-approval API is now available; proposals remain inactive until a separate authorised reviewer approves them, self-approval and overlapping approved periods are blocked. This establishes policy governance but does not calculate payable commissions until finance-approved rate semantics and source-ledger reconciliation are configured. The latest MR hardening pass closes additional gaps: direct MR-to-doctor sample issuance reserves the doctor's monthly quota transactionally and does not trust caller-supplied or selling-price-derived sample cost; MR master detail/update/deactivation endpoints enforce self-scope; all sample movement lines and legacy stock balances require valid whole-unit quantities; only released, batch-identified stock can enter MR bags; recalled batches are blocked from doctor handover; visit/issuance records retain the actual batch split; and batch-specific returns are quarantined; only sealed, traceable, unexpired, non-recalled source lots may re-enter the exact original lot after independent QC and witness approval. Configured zero quotas are respected. Regression tests cover these controls. Phase 1 engineering checks are green on `60710bc328fb4e4c208dc46037d0132ec89654f0`: backend lint/Jest, frontend typecheck/unit tests/web export, CodeQL, both dependency audits, and Gitleaks all passed. It is not being declared operationally complete until finance confirms the refund/chargeback settlement process, business owners approve effective-dated MR quota/commission policy, and staging/field/finance rehearsals validate the sales-to-dispatch-to-collection, accepted-stock supplier return and sample re-entry flows. Legacy field-bag/source-cost reconciliation and offline field UAT also remain acceptance gates. Operator resolution of ambiguous idempotent outcomes is implemented; business rehearsal is pending.


### Reliability and request lifecycle
- Added stale-response and unmount protection across dashboard analytics, Sales Intelligence, Receivables Ageing, AI Analytics, Purchase Requisitions, warehouse management, GRN, incoming QC, Compliance, Medical Representatives, Campaigns and Medical Representative My Day.
- Added single-flight dashboard refresh, visible refresh failures, and an actionable retry for partial Compliance data-load failures.
- Preserved existing lazy loading for secondary dashboard analytics and request sequencing for date-sensitive analytics.

### Dashboard maintainability
- Reduced `admin-crm/app/index.tsx` from approximately 1,750 to 1,240 lines.
- Extracted reusable pulse metrics, pipeline/activity/stock/expiry cards, and monthly-sales/ledger charts into `admin-crm/components/dashboard/`.
- Added regression tests to preserve the component boundary and existing accessible drilldowns.

### Navigation and accessibility
- Added expandable, permission-filtered workspace groups and accessible child-route controls to the shared Sidebar used by desktop navigation and the mobile More drawer.
- Standardized login field labels and selected page-level actions with shared form/button primitives.
- Added accessible labels and hints to the Medical Representative sample-quantity increment control.
- Reduced the dashboard UI-conformance colour baseline only after measuring the current count; no baseline expansion was used to suppress findings.

### Reliability and operational hardening already in the branch
- Shared DataTable loading skeleton and sticky-header behavior.
- Accessible offline-state feedback, stable socket listener cleanup and coalesced cache invalidation.
- Password recovery and MFA hardening, per-firm request throttling, safer print HTML, health/readiness checks and development-only database index verification.
- Database backup/verification/restore runbook and CSP report-only configuration.

### Workspace navigation overflow
- Shared workspace tab strips now expose accessible left/right arrow controls when their pills exceed the visible width; arrows page through the hidden tabs and disappear at the corresponding scroll boundary.
- Added source-level regression coverage for both controls and scroll behavior.

## Accepted Phase 1 follow-ups

These remain visible in the audit and are not represented as completed:
- Incremental migration of remaining ordinary legacy modals to AppModal after reviewing keyboard, backdrop, Android-back and submit behavior. Native image previews, global loading overlay, navigation drawer and selected full-screen manufacturing/BMR forms may remain native modals.
- Screen-by-screen loading-state inventory for custom lists that do not use DataTable/TableSkeleton.
- Review remaining intentional brand colours and theme-token drift.
- Further extraction of large manufacturing and marketing dashboard tab bodies.

## Manufacturing traceability requirement

**Implemented on this branch; staging acceptance remains pending.** After finished-product QC approval, opening or printing the BMR generates a firm-and-batch-scoped QR label. Before separate independent market release, public scans return `NOT_RELEASED`; after release, the same QR verifies the batch. The QR label is embedded in the BMR print/export. Scanning opens the public verification page with the consumer-approved medicine details, batch number, manufacturing/expiry dates and manufacturer information. Expired, recalled and revoked batches do not show as verified. The raw token is not stored in the database; only its hash is persisted. See [`docs/archive/BATCH_QR_TRACEABILITY.md`](docs/archive/BATCH_QR_TRACEABILITY.md). The independent market-release gate is intentionally stricter than QC signoff alone.

## Phase 2 — Unified Business Workspaces delivery (2026-12-08)

- Customer details now provide a role-aware 360 view of orders, posted financial ledger entries, sales returns and a recent date-sorted activity timeline. Ledger visibility is permission-gated and continues to honour server-side cash-access rules; this is read-only.
- Added a permission-filtered Approval Centre as a single navigation entry point to the existing authoritative review queues. Decisions still occur in their source modules; no queue totals are fabricated and no approval controls are bypassed.
- MR My Day now uses the shared responsive selector for web and mobile representative selection.
- Retained the existing inventory control workspace (stock, transfers, warehouses and ledger tabs, stock summaries and reconciliation) rather than introducing a duplicate screen.
- Remaining Phase 2 work: a tenant- and permission-scoped cross-module pending-approval aggregation API, broader transaction timeline coverage (including dispatch/collections and procurement events), and role-specific web/mobile acceptance. The Approval Centre is currently a permission-aware queue launcher, not yet a consolidated live-count inbox.

## Historical security hardening evidence (pre-master phase numbering)

Phase 2 is complete on `10b3fb6c68473a22e0e17714016a9402e0ad3575`. GitHub Actions runs `47857014638` (project quality), `47857014940` (CodeQL), and `47857014561` (dependency and secret security) all passed on the same commit. Backend ESLint/Jest passed (204 suites, 1,059 tests); frontend TypeScript, unit tests and web export passed; CodeQL zero-open-alert enforcement, both npm audits and Gitleaks passed. Focused tests cover MFA TOTP timing-safe comparison, print HTML escaping/signature URL validation, and password-reset expiry, failed-attempt increments, maximum attempts, successful completion, session revocation and replay rejection.

## Phase 3 repository delivery and remaining external gates

Originally implemented on `audit/production-readiness` and promoted to `main` through PR #145; these capabilities are now part of the current release baseline:
- Daily encrypted off-site MongoDB backup workflow using a dedicated self-hosted Linux runner and an rclone `crypt` remote; checksum verification, 30 verified local restore points, 45-day remote age retention and deduplicated GitHub issue alerts.
- Safe local backup pruning command with checksum verification and explicit production confirmation.
- Regression tests protecting Vercel/Nginx report-only CSP headers.
- Existing liveness/readiness endpoints and production health/deployment-gate alert workflow retained and documented.
- Formal release and rollback procedure in `docs/RELEASE_AND_ROLLBACK.md`.
- BMR print HTML now escapes all dynamic record fields, validates the QR image source, and remains available if QR rendering must be retried.

External gates still need real environment access: configure the runner and repository secrets/variable, verify encrypted off-site backup delivery, select/configure remote error monitoring and alert routing, inspect deployed CSP reports before enforcement, test production health alerts with the named on-call owner, and complete a real staging restore drill plus UAT/manufacturing rehearsal. See `docs/archive/PRODUCTION_READINESS_PHASE_PLAN.md` and `docs/OPERATIONS.md`.

Phase 3 repository implementation passed all three workflows on `0fbdb015cf23402038b1d589d1ea71d7390ccce4`: project quality `47863683713`, CodeQL `47863683606`, and dependency/secret security `47863683497`. Backend ESLint/Jest passed (206 suites, 1,067 tests); frontend TypeScript, 131 tests and web export passed; CodeQL zero-alert enforcement, both dependency audits and Gitleaks passed.

Phase 3 is therefore repository-implemented and CI-verified but not fully production-verified. No provider configuration, backup upload, restore drill or live deployment validation is claimed without evidence.

## Medical Representative real-world scenario track

The MR module already provides MR records, territory/account assignments, attendance/GPS, doctor visits, tour/PJP plans, sample bags and acknowledgements, expenses, and performance reporting. This audit now treats those capabilities as one controlled field-sales workflow: territory assignment → approved tour plan → attendance → account visit/product detailing → follow-up → permitted batch-tracked sample handover → quote/order capture → expense submission and approval → manager review. It also covers offline retries, concurrent sample quotas, reassignment, leave, MR deactivation and historical retention.

The MR code pass corrected tour-plan status persistence and GPS edge cases (zero-valued coordinates and invalid coordinate ranges). MR self-scope now fails closed for unmapped or conflicting identities, with authenticated scope middleware applied to all 24 routes carrying an MR identifier. A reusable record/body/query scope middleware now protects ID-addressed visit, expense, assignment, tour-plan and leave operations, as well as selector-based and organisation-wide reporting routes, including doctor matrix and event views; focused middleware regression tests have been added. The MR directory now describes deactivation accurately and explains that operational history is retained. Doctor monthly sample quota reservation is now an atomic conditional update inside the same transaction as sample consumption and visit creation; first-use counters are seeded from legacy visits so pre-deployment handovers count toward the current month. Concurrent-request and legacy-seeding regressions are included. Category-derived fallback limits have been removed. A doctor must have an explicit whole-unit monthly quota configured by an authorised administrator/owner; missing policy blocks handover. Visit sample handovers are now immutable through ordinary edits; visits with sample issues cannot be cancelled until stock is reconciled, while visits without samples use reasoned soft cancellation. Pending expense claims can be cancelled with audit metadata, approved claims are protected from deletion, and new expense approvals enforce maker-checker separation. RWA-012/013 PR quality and security checks passed (217 backend suites, 1,144 tests, frontend build/tests, CodeQL and dependency/secret scans). Controlled sealed-sample re-entry to the exact original lot is implemented with independent QC and witness approval. Remaining sample exceptions are damaged/expired/recalled or legacy-untraceable items and their approved disposition/reconciliation. Owner-approved effective-dated quota/commission policy, payout reconciliation, refund/chargeback settlement, and mobile/offline field UAT remain open. Returned samples now appear in a firm-scoped, paginated quality queue and support independent same-firm quality approval, a separate active-firm witness, documented destruction method/reason/evidence reference, optimistic concurrency and immutable disposal audit fields; no returned stock is reintroduced into saleable inventory. Approved MR expense claims now support a finance-referenced, maker-checker reversal with immutable actor/reason/reference metadata; the workflow records the claim correction but does not move money or post a ledger entry automatically. MR sample COGS now flows from explicit per-box/per-piece inventory cost basis through weighted field-bag costs, visit-linked batch allocations and quarantined returns; unknown legacy rates remain uncosted rather than being inferred. Visit cancellation now reverses PJP adherence atomically when no other active same-doctor visit satisfies the target. Other open risks include client-supplied geofence evidence and privacy, safe batch-aware sample return/reissue and damage/expiry/recall reconciliation, approved commission-policy configuration, legacy inventory cost-basis migration and valuation reconciliation and complete invoice-to-dispatch/collection/return reconciliation. Legacy approved expenses without submitter/approver identity remain blocked until a controlled migration policy is approved. MR DCR, dashboard, leaderboard, sales-performance and incentive metrics now distinguish visit/order values from net invoiced sales (finalized invoices less customer credit notes), use only configured targets and no longer invent commission or ROI values. Profitability uses verified sample-issuance costs where complete and remains explicitly unavailable when visit handover costs or commission policy are missing. See [RWA-005 in the real-world scenario audit](docs/archive/REAL_WORLD_SCENARIO_AUDIT.md). CI verification for the latest code changes is pending; the MR track is not yet production-ready.

## Change and release discipline

- Keep new work on `project/production-readiness`; do not merge to `main` without explicit instruction.
- Update the audit, phase plan, this file and `CHANGELOG.md` alongside cohesive changes.
- CI, deployment, monitoring, backup automation and restore readiness are only complete when supported by current workflow or environment evidence.


## MR enterprise hierarchy, doctor onboarding and customer segmentation

The MR lifecycle now includes a tenant-scoped configurable reporting tree (for example Territory/Area Manager → Regional Manager → Zonal Manager → National Manager), with administrator-managed titles, level order, parent links, region/zone and territory scope. Hierarchy reads are restricted to the requesting superior's subtree; only firm admins/owners retain organisation-wide visibility. Manager roles no longer receive global MR access merely from the generic `manager` role. An MR doctor nomination creates an inactive pending doctor; the reporting chain approves sequentially. The workflow records approvers, decisions, comments, timestamps, 48-hour step SLA, peer delegation, duplicate screening/review, return-for-correction/resubmission and rejection. MRs can now reopen returned nominations, correct the doctor profile and resubmit through the approval chain without creating a duplicate request. A non-admin requester cannot approve their own nomination; potential duplicates block approval until reviewed.

An assigned superior or administrator can transfer an MR's territory, reporting manager and selected doctor book. Territory changes propagate to assigned doctors; explicit reassignment/unassignment records prior/new MR, territory, actor, reason and effective time. Transfers and assignment history are auditable and transaction-scoped. The legacy bulk assignment route now requires superior scope and a reason, accepts only active approved Doctor records, rejects cross-MR ownership changes and writes assignment audit history; cross-MR moves use the explicit transfer route. Field users' doctor lists, profiles, matrix and event queries are scoped to their assigned doctor book; configured managers can access their reporting descendants, including inactive-MR portfolios for controlled handover. Generic customer create/update/delete and portal routes cannot create or mutate Doctor/HCP profiles; only the MR approval workflow can create them. Approved HCP directory profiles are not configured with trade-credit defaults.

The customer directory uses three distinct segments: **B2C** individual consumer/patient accounts, **B2B** commercial entities (distributors, super stockists, wholesalers, retailers, pharmacies, hospitals, clinics and institutions), and **Doctor / HCP** professional engagement profiles. HCP profiles are linked to approved Doctor records and do not become financial debtors by default. A clinic or doctor that also purchases stock should have a separate B2B billing account linked to the HCP, keeping prescriptions, samples and visits separate from GST, credit, invoices and receivables.

**Operational configuration and staging UAT remain required:** admins must configure real hierarchy seats and territory scope, and business owners must validate approval policy, duplicate resolution, transfer authority, manager delegation and MongoDB transaction support. See [MR Enterprise Operating Model](docs/MR_ENTERPRISE_OPERATING_MODEL.md) for the proposed MNC operating cadence, governance controls and KPI framework. Current CI must pass on the exact feature branch head before it is treated as release-ready.


### Currency-safe MR invoiced sales
MR sales KPIs now retain the legacy numeric totals as **INR-only** and expose a per-currency breakdown for foreign-currency invoices and their linked finalized credit notes. A foreign-currency invoice is never added directly to INR totals; its credit note is attributed using the linked invoice currency. No exchange-rate conversion is inferred. Finance must approve any future base-currency conversion policy before converted amounts are used for targets or incentives.


### MR field-stock expiry and recall eligibility
MR sample allocation from warehouse lots and subsequent field-bag consumption both require an explicit, unexpired expiry date; missing/unknown-expiry quantities cannot be moved into the field bag or handed to doctors and require source-lot reconciliation. Recall screening is scoped by both product ID and batch number, preventing a same-label batch belonging to another product from blocking or being confused with the requested product. Regression coverage verifies unknown-expiry exclusion and product-plus-batch recall matching. This does not yet constitute a complete warehouse/MR stock exception dashboard; damage, expiry, recall and quarantined-return reconciliation across all locations remains open pending the next audit slice and CI.


### Manufacturing raw-material expiry eligibility
Production availability projections, plan approval, batch reservations, dispensing and independent dispensing verification require a known expiry date strictly later than the current time. Unknown-expiry legacy lots are excluded and require source-document reconciliation before use.


### MR location evidence safeguard
Background MR GPS collection now validates coordinate/speed/accuracy inputs, accepts legitimate zero-valued coordinates, is limited to an active check-in and retains at most 500 breadcrumbs with a visible truncation flag. Missing accuracy is not represented as zero, and attendance timestamps are server-owned. Client-reported GPS remains supporting evidence only; privacy/retention approval, anti-spoofing policy and field UAT remain outstanding.

## Canonical working branch policy (2026-12-08)

- The consolidated long-lived working branch is `project/production-readiness`. All future implementation, fixes, tests and project documentation for this roadmap must be committed to this branch.
- This branch was recreated directly from merged `main` commit `a93cf564adc50487d884540478669467efab321e` after PR #145 promoted the consolidated release. `main` is now the release baseline, not an untouched integration target.
- The earlier feature branches and PRs were reviewed for unique content. The code for MR hierarchy/doctor governance, sample cost and expiry controls, stock exception reporting, expense reversal, currency-safe sales, CodeQL quarantine hardening, interrupted-request reconciliation, invoice/dispatch reconciliation, QR expiry verification and MR location evidence is present on the canonical branch. Stale duplicate PRs #131–#135 were closed rather than merged from divergent bases.
- Old branch commits are not to be merged wholesale. The legacy `feat/ui-gaps-qa-colours` branch contains divergent UI snapshots; its remaining differences require selective review/porting against current screens and UI standards before they can be considered included.
- New work should be developed directly on `project/production-readiness`; do not create additional feature branches or target `main` during the remaining phase work. Promote this single branch to `main` once all code CI and operational acceptance gates are complete.


## Phase 1 — bounded bank reconciliation scan (2026-12-08)

The bank reconciliation suggestion endpoint now reads at most 2,000 unmatched/flagged bank lines and 2,000 active ledger payments per request, with deterministic ordering and a one-record lookahead. If either source exceeds the cap, the response sets complete=false, identifies which source has more rows and warns that the results are partial. Suggestions remain read-only and do not post or confirm ledger matches. This protects the finance review endpoint from unbounded collection scans and prevents a capped result from being presented as a complete reconciliation. Pagination/date-window workflow and production-scale query-plan validation remain follow-ups.


## Phase 2 — Unified Business Workspaces: engineering completion review (2026-12-09)

The Phase 2 engineering scope is implemented on `project/production-readiness`:

- **Customer 360:** read-only, date-sorted source timeline covering sales orders, posted challans, invoices, dispatches, sales returns and posted ledger activity. Source events navigate to the exact supported record or a validated source search. Partial-load retry and stale-response/unmount protection are included.
- **Supplier 360:** separate procurement history (PO, GRN, supplier returns) and posted financial ledger history (invoice, payment, credit/debit note). The two streams use their own permissions and authoritative source records; operational receipts/returns are not misrepresented as ledger postings.
- **Exact financial drilldowns:** payment details resolve by validated source ID through tenant-scoped, read-only endpoints; cash records remain hidden without cash access. Credit/debit notes resolve to their exact source; invoices open a matching invoice search.
- **MR My Day:** visits, follow-ups, active orders and collection commitments are distinct. Posted receipts are resolved only through active assigned accounts that map to actual Customer records: approved assigned Doctors with explicit Doctor-to-Customer links, or directly assigned chemist/stockist/institution/distributor Customer IDs. No name/phone matching or promise-to-receipt inference is permitted. Receipt access is gated by `payment:view`, firm/assignment scope, current-day bounds and cash visibility, and opens the exact payment record.
- **Approval Centre:** permission-scoped live counts for available review queues; the source modules remain authoritative for decisions and audit trails.
- **Inventory reconciliation:** a read-only, tenant-scoped append-only movement feed with source reference, warehouse, batch, quantity and resulting ledger balance.
- **Responsive foundation:** shared MR My Day representative selector and accessible workspace tab overflow navigation are implemented; physical device and role-specific acceptance is still required.

The engineering implementation is considered substantially complete. **Phase 2 is not operationally signed off yet.** Remaining exit gates are live role/permission and cross-firm rehearsals, desktop plus supported physical mobile testing, recorded business-owner acceptance, and successful required CI/security workflows on the final branch head. The detailed evidence log is `docs/archive/PHASE_2_ACCEPTANCE_CHECKLIST.md`. The existing backend npm audit has previously reported 3 critical and 18 moderate dependency advisories; dependency upgrades are intentionally out of scope for this phase and must not be forced without a separately approved compatibility plan.

## Phase 3 — manufacturing release and recall concurrency hardening (2026-12-09)

The Phase 3 manufacturing baseline includes controlled BOM/formula snapshots and lot reservations, BMR approval and stage signatures, training/calibration qualification, independently verified dispensing and genealogy, effective product QC specifications, independent QA disposition, line clearance, retention samples, deviation/CAPA release gates, BMR QR generation after QC sign-off, separate market release, public verification, recall containment and the read-only lifecycle cockpit.

Two additional production-safety controls are now implemented:

- The lifecycle cockpit queries challans, dispatches and finalized sales invoices only when the caller has the matching active-firm view permission (challan:view, dispatch:view, invoice:view).
- Recall initiation writes a permanent recallHold onto the batch in the same transaction as recall creation and inventory containment. Market release rejects any recall record/hold and transactionally rechecks current specification, line clearance, material dispensing/genealogy, packaging reconciliation, retention samples, equipment calibration and deviations before marking stock saleable. This shared batch write serializes concurrent recall/release attempts; recall closure does not silently clear the hold.

Regression coverage for this boundary is in server/__tests__/batchRecallReleaseRace.test.js, alongside existing qualification, calibration, QR, genealogy, recall and cockpit suites. Historical Phase 3 verification on `9c4ee611649e587997ab7b40cb2aba08e6ded9c2` had an outstanding backend npm audit failure (21 transitive findings). That blocker was superseded before the release consolidation: all three required workflows passed on merged baseline `a93cf564adc50487d884540478669467efab321e` (Project Quality, CodeQL and Dependency/Secret Security). The later Phase 4 feature commits on this working branch require their own fresh CI run; the successful merged-baseline result must not be misrepresented as validation of the current feature head. No breaking `npm audit fix --force` was attempted.

**Phase 3 engineering and CI/security verification are complete on the merged release baseline** `a93cf564adc50487d884540478669467efab321e` (Project Quality run `48059478169`, CodeQL run `48059478069`, Dependency/Secret Security run `48059478040`; all succeeded). Operational sign-off remains open for staging concurrency rehearsal, end-to-end batch/lot reconciliation, physical BMR QR scans before/after release, public verification edge cases, mock recall quantity reconciliation, desktop/mobile role UAT and quality-owner approval. See docs/archive/PHASE_3_ACCEPTANCE_CHECKLIST.md.


## Phase 4 — forecast validation and production-planning integrity (2026-12-09)

- Added a rolling-origin demand forecast backtest over the three latest completed UTC months. Each evaluation month uses only the preceding three completed months; results include MAE in boxes, WAPE/MAPE, sample counts and explicit evaluation/history windows. Zero-actual periods are excluded from MAPE and undefined percentage metrics remain null.
- Exposed a report-permission-gated backtest summary in AI Analytics and advanced the metric dictionary to version 1.1.0.
- Corrected the MRP integration to consume the canonical box-based forecast quantity. Production plans now require a configured manufacturing warehouse and an active BOM, and retain the exact BOM ID/recipe snapshot used for planning. All selected product prerequisites are resolved before any plan writes, preventing partial plan creation when a recipe is missing.
- Added MRP regression assertions for box-based requirements, recipe snapshots and missing-BOM rejection. Exact-head CI/security and staging validation of physical box/stock units and recipe scaling remain outstanding.
- Phase 4 remains in progress. Purchase-order/approval/audit search, reconciled returns/collections/receivables/valuation/QC/released-stock metrics, configurable reminder policy ownership and cross-firm/role automation tests remain open.


- Added Global Search purchase-order results for `vendor:view` users and a dedicated read-only Purchase Orders workspace. The procurement API caps list/search responses, validates exact PO identifiers and returns details under the existing tenant/permission boundary. Audit event search is also permission-gated and deep-links into the audit workspace. A unified approval-record search remains deferred; the Approval Centre now has a read-only record-level queue (see Phase 4 — Approval Centre record queue), but source permission and tenant boundaries for search are not yet verified.


## Phase 4 KPI source-of-truth audit — 2026-12-09

Reviewed the existing payment-allocation, credit/debit-note, party-balance, receivables-ageing and sales-return controls against the underlying models and services. These controls are read-only and useful for reconciliation, but they do not yet justify publishing net-sales-after-returns, currency-specific collections, consolidated receivables, inventory valuation or saleable/QC-stock KPIs. In particular, Payment has no explicit currency field, sales returns are controlled by linked credit notes (so both must not be counted), and inventory valuation requires lot-level rate-basis and stock-ledger reconciliation. The Phase 4 checklist now records the exact inclusion rules and acceptance tests required before these measures can enter the governed metric dictionary. Existing controls are not being misrepresented as completed analytics KPIs.

### Phase 4 verification update — 2026-12-09
- Verified Project Quality (backend lint/Jest and frontend typecheck/build), CodeQL, and Dependency/Secret Security (including dependency audit and Gitleaks) all completed successfully on commit `5ef1e23d4404148e232197d5cd9c0094542a7553`.
- Recorded exact-head verification in `docs/archive/PHASE_4_ACCEPTANCE_CHECKLIST.md`.
- This closes the current CI verification gate only. Phase 4 remains in progress: reconciled financial/inventory KPIs, reminder-policy ownership and additional reminder domains, approval-record search design, and remaining role/tenant and operational acceptance work are not yet complete. No finance/procurement/quality-owner sign-off is implied.


### Phase 4 — firm-scoped overdue-task reminder policy controls (2026-12-09)
- Added read/update endpoints for the authenticated firm's overdue-task reminder policy. Updates require `rbac:manage`, validate the allowed fields and escalation window (24–720 hours), preserve unrelated firm settings, increment a policy revision, and emit an audit event.
- The hourly scheduler resolves the policy inside each firm's tenant context. Firms can disable reminders or configure the escalation window; escalation remains notification-only and targets the assigning user. Task markers retain the resolved policy version.
- Added route and scheduler regression coverage for policy validation, firm ownership, disabled reminders and custom escalation timing.
- Remaining policy work: additional reminder domains, effective dates, quiet hours, recipient scopes/escalation ladders, delivery acknowledgement states and maker-checker controls. Phase 4 remains open pending broader integration coverage, finance-approved KPI reconciliation, approval API availability and operational acceptance.


## Phase 4 — latest engineering progress (2026-12-09)

**Active delivery:** PR [#146](https://github.com/shekharbandhuaushdhalaya/shekhar-bandhu-crm/pull/146), branch `project/production-readiness`. This PR remains open and unmerged; do not treat it as released to `main`.

- Global Search is bounded to a 100-character query and 20 results per category. Seven legacy search categories now request page 1 with a 20-record server-side limit; the client also caps legacy array responses. Batch, GRN, dispatch, sales-return, audit and purchase-order search retain their own bounded pagination and permission-gated source APIs.
- Overdue-task reminder and escalation delivery now re-check the intended recipient's active firm membership and current firm-scoped `task:view` permission. The role permission is read fresh at delivery rather than from the HTTP authorization cache. Recipients without current access are skipped without consuming the reminder/escalation marker, allowing safe retry if access is restored.
- Added regression coverage for active/inactive/missing firm membership and restricted task-view roles, alongside existing overlap, tenant isolation, policy and escalation tests.
- The full source-of-truth audit continues to block publication of net-sales-after-returns, currency-specific collections, consolidated receivables, inventory valuation and saleable/QC-stock KPIs until finance/operations reconcile source records and approve calculation semantics. Payment records still have no explicit currency field.
- Approval-record search remains deferred: the record queue exists, but a search contract per source (permissions, snippets, counts) has not been verified. Do not infer or bypass approval records.
- Broader reminder domains, effective periods/quiet hours, provider delivery/read/acknowledgement lifecycle, retries/dead-letter recovery, cross-firm/role UI integration, query-plan/large-firm performance evidence and staging owner acceptance remain open.
- Phase 4 acceptance remains **in progress**. Exact-head CI/security verification is required after the current changes; staging and business-owner acceptance cannot be inferred from CI.

See `docs/archive/PHASE_4_ACCEPTANCE_CHECKLIST.md` for the authoritative item-level status and `docs/METRIC_DICTIONARY.md` for currently governed KPI definitions.


### Phase 4 security and search hardening — 2026-12-09

- Manufacturing batch list pagination now strictly validates page size (integer 1–500) and offset (non-negative integer), rejects skip without limit, and returns a stable validation error before database access for malformed values.
- Added a Mongo-backed two-firm manufacturing batch search integration test proving search totals/results and exact batch-number lookup remain firm-isolated.
- Authenticated Socket.IO staff connections join both their firm room and private user room. Overdue reminders/escalations now emit notification payloads only to the intended user's room; task creation and reassignment notifications use the new request-scoped `toUser` emitter rather than firm-wide broadcasts.
- Added regression coverage for private overdue-reminder socket delivery and task assignment/reassignment notification routing.
- Latest implementation head before this documentation update: `9ad67bbee00b864db1046f42a757b629a4523a46`. Exact-head Project Quality, CodeQL and Dependency/Secret Security verification is required after this documentation update; Phase 4 remains in progress pending CI, staging and business-owner acceptance.


### Phase 4 exact-head verification — 2026-12-09
- Project Quality passed on exact head `cfff22c6f22a4c05b6143fce71ab59391849fb4a` for both push and pull-request events (backend lint/Jest and frontend typecheck/web build). Backend Jest reported 82 suites and 415 tests passed.
- CodeQL passed for both events on the same exact head.
- Dependency and secret security passed for both events on the same exact head, including backend/frontend dependency audits and Gitleaks.
- PR #146 remains open and unmerged. Phase 4 remains in progress: code CI is green, but financial/inventory KPI reconciliation, approval-record source API design, broader reminder delivery lifecycle, large-firm search performance evidence, staging and owner acceptance remain outstanding.


## Phase 4 reliability increment — scheduler failure isolation (2026-12-09)

- Added a two-firm regression test proving a failed task query for one firm is reported while subsequent active firms still receive their overdue reminders.
- Hardened the scheduler entry point to log top-level failures (such as inability to enumerate active firms) rather than silently swallowing rejected checks.
- The scheduler remains firm-isolated and continues to expose a per-run `checkedFirms` / `failedFirms` summary for operational monitoring.
- This change does not expand the reminder domains or claim delivery-provider observability; those remain open Phase 4 acceptance items.


## Phase 4 digest integrity increment (2026-12-09)

- Daily executive digest reports finalized invoice values separately by invoice currency; it no longer adds INR/USD/EUR/AED/GBP amounts into a misleading rupee total.
- Digest wording explicitly states that invoice values are not net sales and that sales returns/credit notes have not been deducted.
- A provider failure for one recipient no longer prevents other administrators in the same firm from receiving the digest; firm-level failures are recorded and do not stop later firms.
- Added regression coverage for mixed-currency reporting and recipient/firm failure continuation. This increment remains subject to exact-head CI.


### Phase 4 security increment — private notification read events (2026-12-09)

- Notification read-state socket updates are now emitted only to the authenticated user's private `user:<id>` room. The event contains only the notification ID and no longer broadcasts to every connected firm member.
- This narrows realtime metadata exposure; notification API authorization, firm scope and recipient filtering remain the authoritative data boundary. Exact-head backend tests and security workflows are required before validation.

- Added `server/__tests__/notificationSocketPrivacy.test.js` to verify read-state events are delivered only to the authenticated recipient room; exact-head CI validation is pending.


## Phase 4 increment — doctor greeting scheduler reliability (2026-12-09)

- Isolated birthday and anniversary delivery failures per doctor/event and firm so one provider or tenant failure does not stop subsequent greetings.
- A greeting is counted and its notification persisted only after the provider explicitly confirms success; failed responses are returned in per-firm failure summaries without recipient phone numbers.
- Durable idempotency/retry state and provider delivery receipts remain open and require a separate delivery-lifecycle design.


## Phase 4 increment — durable doctor greeting delivery lifecycle (2026-12-09)

- Added tenant-scoped durable delivery records keyed uniquely by firm, doctor, greeting type and calendar year.
- Delivery claims use an atomic state transition and a 15-minute lease so concurrent scheduler workers do not normally dispatch the same greeting simultaneously.
- Failed deliveries are recorded with bounded error details and can be retried on a later scheduler run; confirmed deliveries are not resent on routine reruns in the same year.
- Provider success is persisted before the secondary in-app notification write, so an in-app audit-write failure does not trigger another external greeting.
- This is retryable at-least-once delivery, not a provider-backed exactly-once guarantee: a process crash after provider acceptance but before the sent-state write can still cause a duplicate on lease recovery.


## Phase 4 increment — audit search permission regression (2026-12-09)

- Added an integration regression using the real authorization middleware to prove that audit search returns 403 for a firm role without `audit:view`, while the existing tenant-isolation tests continue to verify firm boundaries.


## UI Minimalisation workstream — 2026-12-09

A separate UI enhancement branch, `project/ui-minimalisation`, has been created from the current `project/production-readiness` head so the visual redesign can proceed independently without changing or merging the Phase 4 branch. This is a stacked development baseline: the UI branch includes the current production-readiness code as its parent; it is not a release to `main`.

The work is governed by `docs/UI_MINIMALISATION_ROADMAP.md` and `docs/UI_MINIMALISATION_ACCEPTANCE_CHECKLIST.md`. The objective is to reduce visual clutter and standardise navigation, dashboards, data workspaces, forms, accessibility and responsive behaviour while preserving every API, workflow, permission boundary, audit rule and manufacturing/quality/finance control.

The first commit establishes the roadmap and acceptance gates. No UI screen migration is yet claimed complete. Next engineering steps are to inventory the shared design-system primitives and conformance findings, then select a low-risk, high-visibility screen batch for actual component migration. Phase 4 remains separately in progress on `project/production-readiness`; this UI branch does not change its acceptance status.


### UI Minimalisation — first implementation batch (2026-12-09)

- Created the isolated branch `project/ui-minimalisation` from the current `project/production-readiness` head. This is a stacked development branch and is not merged into `main`.
- Added the UI minimalisation roadmap and acceptance checklist.
- Audited the current UI standards, conformance rules and shared `AppTextInput`, `FormField` and `WorkspaceButton` primitives.
- Migrated the Pack Serialisation screen's Back, Generate, Print, Revoke and Previous/Next actions to the shared `WorkspaceButton`. Existing callbacks, request flow, validation, loading and disabled states are retained.
- The Pack Serialisation screen already used `AppTextInput` within `FormField`; this migration introduces no raw React Native `TextInput` and does not alter QR, batch, QC or revocation business logic.
- This is the first focused UI migration, not completion of the broader UI programme. The screen inventory, dashboard/navigation review, wider module migrations, accessibility/device checks and exact-head validation remain open.


### UI Minimalisation — shared list-toolbar migration (2026-12-09)

- Replaced the hand-built primary action inside the shared `ListToolbar` with `WorkspaceButton`. All list screens that use `ListToolbar.primaryAction` now inherit the same button styling, icon spacing, disabled/loading support and accessible button label from the shared primitive.
- Search, filter rendering, item counts, action callbacks and list data behaviour are unchanged.
- Together with the Pack Serialisation action migration, this establishes the first cross-screen component standardisation batch. Exact-head typecheck, UI conformance, unit tests and production build are still pending.


### UI Minimalisation — second implementation batch (2026-12-09)

- Standardised the shared `EmptyState` call-to-action on `WorkspaceButton`.
- Standardised both dashboard recovery actions on `WorkspaceButton`; dashboard data loading and retry callbacks are unchanged.
- Simplified the sidebar by removing the redundant WORKSPACE caption and slightly increasing separation after Dashboard. Canonical navigation groups, role/permission filtering, routes, active state and expand/collapse behaviour are unchanged.
- Added `docs/archive/UI_MINIMALISATION_SCREEN_INVENTORY.md`, a route-derived inventory with risk and rollout order. It explicitly distinguishes route inventory from screen-by-screen inspection.
- Updated the acceptance checklist to reflect completed changes and keep visual inspection, cross-device checks and CI/UAT gates open.


### UI Minimalisation — dashboard and shared-surface refinement (2026-12-09)

- Reduced visual weight of shared `MetricTile` cards by moving them to the theme's secondary surface, removing the decorative border and tightening vertical padding. Values, helper text, tone/icon cues, loading skeletons, click targets and drilldown callbacks remain unchanged.
- This is a shared primitive change, so all adopting workspaces receive the same quieter KPI treatment; visual validation across light/dark themes and narrow screens remains required.


### UI Minimalisation — Product Queries batch (2026-12-09)

- Migrated Product Queries status-transition and lead-conversion actions to the shared `WorkspaceButton` variants. Existing action callbacks, conditional visibility and API calls remain unchanged.
- Replaced blocking error alerts in Product Queries loading, pagination, status update and lead conversion flows with the existing toast provider; success feedback remains a toast.
- Added accessible labels to the image-preview trigger, close control and full-size image. The full-screen image lightbox remains a raw modal by design; it is not a form/dialog migration.
- Updated the screen inventory and checklist. Query list loading, pagination, filtering, status counts, record data and conversion behaviour were not otherwise changed.

### UI Minimalisation — Leads workspace state migration (2026-12-09)

- Standardised the Leads pipeline's initial loading, first-load failure/retry and zero-results presentation using the shared `WorkspaceLoading`, `WorkspaceError` and `EmptyState` primitives.
- The empty state distinguishes an empty pipeline from a search with no matches. The create-first-lead action remains permission-gated by `contact:create`; the populated pipeline retains its retry action through `WorkspaceButton`.
- Existing pipeline stages, summary calculations, search, pagination, lead movement, detail navigation and API behaviour are unchanged.
- Responsive/device and assistive-technology acceptance remains open. The current branch's backend CI has a separate failing doctor-greeting scheduler test and is not green.

### UI Minimalisation — Sales list state consistency (2026-12-09)

- Orders and Quotations now use the shared `WorkspaceButton` for retry actions rather than bespoke text links.
- Quotations distinguish no matching search results from an empty quotation list and offer a clear-search action. Creating the first quotation remains permission-gated by `quotation:create`.
- Existing DataTable loading, refresh, pagination, filters, record selection, quotation GST/print calculations, API contracts and order workflows are unchanged.
- Responsive/device and assistive-technology acceptance remains open pending the normal verification suite.

### UI Minimalisation — Product catalogue empty state (2026-12-09)

- Refined the product catalogue empty state with separate search/no-data messaging and a clear-search action.
- Aligned the empty-state create action with the existing `product:create` permission gate.
- Product filtering, pagination, pricing, product detail/edit behaviour and API calls are unchanged.


## UI minimalisation progress — 2026-12-09

**Working branch:** `project/ui-minimalisation` (kept separate from `project/production-readiness`; no merge or branch deletion).

The focused screen passes now recorded in the UI inventory/checklist cover shared shell primitives, dashboard recovery actions, Pack Serialisation, Product Queries, Leads, Orders, Quotations and the Product catalogue. Recent Orders/Quotations/Products changes preserve existing list, filter, pagination, navigation and permission behaviour; Leads preserves stage movement, summaries, search and pagination. These are targeted consistency migrations, not full redesigns.

The branch compares as 41 commits ahead and 0 behind `project/production-readiness` at the latest comparison. Remaining work is substantial: broader design-token/typography/spacing adoption, full navigation and dashboard review, remaining CRM/procurement/sales/inventory screens, critical workflow screens with focused regression tests, accessibility/responsive device checks, and exact-head CI plus staging/business acceptance. The latest documentation commits have no associated workflow runs returned by the GitHub Actions commit-run lookup; therefore this branch is **not declared CI-green or complete**. No staging, physical-device or business-owner acceptance is claimed.


### Additional CRM UI minimalisation pass — 2026-12-09
- Contacts now use shared WorkspaceError/WorkspaceButton for load recovery and EmptyState for empty/no-search-match feedback. Contact creation stays permission-gated.
- Vendor empty-state create action now matches the toolbar's `vendor:create` permission gate; search clearing remains available to all users who can view vendors.
- These changes do not alter contact/vendor APIs, pagination, ledger calculations, balances or record workflows. Device/role verification and CI remain required.


### UI minimalisation — procurement recovery state (2026-12-09)
- Purchase requisitions now use the shared WorkspaceError component for first-load failures and a retry action that reuses the existing loader. Errors during later refreshes remain inline so previously loaded requisitions are not hidden.
- Existing status filtering, pagination, create/submit/review permission checks, supplier quotation comparison and API/business workflows were left unchanged.
- This is another focused screen-state migration, not a completed procurement redesign. Responsive/accessibility checks and exact-head CI remain outstanding.


### UI minimalisation — campaigns recovery state (2026-12-09)
- Campaigns now use the shared WorkspaceError for an initial load failure when there are no records, with retry through the existing campaign fetch function. If records are already visible, a later load error remains inline to avoid hiding the existing list.
- Existing campaign filtering, pagination, social promotion feed, publish workflow, lifecycle actions and permission-gated creation were not changed. Responsive/accessibility verification and exact-head CI remain outstanding.


## UI minimalisation — customer workspace

- Customer list loading failures now use the shared workspace error state with retry instead of a blocking alert. If a refresh or later-page request fails after customers are already visible, the existing list remains on screen with an inline retry action.
- Empty customer results now distinguish an empty segment from a search with no matches and provide a clear-search action. Customer creation remains gated by `customer:create`; customer ledger, GST/cash filtering, segment selection, pagination and detail actions are unchanged.
- Verification: source-level migration only; run the frontend typecheck, UI conformance suite and customer/ledger regression tests before treating this screen as accepted.


## UI minimalisation — medical representative directory

- Medical Representative directory load failures now render the shared workspace error and retry state instead of relying only on a toast. When records are already visible, the list is retained with an inline retry action.
- Empty search results are distinguished from a genuinely empty directory. The clear-search action is always available, while Add Representative remains gated by `mr:create`.
- Territory transfer, edit/delete permission gates, pagination, attendance, visits, expense, hierarchy and dashboard workflows are unchanged. Verification is still required through frontend typecheck, UI conformance and MR workflow regression tests.


## UI minimalisation — Sales CRM recovery states

- Sales CRM now records separate load errors for complaints, samples, targets, users and commission data. Initial failures with no list data show the shared retry state; a successful resource response clears only that resource's error.
- Previously loaded records remain visible when refreshes fail. Complaint/sample paging and filters, target-period selection, commission calculations and create/resolve/delete/status actions were not intentionally changed.
- This is a source-level UI recovery migration. Focused tests, role checks, responsive/accessibility review and exact-head CI remain outstanding.


## UI minimalisation — doctor directory

- Doctor directory fetch failures now use the shared workspace error/retry state. If a later page or refresh fails, loaded records remain visible alongside the error.
- Empty results distinguish a genuinely empty directory from search/category filters with no matches and provide a clear-filters action.
- Classification, birthday/event, doctor nomination and approval flows were left unchanged. This pass does not complete the other doctor workspace tabs; tests, role checks, responsive/accessibility review and exact-head CI remain outstanding.


## UI minimalisation — doctor workspace tabs (2026-12-09)

- Added persistent, tab-specific load errors and shared retry states to the Doctor Classification Matrix, Birthdays & Reminders, Approval Inbox and My Nominations tabs.
- A successful reload clears only its own tab error. Failed refreshes preserve previously loaded matrix, event, approval and nomination records.
- Empty classification/event/approval/nomination states are shown only after a successful request, avoiding false “no data” messages during service failures.
- Approval decisions, duplicate review, hierarchy routing, nomination resubmission, permissions and API contracts were not intentionally changed.
- Verification remains pending: focused doctor workflow tests, UI conformance, frontend typecheck/build, role/device/accessibility review and exact-head CI.


## UI minimalisation — Medical Representatives field operations (2026-12-09)

- Added persistent load-error and retry feedback for attendance, visits, expenses and portfolio assignments. Failed refreshes no longer rely only on transient toasts or clear previously loaded records.
- Added persistent initial-load recovery to the MR performance dashboard and administrator reporting-hierarchy view.
- Successful requests clear the corresponding resource error; retry callbacks reuse the existing data loaders.
- Existing GPS attendance/visit requirements, sample inventory behaviour, expense approval and reversal controls, auditable territory transfer, reporting hierarchy validation and permission gates were not intentionally changed.
- Verification remains pending: MR workflow regression tests, UI conformance, frontend typecheck/build, role/device/accessibility review and exact-head CI.


## UI minimalisation — procurement and inventory integrity (2026-12-09)

- Standardized Purchase Orders list failure feedback with shared WorkspaceError retry; failed list loads no longer render the empty-result state.
- Standardized Inventory Reconciliation and recent stock-movement failure feedback with shared retry controls.
- During a failed reconciliation refresh, previously loaded report data remains available for context, while variance empty states are suppressed so stale data is not presented as a fresh clean result.
- This is a read-only UI recovery pass. No inventory repair, stock ledger mutation, purchase-order status transition or procurement business logic was introduced.
- Verification remains pending: purchase-order detail retry review, inventory reconciliation regression tests, UI conformance, frontend typecheck/build and exact-head CI.


## UI minimalisation — Goods Received Notes recovery (2026-12-09)

- Added a dedicated shared retry state for GRN list and pagination failures, distinct from detail and workflow/action errors.
- Suppressed the “No GRNs found” empty state when a list request fails and retained previously loaded GRNs for context.
- Retry reloads the first page. No GRN verification/rejection, supplier-return, COA review, traceability or permission logic was changed.
- Verification pending: GRN detail retry semantics, workflow regression tests, UI conformance, typecheck/build and exact-head CI.


## UI minimalisation — Main Inventory workspace recovery (2026-12-09)

- Added persistent shared retry feedback for main stock-list and inventory pagination failures.
- Added independent dead-stock and stock-transfer load errors; failed requests no longer replace existing records with empty arrays or show misleading empty states.
- Failed refreshes preserve previously loaded records. Retry reuses the existing loader.
- No intentional changes to stock adjustments, additions, transfers, ledger operations, costing/valuation or inventory mutation rules.
- Verification pending: inventory/transfer/dead-stock regression tests, UI conformance, frontend typecheck/build, role/device/accessibility review and exact-head CI.


## UI minimalisation — Dispatches and movement archive (2026-12-09)

- Dispatch load errors now remain visible with existing dispatch rows after refresh or pagination failures; the no-dispatch empty state is suppressed while an error is active.
- The historical stock movement archive retains previously loaded rows when a refresh fails and shows retry feedback without presenting an empty result.
- No intentional changes to dispatch status/lifecycle, challan eligibility, shipment details or archive read-only behaviour.
- Verification pending: dispatch/archive regression tests, UI conformance, frontend typecheck/build and exact-head CI.


## UI minimalisation — Incoming QC recovery (2026-12-09)

- Initial incoming-QC list errors now use shared retry feedback.
- Quarantine-lot and eligible-entry pagination errors are independently visible and retryable without discarding previously loaded records.
- False empty states are suppressed when the initial load fails.
- No intentional changes to QC specification approval, inspection results, independent QA disposition, quarantine eligibility or permission checks.
- Verification pending: incoming-QC regression tests, UI conformance, frontend typecheck/build and exact-head CI.


## UI minimalisation — Purchase Orders recovery (2026-12-09)

- Purchase-order list rows remain visible during refresh/search loading when prior data exists.
- List errors and detail errors now have separate retry feedback; detail retry is scoped to the selected purchase-order modal.
- Failed refreshes preserve the last successful list; successful refresh clears the list error.
- No intentional changes to read-only purchase-order behaviour, approvals, receipts, supplier or pricing rules.
- Verification pending: purchase-order regression tests, UI conformance, frontend typecheck/build and exact-head CI.


## UI minimalisation — Purchase Requisitions refresh resilience (2026-12-09)

- Existing requisition rows remain visible while status/refresh requests are loading.
- Failed list requests suppress the no-requisitions empty state and retain retry feedback.
- No intentional changes to requisition creation, submission, approval/rejection, supplier quotation comparison or independent-review rules.
- Verification pending: requisition regression tests, UI conformance, frontend typecheck/build and exact-head CI.


## UI minimalisation — Manufacturing workspace recovery (2026-12-09)

- Added per-dataset persistent load errors and active-tab retry actions for manufacturing workspace data.
- Batch and raw-material pagination failures now remain visible and retryable without discarding loaded rows.
- Successful dataset reloads clear the corresponding error; unrelated dataset state is preserved.
- No intentional changes to BMR generation, batch lifecycle, production planning, QC sign-off, CoA, traceability, stock consumption or GMP controls.
- Verification pending: manufacturing regression tests, UI conformance, frontend typecheck/build and exact-head CI.


---

## Modern UI transformation programme — 2026-12-09

User-approved scope: all CRM modules. Visual direction: modern enterprise SaaS. Work proceeds in large sequential batches on `project/ui-minimalisation`, with no merge to the production-readiness branch or main without explicit approval.

### Batch 1 — Foundation and global shell
- Updated shared light/dark theme palettes to neutral slate surfaces with a restrained terracotta brand accent; semantic status colours retained.
- Standardised shared radius tokens and tightened sidebar spacing without changing route coverage or permission filtering.
- Reduced shared page-header and list-toolbar spacing and aligned workspace navigation/shared surfaces to the new design language.

### Batch 2 — Dashboard and overview
- Expanded the responsive desktop dashboard canvas and reduced excess vertical spacing.
- Contained quick actions in a consistent surface and standardised analytics chart cards.
- No intentional changes to dashboard data sources, financial calculations, date ranges, KPI values, role visibility, drilldowns or refresh behaviour.

### Remaining work
CRM/commercial, inventory/procurement, manufacturing/GMP, finance/compliance, administration/support and cross-module accessibility/responsive/performance regression remain. Theme/device visual review, UI conformance, frontend typecheck/build, relevant tests and exact-head CI have not yet been verified for these batches.


## Modern UI transformation — CRM and commercial batch (2026-12-09)

- Refined Sales Workspace content width and spacing; Leads board summary/deal cards; Contacts canvas/search spacing; Doctors header/control rhythm; and Campaign statistics/card surfaces.
- Orders and Quotations inherit the refreshed shared theme and radius tokens; no intentional changes to their table, search, pagination, detail or action workflows.
- No intended changes to sales calculations, lead stage transitions, campaign lifecycle, doctor records, role permissions, APIs or backend behaviour.
- Verification pending: CRM role variants, lifecycle actions, filters/search/pagination, focused tests, UI conformance, frontend typecheck/build and exact-head CI.


## Modern UI transformation — Inventory, warehouse and procurement batch (2026-12-09)

- Expanded the Inventory responsive content canvas and compacted header/summary/control spacing.
- Standardised Dispatch cards/content width, Stock Movements toolbar/table spacing and Inventory Reconciliation content spacing.
- Aligned GRN cards/toolbars and Purchase Orders/Requisitions list surfaces with shared modern design tokens.
- No intentional changes to stock mutations, lot lineage, warehouse filters, transfers, dispatch lifecycle, GRN verification/returns, PO approvals/receipts or requisition approval rules.
- Verification pending: inventory/procurement workflow regression, role/device review, UI conformance, frontend typecheck/build and exact-head CI.


## Modern UI transformation — Manufacturing and GMP visual foundation (2026-12-09)

- Standardised manufacturing shared cards, spacing and surfaces; increased primary/outline and batch lifecycle action targets to at least 44px.
- Standardised manufacturing modal input/select/action minimum heights and MRP plan card/control surfaces.
- No intentional changes to batch lifecycle, production scheduling, MRP calculations, material consumption, BMR, CoA, QC sign-off, genealogy, QR traceability or GMP controls.
- Verification pending: manufacturing/QC regression, BMR/CoA print review, UI conformance, frontend typecheck/build and exact-head CI.


## Modern UI transformation — Finance and compliance batch (2026-12-09)

- Standardised Payments, Ageing, GST Returns, Credit Notes and Compliance card/summary surfaces and spacing.
- Aligned Approval Centre queue cards and tightened Audit/Reports header spacing.
- No intentional changes to financial calculations, payment allocation/reconciliation, GST filing/evidence, credit-note approval, compliance lifecycle, approval sequencing or audit records.
- Verification pending: financial/compliance workflow tests, role/device review, UI conformance, frontend typecheck/build and exact-head CI.


## Modern UI transformation — Administration and support batch (2026-12-09)

- Refined RBAC user/role cards and role-selection controls, Profile settings surfaces, More navigation spacing, Queries tabs/search, AI analytics configuration surfaces, Pricing header/actions and Sales Pipeline summary/deal cards.
- No intentional changes to RBAC grants, user activation, profile security, query triage, AI configuration/storage, pricing calculations or pipeline stage transitions.
- Verification pending: role/permission and settings/security regression, focused tests, UI conformance, frontend typecheck/build and exact-head CI.


## Modern UI transformation — cross-module accessibility foundation (2026-12-09)

- Raised shared input and standard control tokens to 44px (small-button token 40px).
- Set DataTable desktop rows and pagination controls to a 44px minimum and aligned mobile card radii with the shared system.
- Full route-by-route keyboard/focus, screen-reader, contrast, responsive overflow, UI conformance, typecheck/tests/build and exact-head CI verification remain pending.


## Modern UI transformation — Sales and invoice control batch (2026-12-09)

- Sales Returns: tightened spacing and aligned modal choice/action controls with the 44px minimum touch target.
- MR My Day and Sales Intelligence: tightened content spacing and aligned interactive selectors, rows and inputs with shared sizing.
- Sales and Purchase Invoices: enlarged add/row-action targets and standardised filter, status, mode and item-entry controls to 44px minimum sizing.
- No intentional changes to invoice calculations, GST, payment status, invoice lifecycle, returns processing, field-day assignment or intelligence calculations.
- Regression and device review remain open; final-head CI must be rerun after the complete programme.


## Modern UI transformation — manufacturing sub-workspace foundation (2026-12-09)

- Shared manufacturing styles now wrap section/action rows, use a modern bordered consumed-material surface and enforce 44px minimum targets for void/delete/remove/add-row actions.
- Raw Materials Ledger and Delete actions now use 44px minimum touch targets.
- No intentional changes to production, raw-material, QC/QA, BMR, QR, batch lifecycle or traceability logic. Dedicated regulated-workflow regression and quality-owner review remain required.


## Modern UI transformation — manufacturing production/material controls (2026-12-09)

- Enlarged production batch trace, stage completion/skip/fail, expansion, document and lifecycle action hit areas; enlarged raw-material filter, search-clear, edit, ledger and delete controls.
- Manufacturing section/action rows wrap on narrow layouts.
- No intentional changes to callbacks, production stages, batch lifecycle, material eligibility/consumption, QC sign-off or independent QA release. Focused workflow regression and quality-owner acceptance remain pending.


## Modern UI transformation — public medicine verification (2026-12-09)

- Refreshed public batch and pack verification pages with theme-aware cards, shared typography, spacing and clearer verification status/error surfaces.
- Preserved token validation, public endpoints, cache behaviour, verification semantics, displayed medicine/batch/manufacturer fields and regulatory disclaimers.
- Valid/invalid/expired/revoked token regression, privacy checks and QR scan responsive review remain pending.


## Modern UI transformation — authentication accessibility (2026-12-09)

- Login password visibility control now has an explicit accessible name and 44px minimum hit area; password-recovery and return-to-login links also use 44px minimum targets.
- No intentional changes to authentication, MFA, password-reset validation or session behaviour. Focused regression and assistive-technology review remain open.


## Modern UI transformation — GMP material master/pharmacopoeia controls (2026-12-09)

- Enlarged Raw Material form close, option chips, presets and material category/unit controls to 44px minimum touch targets.
- Enlarged Pharmacopoeia review tabs, bulk import, filters, search-clear, verify/import and monograph-reference controls; adopted shared radius tokens.
- No intentional changes to material classification, Schedule E1, API/AFI verification, import or master-data refresh logic. QA/procurement workflow regression remains pending.


## Modern UI transformation — product catalogue/forms (2026-12-09)

- Updated shared product styles for 44px search/add/filter/action targets and modernised view/type/dropdown/edit/delete controls; retained existing larger form input sizing.
- Product add/edit full-screen sheet remains a documented exception.
- No intentional changes to SKU/variant, pricing/MRP/GST, packaging/BOM, stock/reorder, image, delete-permission or inventory-ledger behaviour. Focused product regression and responsive review remain open.


## Modern UI transformation — QC and BOM dialog controls (2026-12-09)

- Aligned Finished Product QC, Manufacturing Completion/QC Sign-off and BOM dialog close, choice, Pass/Fail, split-yield, add/remove-row and footer controls to 44px minimum hit areas.
- No intentional changes to approved QC specification, test-result, independent QA/release, yield/split, BOM ingredient/stage or recipe activation logic. QA-owner and focused workflow regression remain mandatory.


## Modern UI transformation — manufacturing modal close controls (2026-12-09)

- Increased BMR Report, CoA, Launch Batch and Stock Trace dialog close targets to 44px while preserving accessible labels and callbacks.
- No intentional changes to BMR, CoA, batch launch or traceability business logic; focused regression remains pending.


## Modern UI transformation — remaining screen coverage and shared modal chrome (2026-12-09)

- Completed the remaining uncovered direct UI files with targeted updates: Production Scheduler BMR action, raw-material delete footer, Product Add/Edit close/remove/footer controls and shared AppModal close/footer controls.
- Shared AppModal now uses 44px close and footer targets with wrapping footer groups; this also improves dialogs already consuming the shared modal component.
- Confirmed Manufacturing Units, Product Detail, Batch Lifecycle Cockpit and public QR route files already inherit shared components/styles or delegate to refreshed public verification components.
- No intentional changes to manufacturing scheduling, batch evidence, stock deletion guard, unit master, product pricing/variants/BOM or QR token verification logic. Responsive and workflow regression remains pending.


## UI minimalisation — exact-head automated verification (2026-12-09)

Verified on `project/ui-minimalisation`, commit `8f8af1be7cdc4636a6caf008c937de971888942f`: TypeScript, frontend unit tests, production web build, backend ESLint, all three Jest shards, admin/frontend and backend dependency audits, Gitleaks, and CodeQL with zero-open-alert enforcement all completed successfully. GitHub Actions runs: Project quality checks `48337149161`, Dependency and secret security checks `48337149345`, CodeQL `48337149158`.

Automated CI is green. Manual responsive/device review, keyboard/focus and screen-reader checks, role-based business workflow regression and quality-owner acceptance remain open; CI success is not being represented as completion of those checks.


## Phase 4 — Approval Centre record queue (2026-12-09)
- Added read-only `GET /api/workspace/approvals` (`server/services/approvalQueueService.js`). It lists pending purchase requisitions, purchase orders, sales orders, product and incoming-material quality specifications and supplier returns, gated by each source's existing permission, scoped to the firm, bounded (default 10, maximum 25 per source) and reporting truncation and partial sources.
- Records created by the requesting user carry `canDecide: false` and no actions. Decisions are sent by the admin screen to the existing domain endpoints with an Idempotency-Key; the queue holds no approval state of its own, so authority checks, maker-checker, atomic transitions and audit logging stay in the domain modules.
- Not covered: stock transfers (approve has no maker-checker), doctor onboarding, MR expenses, goods receipts, sales returns and bank verification (count-and-link only). Stale-record handling relies on each domain endpoint's 409 and is not verified against a database outside CI.
- Fixed a flaky CI test (`doctorGreetingsScheduler`, firm-isolation case) that assumed firm iteration order.
- CI on head `bdc2e9b82f62983250723498548773f4e4ef2931` (2026-12-09): Project quality, CodeQL and Dependency/secret security all passed for both push and pull_request (run ids 48345860502, 48345860547, 48345860660, 48345883918, 48345884091, 48345883932). PR #146 reported mergeable/clean. This is engineering verification only; it does not replace the open operational and business sign-offs.

## UI minimalisation — Doctors directory load-state correction (2026-12-09)

- Prevent the directory's successful-empty-state message from rendering when the initial Doctors API request fails. The error and retry control remain visible; successful empty responses continue to show the empty-state prompt.
- Existing doctor records, search/filter behavior, onboarding approval actions, hierarchy gates and API contracts are unchanged.
- Exact-head CI is required after this correction; role-based operational/UAT review remains separate.


## Manufacturing compliance and frontend usability — consolidated follow-up (2026-12-11)

- Internal audit creation now checks the manufacturing unit and assigned auditor firm membership concurrently. `Promise.allSettled` preserves the established warehouse-first error precedence if both checks fail; no tenant boundary, audit payload or validation rule changed.
- Product catalogue tablet layout now hides the secondary size-variant column at tablet widths while keeping name, type and action visible. Desktop and mobile layouts and all product data remain unchanged.
- Added a regression guard for the audit read grouping/error precedence; exact-head CI remains the acceptance gate.
- Compatibility detail: explicit page-only requests retain a 25-row default; callers that do not request pagination retain the legacy array response with a bounded 1,000-row default. Both paths expose total-count metadata, and the legacy response explicitly marks truncation.

## Perf/premium-efficiency merge into production readiness (2026-12-10)

- Merged `perf/premium-efficiency` (4938b9cf) into the production-readiness branch. Both intents survive: the performance work (lazy route wrappers, `printWindow`, parallel server reads, infinite-scroll triggers, `formatMoney`/`formatNumber`) and the structural reorganisation (routes under `app/<route>/index.tsx` delegating to `features/<domain>/…`, extracted hooks and modals).
- Route layout after the merge: `app/<route>.tsx` holds the lazy `Suspense` wrapper, the implementation lives in `screens/<Name>Screen.tsx`, and sections, hooks and modals sit in the mirrored `features/<domain>/` tree. `medicalreps` follows the same shape; its former `app/medicalreps/index.tsx` moved to `screens/MedicalrepsScreen.tsx`.
- Conformance coverage widened: `scripts/ui-conformance.cjs` and `scripts/any-baseline.cjs` now scan `screens/` as well as `app/` and `features/`. The perf screens had never been measured, so their existing `screen-too-long` and `inline-style-object` counts were baselined rather than fixed in this change. Lazy route wrappers are exempt from `root-level-domain-screen` because they are loading boundaries, not screens.
- Frontend ESLint warning cap raised 78 → 80 for the two exhaustive-deps warnings the merged screens add; server warning budget lowered 113 → 111 after removing the unused bindings the merge introduced.
- Verification: `tsc --noEmit` clean, frontend `npm test` 261/261, server Jest 1559/1559, server ESLint 111 warnings at budget, `npm run build` exports the web bundle. Manual responsive, keyboard, screen-reader and role-based workflow review remain open.


## Consolidated branch integration — 2026-12-12

- The production-readiness implementation history remains in this project file.
- The full performance and efficiency implementation log from the performance branch is retained at `docs/archive/PERFORMANCE_IMPLEMENTATION_LOG.md`.
- The active performance roadmap and regenerated server query inventory are retained at `docs/archive/PERFORMANCE_ROADMAP.md` and `docs/PERFORMANCE_QUERY_INVENTORY.md`.
- Integration preserves the complete commit ancestry of `fix/perf-stabilise` (including `perf/premium-efficiency`) and `project/production-readiness`; the combined tree is validated together before merging to `main`.

## Route layout reconciled with main — 2026-12-10

- The 19 lazy routes are back on main's shape: `app/<route>/index.tsx` is the 12-line `lazy()` + `Suspense` + `RouteLoadingSkeleton` wrapper and the implementation lives in `screens/integrated/RouteScreen_<route>.tsx`. The earlier `app/<route>.tsx` + `screens/<Name>Screen.tsx` pair described above is retired.
- The bodies are this branch's (style extraction, `FilterChip`, skeleton work) merged three-way with main's edits, so neither side's fixes were dropped.
- Vercel's build now installs `scripts/requirements-fonts.txt` into an isolated venv before running `generate-web-fonts.py`, matching CI.

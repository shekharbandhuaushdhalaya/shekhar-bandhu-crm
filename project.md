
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

**Working branch:** `project/production-readiness`  
**Status date:** 2026-12-09  
**Current milestone:** Production-readiness consolidation PR #145 has been merged to `main` at `a93cf564adc50487d884540478669467efab321e`. The long-lived `project/production-readiness` branch has been recreated from that merged baseline for the next improvement cycle. Future implementation belongs on this branch; `main` remains the release baseline. The post-merge commit passed Project Quality, CodeQL and Dependency/Secret Security workflows. Staging, field, finance, physical-label and production-operations acceptance gates remain distinct from CI and are not claimed complete.

## Project objective

Maintain a reliable, accessible CRM and operational workspace for Shekhar Bandhu Aushadhalaya, including sales, customer/vendor management, inventory, manufacturing, quality/compliance, medical-representative workflows, finance and public batch verification.

## Master project delivery phases

The complete remaining improvement programme is now organised into five sequential phases: (1) Business Process Integrity, (2) Unified Business Workspaces, (3) Manufacturing and Quality Excellence, (4) Intelligence and Automation, and (5) Enterprise Readiness and Acceptance. The authoritative scope, deliverables and exit criteria are maintained in [`docs/PROJECT_DELIVERY_ROADMAP.md`](docs/PROJECT_DELIVERY_ROADMAP.md).

| Master phase | Focus | Current status |
|---|---|---|
| 1 — Business Operations Foundation | CRM, MR field operations, sales, procurement, inventory, dispatch, finance and operational controls | **Engineering implementation substantially complete; operational sign-off pending** — MR hierarchy/doctor approvals, explicit quota authority, sample COGS and exact-lot return controls, supplier returns, bank statement authority verification, payment approver audit, operator idempotency recovery, sales-fulfillment reconciliation and currency-safe KPIs are integrated; owner policy, legacy-data, finance settlement, staging, quality and field acceptance gates remain |
| 2 — Unified Business Workspaces | Customer 360, MR My Day, approval centre, inventory control centre and transaction timelines | **Engineering substantially implemented; verification and operational acceptance pending** — exact customer/supplier source drilldowns, permission-scoped approval counts, inventory movements and MR posted-receipt separation are implemented. Final CI/security validation and role-specific web/mobile UAT remain; see `docs/PHASE_2_ACCEPTANCE_CHECKLIST.md`. |
| 3 — Manufacturing and Quality Excellence | BOM, production planning, BMR, QC/QA, release, batch QR, recalls and quality systems | **Started** — existing controlled BOM/reservation, BMR, QC/QA, release, QR, genealogy and recall workflows are being connected through a bounded read-only Batch Lifecycle Cockpit. Backend route, responsive UI entry point and initial regression tests are added; full lifecycle gap audit and staging acceptance remain. |
| 4 — Intelligence and Automation | Management analytics, forecasting, automation and actionable insights | **Later phase** — existing analytics and security foundations will be audited after Phase 3 |
| 5 — Enterprise Readiness and Acceptance | Multi-company, mobile/offline, scale, security, backup/restore, monitoring, deployment and UAT | **Later phase** — real environment and owner acceptance evidence required |


The earlier three-domain roadmap and historical engineering milestones remain useful as domain inventories and verification history; they do not override the new five-phase execution order. Phase 2 exit evidence and Phase 3 manufacturing acceptance scenarios are tracked separately in `docs/PHASE_2_ACCEPTANCE_CHECKLIST.md` and `docs/PHASE_3_ACCEPTANCE_CHECKLIST.md`.


## Real-world operating scenario pass

A new end-to-end review is underway in [`docs/REAL_WORLD_SCENARIO_AUDIT.md`](docs/REAL_WORLD_SCENARIO_AUDIT.md). It covers tenant membership, roles and separation of duties, procurement/GRN, concurrent inventory, manufacturing exceptions, QC and release, batch/pack traceability, sales/dispatch/returns, finance, offline retries and disaster recovery. The first pass added firm-membership checks for quality-audit assignments and training-record operators, and tenant-scoped validation of audit locations. Inventory reconciliation now uses bounded database-side comparison and marks capped reports incomplete. Idempotent requests abandoned for more than 15 minutes move to an explicit `needs_review` state instead of being replayed automatically. Razorpay checkout verification now confirms provider-side capture and exact amount; webhook processing supports stale-claim recovery, and overpayments remain unallocated customer credit. Focused tests cover these paths. All three required workflows passed on `566a67423837c158246a3e542eaf722d42d3b88b` (Project Quality, CodeQL, Dependency/Secret Security); subsequent documentation reconciliation is being revalidated on the latest branch head. The controlled operator workflow for resolving uncertain idempotency outcomes and the read-only invoice-to-dispatch/collection reconciliation report are implemented on this branch. Production-like query-plan verification, live payment sandbox/webhook delivery, settlement/refund/chargeback handling and finance UAT remain open.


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

**Implemented on this branch; staging acceptance remains pending.** After finished-product QC approval, opening or printing the BMR generates a firm-and-batch-scoped QR label. Before separate independent market release, public scans return `NOT_RELEASED`; after release, the same QR verifies the batch. The QR label is embedded in the BMR print/export. Scanning opens the public verification page with the consumer-approved medicine details, batch number, manufacturing/expiry dates and manufacturer information. Expired, recalled and revoked batches do not show as verified. The raw token is not stored in the database; only its hash is persisted. See [`docs/BATCH_QR_TRACEABILITY.md`](docs/BATCH_QR_TRACEABILITY.md). The independent market-release gate is intentionally stricter than QC signoff alone.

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

External gates still need real environment access: configure the runner and repository secrets/variable, verify encrypted off-site backup delivery, select/configure remote error monitoring and alert routing, inspect deployed CSP reports before enforcement, test production health alerts with the named on-call owner, and complete a real staging restore drill plus UAT/manufacturing rehearsal. See `docs/PRODUCTION_READINESS_PHASE_PLAN.md` and `docs/OPERATIONS.md`.

Phase 3 repository implementation passed all three workflows on `0fbdb015cf23402038b1d589d1ea71d7390ccce4`: project quality `47863683713`, CodeQL `47863683606`, and dependency/secret security `47863683497`. Backend ESLint/Jest passed (206 suites, 1,067 tests); frontend TypeScript, 131 tests and web export passed; CodeQL zero-alert enforcement, both dependency audits and Gitleaks passed.

Phase 3 is therefore repository-implemented and CI-verified but not fully production-verified. No provider configuration, backup upload, restore drill or live deployment validation is claimed without evidence.

## Medical Representative real-world scenario track

The MR module already provides MR records, territory/account assignments, attendance/GPS, doctor visits, tour/PJP plans, sample bags and acknowledgements, expenses, and performance reporting. This audit now treats those capabilities as one controlled field-sales workflow: territory assignment → approved tour plan → attendance → account visit/product detailing → follow-up → permitted batch-tracked sample handover → quote/order capture → expense submission and approval → manager review. It also covers offline retries, concurrent sample quotas, reassignment, leave, MR deactivation and historical retention.

The MR code pass corrected tour-plan status persistence and GPS edge cases (zero-valued coordinates and invalid coordinate ranges). MR self-scope now fails closed for unmapped or conflicting identities, with authenticated scope middleware applied to all 24 routes carrying an MR identifier. A reusable record/body/query scope middleware now protects ID-addressed visit, expense, assignment, tour-plan and leave operations, as well as selector-based and organisation-wide reporting routes, including doctor matrix and event views; focused middleware regression tests have been added. The MR directory now describes deactivation accurately and explains that operational history is retained. Doctor monthly sample quota reservation is now an atomic conditional update inside the same transaction as sample consumption and visit creation; first-use counters are seeded from legacy visits so pre-deployment handovers count toward the current month. Concurrent-request and legacy-seeding regressions are included. Category-derived fallback limits have been removed. A doctor must have an explicit whole-unit monthly quota configured by an authorised administrator/owner; missing policy blocks handover. Visit sample handovers are now immutable through ordinary edits; visits with sample issues cannot be cancelled until stock is reconciled, while visits without samples use reasoned soft cancellation. Pending expense claims can be cancelled with audit metadata, approved claims are protected from deletion, and new expense approvals enforce maker-checker separation. RWA-012/013 PR quality and security checks passed (217 backend suites, 1,144 tests, frontend build/tests, CodeQL and dependency/secret scans). Controlled sealed-sample re-entry to the exact original lot is implemented with independent QC and witness approval. Remaining sample exceptions are damaged/expired/recalled or legacy-untraceable items and their approved disposition/reconciliation. Owner-approved effective-dated quota/commission policy, payout reconciliation, refund/chargeback settlement, and mobile/offline field UAT remain open. Returned samples now appear in a firm-scoped, paginated quality queue and support independent same-firm quality approval, a separate active-firm witness, documented destruction method/reason/evidence reference, optimistic concurrency and immutable disposal audit fields; no returned stock is reintroduced into saleable inventory. Approved MR expense claims now support a finance-referenced, maker-checker reversal with immutable actor/reason/reference metadata; the workflow records the claim correction but does not move money or post a ledger entry automatically. MR sample COGS now flows from explicit per-box/per-piece inventory cost basis through weighted field-bag costs, visit-linked batch allocations and quarantined returns; unknown legacy rates remain uncosted rather than being inferred. Visit cancellation now reverses PJP adherence atomically when no other active same-doctor visit satisfies the target. Other open risks include client-supplied geofence evidence and privacy, safe batch-aware sample return/reissue and damage/expiry/recall reconciliation, approved commission-policy configuration, legacy inventory cost-basis migration and valuation reconciliation and complete invoice-to-dispatch/collection/return reconciliation. Legacy approved expenses without submitter/approver identity remain blocked until a controlled migration policy is approved. MR DCR, dashboard, leaderboard, sales-performance and incentive metrics now distinguish visit/order values from net invoiced sales (finalized invoices less customer credit notes), use only configured targets and no longer invent commission or ROI values. Profitability uses verified sample-issuance costs where complete and remains explicitly unavailable when visit handover costs or commission policy are missing. See [RWA-005 in the real-world scenario audit](docs/REAL_WORLD_SCENARIO_AUDIT.md). CI verification for the latest code changes is pending; the MR track is not yet production-ready.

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


## Phase 2 progress — 2026-12-09

Customer 360's recent activity timeline now includes the linked sales order → posted challan → invoice → dispatch chain, alongside read-only posted ledger entries (including payments and credit notes) and sales returns. The backend order enrichment now selects the date/amount fields required for an accurate timeline, and a focused regression test covers the linked source records. The Approval Centre's read-only summary endpoint currently exposes five permission-scoped queue counts. Phase 2 remains in progress: exact ledger-entry drilldowns, broader collection-event coverage and role-specific responsive/mobile UAT remain outstanding.


### Phase 2 — supplier financial activity (2026-12-09)

Vendor details now include a recent financial activity timeline backed by the existing read-only supplier party-ledger endpoint. The timeline is hidden without `payment:view`, relies on server-side cash visibility filtering, and has loading, empty and failure states. This provides supplier invoice/payment/credit-note visibility without duplicating or mutating financial records. Supplier PO/GRN/return source-document drilldowns, MR My Day activity and inventory movement timelines are implemented. Exact ledger-entry drilldowns and role-specific responsive/mobile UAT remain open.


Customer 360 now also exposes an accessible retry action after partial activity-load failures. Retry re-requests the permitted source modules, while request sequencing and unmount protection prevent stale responses from replacing the currently selected customer's data.


### Phase 2 — MR and inventory timelines (2026-12-09)

MR My Day now displays a source-labelled daily activity timeline combining visits, collection commitments and active sales orders; promises are clearly not represented as posted payments. Inventory reconciliation now displays recent append-only stock movements (IN/OUT/adjustment), including source reference, warehouse, batch, quantity and resulting ledger balance. A permission-gated, tenant-scoped, read-only endpoint supports the feed and rejects malformed filters. Regression tests cover query safety and returned movement records. Remaining work includes supplier PO/GRN/return drilldowns, approval queues only where safe authority scopes are established, and role-specific responsive/mobile UAT.


Vendor details now include a source-document timeline for purchase orders, GRNs and supplier returns. The server endpoint is read-only, permission-gated by `vendor:view`, tenant-scoped through the source models, identifier-validated and bounded to 20 rows per source. Regression tests verify chronology, source references and invalid-ID rejection.


Supplier workspace now has two distinct histories: procurement source events (purchase orders, GRNs, supplier returns) and posted supplier ledger activity (available only with `payment:view`). The procurement timeline uses `vendor:view`, is tenant-scoped, read-only, and does not infer financial postings from operational receipt/return events.


## Phase 2 progress — 2026-12-09 workspace integration

- Customer 360: linked sales order, challan, invoice and dispatch history combined with posted ledger activity and returns; partial-load retry.
- Supplier workspace: distinct procurement timeline (PO, GRN, supplier returns) and posted financial ledger activity, each gated by the relevant permission.
- MR My Day: source-labelled activity timeline for visits, collection commitments and active sales orders; promises are not represented as posted receipts.
- Inventory reconciliation: recent append-only stock movement feed with batch, warehouse, reference, quantity and running balance.
- Approval Centre: live queue counts for doctor onboarding, organisation-admin/owner MR expense review, purchase requisitions, GRN verification, supplier returns, sales returns and bank verification.
- Customer timeline entries now open the corresponding supported workspace: orders open the selected Sales Workspace order, invoices filter the invoice list, and challans, dispatches, returns and posted ledger entries open their relevant workspaces.
- Supplier GRN and supplier-return events now open the related GRN search with all receipt statuses included; GRN supports validated deep-link search/status parameters.
- Regression coverage now checks supplier timeline source targets and GRN deep-link filters.

Phase 2 engineering is substantially implemented but is not declared complete until MR collection attribution beyond explicitly linked Doctor accounts, focused regression/CI verification, and role-specific responsive/mobile UAT are closed. On `024dcae5b319afa3a5ce3ebab5057101e1cc838b`, backend ESLint/Jest, frontend typecheck/unit tests/web export and CodeQL zero-open-alert enforcement passed. Gitleaks and the frontend npm audit passed; backend npm audit remains blocked by 3 critical and 18 moderate dependency advisories. The audit's proposed Jest 30 and mongodb-memory-server 12 upgrades are breaking-major changes and will not be forced without compatibility validation.


### Phase 2 — exact financial source navigation (2026-12-09)

Customer and supplier posted-ledger entries now preserve the authoritative source type and ID. Payment entries open the exact payment detail through a validated tenant-scoped endpoint that hides cash payments from users without cash access. Credit/debit-note entries open the exact note record; invoice entries open the relevant invoice search. Vendor financial activity is clickable as well as Customer 360 activity. Regression coverage verifies ledger source metadata and cash-entry exclusion. Phase 2 remains in progress pending validation of collection attribution across MR/customer workflows, complete regression/CI verification, and role-specific responsive/mobile UAT. No dependencies were changed.


### Phase 2 — MR posted collection receipts (2026-12-09)

MR My Day now shows actual active customer receipts for currently assigned, approved Doctor records only when the Doctor has an explicit `linkedCustomerId`. The endpoint does not infer attribution from matching names or from a payment promise. Receipts are visible only to users with `payment:view`, bounded to the current day, restricted to assigned accounts, exclude cash transactions without cash access, and link to the exact payment record. Collection promises remain separately labelled commitments, not posted receipts. Directly assigned chemist, stockist, institution and distributor IDs are also resolved against actual Customer records; no arbitrary entity IDs or name-based matching are used. Role-specific mobile/web UAT remains outstanding; use `docs/PHASE_2_ACCEPTANCE_CHECKLIST.md` to record role, firm, device, pass/fail and defect evidence before operational sign-off.

## Phase 3 — batch cockpit commercial-data permission boundary (2026-12-09)

The read-only lifecycle cockpit now checks the active firm's effective role permissions before querying linked challans, physical dispatches or finalized sales invoices. Each source is queried only with its own view permission (`challan:view`, `dispatch:view`, `invoice:view`); manufacturing access by itself does not disclose customer names, dispatch details or invoice amounts. This is a read-only visibility safeguard and does not change source records or release authority. No dependency manifests or lockfiles were changed. Focused regression coverage and required CI checks on the resulting commit remain pending, so this hardening is not yet considered verified.

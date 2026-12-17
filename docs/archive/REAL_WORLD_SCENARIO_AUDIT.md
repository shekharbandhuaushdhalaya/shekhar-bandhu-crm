## 2026-12-09 — Phase 3 manufacturing lifecycle cockpit kickoff

- Added a bounded read-only batch cockpit joining BMR approval, production-stage progress, QC specification and mandatory-test evidence, independent QA disposition, market release, QR state, line clearances, material dispensing, retention samples, open deviations/CAPA, recall records, finished-stock market-release flags and linked challan documents.
- The cockpit validates ObjectId input, uses existing tenant-scoped models, bounds related reads, returns 404 for a batch not visible in the active firm and does not mutate source records. Its release assessment is explicitly an evidence snapshot only; the transactional release route remains the authority.
- Added a manufacturing-workspace entry point, lifecycle evidence modal, route regression tests and a Phase 3 acceptance checklist.
- Remaining Phase 3 audit items include production-like formula/lot genealogy reconciliation, operator training and equipment calibration evidence at execution time, QC invalidation/retest behavior, complete recall recovery reconciliation, physical BMR/QR inspection and quality-owner staging sign-off.

## 2026-12-09 — Phase 2 customer timeline deep-link safety

- Customer timeline sales-order events now link with a dedicated `viewOrderId` parameter. Sales Workspace selects the Orders tab and visually highlights that exact order.
- Challan events now use `viewChallanId`; Sales Workspace loads the tenant-authorised record by ID if it is not on the first list page, then highlights the record. Dispatch events carry the dispatch number into the existing tenant-scoped dispatch search and use `viewDispatchId` to highlight the exact matching record. Sales-return events use a validated `returnId` filter to load and highlight the exact return record without opening posting or QC actions. All four links are read-only.
- The customer-history link no longer uses the existing `orderId` website-order fulfilment deep link, which prepares a draft challan. Viewing historical activity is therefore read-only and does not initiate fulfilment.
- Added a source-level regression test for the distinct read-only route and retained the website fulfilment route separately.
- The Approval Centre's `/workspace/approval-summary` route counts only queues allowed by the caller's role permissions. Authenticated request middleware establishes the active firm AsyncLocalStorage context; the tenant plugin scopes each model count query to that firm. Regression coverage now checks the firm context and permission-based queue inclusion.
- Exact customer/vendor ledger navigation now carries source type and source ID: payments open their exact payment details, credit/debit notes open the exact note record, and invoice entries open the corresponding invoice list search. Cash visibility remains enforced by the server-side exact payment lookup. MR My Day now shows actual posted customer receipts for currently assigned approved doctors with explicit Doctor-to-Customer links; receipts are permission-filtered for cash and open the exact payment record. Collection promises remain a separate commitment state. Remaining work is validating attribution for non-doctor MR account types, focused route/UI regression coverage, and role-based mobile/web acceptance.

## 2026-12-08 — Phase 2 Unified Business Workspaces

- Expanded customer details into a permission-aware 360 view with orders, the existing posted party ledger, customer-filtered sales returns and a recent activity timeline. Ledger access remains read-only and honours server-side cash visibility.
- Added a permission-filtered Approval Centre that routes users to existing doctor, MR, procurement, GRN/QC, manufacturing, sales-return, bank-verification and compliance review modules. Source modules retain all decision authority and audit controls; live aggregate queue counts are not yet implemented.
- Replaced the web-only MR My Day selector with the shared responsive selector so manager users can select representatives on mobile as well as web.
- Kept the existing inventory control workspace and reconciliation view; no duplicate stock-control screen was introduced.
- Phase 2 remains in progress. The Approval Centre summary API is permission-scoped and runs inside the authenticated firm tenant context; Customer 360 has exact read-only order, challan, dispatch and sales-return drilldowns; supplier procurement events link to their source records; MR My Day and inventory movement timelines are implemented. Exact customer/vendor ledger source navigation is now implemented. MR My Day now includes exact posted receipts for assigned doctor-linked customer accounts, separately from promises. Remaining engineering work is validating other assigned-account types and focused regression coverage, followed by role-specific mobile/web acceptance.

## Phase 1 verification update — 2026-12-08

Engineering CI passed on `60710bc328fb4e4c208dc46037d0132ec89654f0`: Project Quality, CodeQL, and Dependency/Secret Security all completed successfully. The bank review queue now independently fetches pending and exception entries so a large exception backlog cannot starve pending reviews; both queues remain bounded and partial results are explicit. Bank verification confirms an existing ledger payment only and never creates a payment. Sealed MR sample re-entry is implemented against the exact source lot with independent QC and a separate witness. These engineering results do not close staging, finance-owner, quality-SOP, legacy-data, field/mobile or settlement acceptance gates.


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
### Bank statement authority verification gate
- Every imported bank statement line is visible in a bounded review queue with pending, verified-posted, or exception status.
- Finance authorities with `payment:create` permission must verify a line against an existing active ledger payment before it is marked posted/reconciled; the reviewer, timestamp, match basis, and notes are retained.
- Lines not found in the ledger can be marked as exceptions with a substantive reason. This does not create a payment or ledger entry; the normal finance posting workflow remains responsible for posting after party/source-document details and approvals exist.
- Previously matched legacy lines remain visible for explicit verification. Suggestions remain non-posting and never satisfy the verification gate by themselves.
## 2026-12-08 — Finance reconciliation scenario update

Bank reconciliation now has a bounded, suggestion-only review path. It analyses up to 2,000 unmatched/flagged bank lines and 2,000 active ledger payments in deterministic order; a response explicitly reports partial coverage when either side exceeds the cap. Candidate matching is indexed by direction and cents, accepts at most one-cent amount variance, prioritises an exact reference, and otherwise requires the configured date window. Ambiguous candidates are not auto-selected.

A finance reviewer can confirm a proposed match only after the server independently revalidates the statement/payment evidence. The confirmation records reviewer identity, timestamp, match basis and review notes, runs in a transaction, and conditionally updates only an unmatched/flagged statement. A payment already reconciled elsewhere or a concurrent update returns a conflict. The endpoint is not a journal-entry or cash-posting operation; it only links bank evidence to an existing payment.

Automated API coverage now includes bounded/partial scans, successful manual confirmation, evidence mismatch, duplicate payment assignment, missing review notes and conditional-update race handling. Production-like MongoDB transaction/unique-index behaviour, statement import quality, bank-feed completeness and finance-owner UAT remain required before operational acceptance.

# Real-World Scenario Audit

**Working branch:** `project/production-readiness`  
**Started:** 2026-12-07  
**Status (2026-12-08):** Phase 1 engineering verification is green on `project/production-readiness` at `60710bc328fb4e4c208dc46037d0132ec89654f0`. Project Quality, CodeQL, and Dependency/Secret Security workflows all completed successfully, including backend lint/Jest, frontend typecheck/unit tests/web export, both npm audits and Gitleaks. The bank-statement verification queue now fairly surfaces pending and exception records independently within bounded scans. Controlled sealed-sample re-entry to the exact source lot is implemented with independent QC and witness approval. Staging, physical quality, finance-owner and field acceptance remain open; CI is not treated as proof of operational acceptance. Physical BMR label inspection, legacy expiry and field-bag lineage reconciliation, staging/field/finance UAT, quality-owner re-entry SOP approval, and external backup/restore/monitoring evidence remain outstanding.  
**Rule:** A feature is not considered production-ready merely because its route or UI exists. Each scenario needs a defined expected outcome, automated regression coverage where practical, and staging evidence for environment-dependent behavior.

## Objective

Review the application as an operating Ayurvedic medicine business, not as a collection of screens. Exercise realistic day-to-day and failure conditions across CRM, sales, procurement, inventory, manufacturing, quality, traceability, finance, users, and operations.

This review does not claim AYUSH/GMP/legal compliance. Product configuration, statutory requirements, validated procedures, authorised signatories, and deployment evidence must be confirmed by the responsible quality and regulatory personnel.

## Scenario catalogue and exit evidence

| Domain | Real-world scenario | Expected system behaviour | Current review status |
|---|---|---|---|
| Identity and tenancy | A user switches firms, is removed from a firm, or submits another firm's record ID | Every read, write, assignment, notification and reference remains scoped to an active firm membership | Quality-audit firm references, MR self-scope and tenant-scoped finance/bank review references hardened; a complete cross-domain tenant/role matrix and negative-test review remains |
| Roles and separation of duties | The same person attempts to create, approve and release a controlled record | Enforce configured permissions and required independent approvals; preserve actor and timestamp evidence | Bank review and sample re-entry enforce independent authority/witness separation; end-to-end manufacturing, finance and cross-domain role matrix validation remains |
| CRM and field operations | Two reps update the same doctor/contact; an offline rep retries a visit | No silent overwrite or duplicate activity; stale requests are ignored; retry is safe and visible | MR self-scope, audit-preserving edits, atomic explicit-quota reservation, invoice-backed reporting, source-lot sample cost/return/re-entry, witnessed destruction and finance-referenced expense claim reversal implemented; offline replay and field UAT remain |
| Procurement and GRN | Partial delivery, excess delivery, damaged goods, supplier return, duplicate invoice/GRN | Accepted, quarantined and rejected quantities reconcile; duplicate posting is prevented; supplier and lot evidence is retained | Accepted-stock supplier returns now revalidate QC/expiry/recall/release evidence and atomically deduct the exact source lot on approved dispatch; supplier-return and GRN partial/excess/damaged/duplicate scenarios still require full staging reconciliation |
| Inventory and warehouses | Two users issue the last available stock; a transfer is interrupted; a lot expires or is recalled | No negative/duplicated stock; ledger and balance update atomically; FEFO and blocked-lot rules are enforced | Source-lot dispatch/supplier-return mutations, bounded database-side reconciliation and explicit truncation indicators are implemented; broader warehouse transfer/issue concurrency, rollback and production-volume query-plan rehearsal remain |
| Manufacturing planning | BOM changes after planning; a raw-material lot is short, rejected or expired; a plan is cancelled | Batch uses an immutable approved BOM snapshot; reservations are released/reallocated correctly; rejected lots cannot be consumed | Raw-material expiry is revalidated at reservation, batch creation, dispensing and independent verification; full BOM/reservation/cancellation adversarial lifecycle rehearsal remains |
| BMR and process execution | Operator skips a stage, records abnormal loss, uses overdue equipment or lacks current training | Required stages, line clearance, equipment status, operator qualification and deviations block inappropriate progression | BMR label QR generation after QC signoff and separate market-release verification are implemented; physical label inspection and full stage/equipment/training/deviation evidence audit remain |
| QC and market release | A test fails, a retest is entered, QC approves but QA/market release is incomplete | Failed/invalid tests cannot be bypassed; retests retain history; QC approval and independent market release remain distinct | QR is generated after QC signoff while public verification remains NOT_RELEASED until separate market release; role-separation, physical label and end-to-end staging rehearsal remain |
| Batch and pack traceability | Customer scans a QR for a valid, expired, recalled, revoked, wrong-firm, unknown batch or batch without expiry evidence | Only the intended consumer allowlist is disclosed; status is accurate and no private supplier/manufacturing data leaks; missing/invalid expiry never verifies | Public QR verification now fails closed as `EXPIRY_UNKNOWN` when expiry is missing/invalid; privacy regression coverage exists; full cross-firm and physical-label UAT pending |
| Sales, dispatch and returns | Order is partially fulfilled, dispatch is retried, goods are returned or a complaint triggers a recall | Reserved, dispatched, returned and saleable quantities reconcile; affected batches can be located and blocked | Invoice-to-dispatch/collection/return reconciliation, exact challan source-lot snapshots, QC-held sales returns and restricted refund/replacement resolution are implemented; partial fulfilment, duplicate dispatch, recall and credit-note/stock reconciliation still require full staging scenario acceptance |
| Finance and GST | Payment webhook is duplicated or delayed; gateway is unavailable; credit note is reversed | Settlement is idempotent; ledger postings balance; provider errors do not leak secrets; reconciliation is auditable | Captured Razorpay payments require provider-side exact INR capture evidence; stale webhook claims recover safely; bank statement lines require authority verification against existing ledger payments; approver identity is retained in payment details; expense reversals require finance references. Refund/chargeback settlement, duplicate/out-of-order settlement UAT, paid reimbursement/GL integration and accounting acceptance remain open |
| Reliability and recovery | Browser loses network during save; API times out after database commit; process restarts mid-request | User sees an actionable state; retries do not duplicate business actions; stale processing locks recover safely | Stale idempotency records move to `needs_review` and can be resolved by firm-scoped admin/owner operators without replay; invoice-to-dispatch/collection exceptions are reportable. Offline mobile replay, crash-window field rehearsal and end-to-end exception closure remain open |
| Operations and security | Database becomes unavailable; backup is corrupt; deployment has bad configuration; credentials are exposed | Readiness fails closed; backups are independently verified and restorable; secrets are not logged; rollback is documented | Repository backup/restore and rollback runbooks plus CI security gates are present; live restore, monitoring/alert routing, deployment and operational drills remain open |

## Confirmed findings from the first code pass

### RWA-001 — Quality audit references were not checked against the active firm

The internal-audit creation route accepted auditor IDs without checking active membership in the authenticated firm. The training-record creation route looked up a global User record by ID without first verifying that the user belonged to the current firm. The audit location reference was also accepted without confirming that the referenced warehouse-backed location belonged to the current tenant.

**Change made:** Added `server/utils/qualityAuditScope.js` and regression tests. Internal audit creation now verifies the location through the tenant-scoped Warehouse model and verifies every auditor against active `UserFirm` membership. Training-record creation resolves the operator only after active membership in the current firm is confirmed. Route responses preserve intentional 403/404 validation statuses.

**Verification:** The earlier implementation passed all three required workflows on `8013164`; the implementation passed all required workflows on `60710bc328fb4e4c208dc46037d0132ec89654f0`; staging validation remains separate. Production-like query-plan measurement remains a staging task.

### RWA-002 — Inventory reconciliation workload was not bounded by the requested result limit

`server/utils/inventoryReconciliation.js` previously loaded all matching inventory/raw-material entries and grouped ledger slots into application memory before applying the response discrepancy limit.

**Change made:** Reworked reconciliation as tenant-scoped MongoDB aggregation pipelines that union stored and ledger-only lots, group and compare them in the database, enable disk use for large grouping workloads, and return bounded discrepancy details with complete counts. Both union branches explicitly filter by the active firm. The response now includes `complete` and `truncated`; if the requested result cap is exceeded, `ok` is forced false so a partial scan cannot be mistaken for a clean reconciliation. Finalized-challan inspection is bounded and its truncation is reported. Internal database errors now return a controlled message.

**Regression coverage added:** Matching and mismatching finished-goods slots, stored-only and ledger-only lots, raw-material-only lots, cross-firm isolation, bounded result behavior, and rejection outside a firm context.

**Verification:** The earlier implementation passed all three required workflows on `8013164`; the implementation passed all required workflows on `60710bc328fb4e4c208dc46037d0132ec89654f0`; staging validation remains separate. The large-tenant query plan and runtime must still be measured against production-like data before go-live.
### RWA-003 — Interrupted idempotent requests and provider webhooks needed explicit recovery states

`server/middleware/idempotency.js` creates a processing record before the business handler runs. The TTL index expires only records with a non-null `completedAt`, which remains null if the process exits before the response is completed.

**Change made:** Added the `needs_review` state. A matching request that finds a processing record older than 15 minutes atomically moves it to `needs_review` and returns `IDEMPOTENCY_OUTCOME_UNKNOWN`. It does not automatically execute the mutation again, because the original process may have committed its stock/finance write before crashing or losing the response. Malformed supplied idempotency keys now return HTTP 400 rather than silently bypassing idempotency.

The Razorpay webhook inbox now records a processing timestamp and unique attempt token. Failed/received events and processing events older than 15 minutes can be claimed atomically. The token prevents an older worker from overwriting the status of a newer attempt. Payment posting is protected by the tenant-scoped unique gateway transaction ID, so a retried captured payment cannot create a second receipt.

**Change made:** Added a firm-scoped administrator/owner-only reconciliation API at `/api/system/idempotency-reconciliation`. Operators can inspect a bounded queue and resolve a `needs_review` record only after recording whether the original mutation committed, a substantive reason and a reconciliation reference. The update is conditional on the record still being `needs_review`, so competing operators cannot resolve it twice. The original key moves to a permanent `resolved_committed` or `resolved_not_committed` state and is never replayed; callers must use the recorded business reference or create a new idempotency key only after confirming no effect. Fingerprints and stored response payloads are not exposed by the queue. A compound firm/status/review-time index supports the queue.

**Verification:** PR #132 passed backend ESLint/Jest, frontend typecheck/unit tests/web export, CodeQL, dependency audits and Gitleaks. Production-like crash-window testing and operator UAT remain required.

### RWA-004 — Gateway verification needed provider-side capture and exact amount evidence

The original checkout verification accepted a valid signature and immediately posted the invoice's full outstanding amount without fetching the payment from Razorpay. This could record an authorised-but-not-captured payment as received, and could misstate partial captures. The server also dynamically required the Razorpay SDK even though it was not declared in the backend package manifest or lockfile.

**Change made:** Replaced the undeclared SDK runtime dependency with a bounded native HTTPS request to Razorpay's fixed API host. Checkout verification now fetches the payment and requires matching payment/order IDs, INR currency, a positive integer paise amount and provider status `captured`. The exact captured amount is posted. Captured amounts above the remaining invoice balance are preserved as unallocated customer credit rather than silently truncated. `order.paid` webhooks without a payment entity are explicitly marked `ignored`; the provider configuration must enable `payment.captured` so the actual transaction can be posted.

**Regression coverage added:** Provider-confirmed captured payment, rejection of authorised-but-uncaptured payment, retryable webhook claim conditions, and incomplete `order.paid` payload handling.

**Verification:** The gateway changes passed the required checks on `8013164`; the implementation passed all required workflows on `60710bc328fb4e4c208dc46037d0132ec89654f0`; staging validation remains separate. Live Razorpay credentials, sandbox webhook delivery, refund/chargeback handling, settlement reconciliation and finance-team UAT remain outstanding.

### RWA-005 — Medical Representative field operations need an end-to-end control review

**Existing capability found:** The branch already contains MR master records, doctor/chemist/stockist assignments, daily attendance and GPS fields, visit records, monthly sample quotas, MR sample bags, tour/PJP planning, expense claims and approvals, sales-performance summaries, and sample acknowledgement flows. This is a substantial starting point, but the presence of screens/routes is not evidence that the complete field-sales process is safe.

**Real-world scenario to validate:** A manager assigns a territory and doctor/chemist/stockist portfolio to an active MR. The MR submits a monthly tour plan, receives approval, checks in for the working day, visits assigned accounts, records product detailing and professional feedback, records a follow-up date, and captures an order enquiry or customer order. If promotional samples are permitted, the MR receives only approved, unexpired, non-recalled batch stock into a field bag; each handover records product, batch, quantity, visit and recipient acknowledgement. At day end the MR checks out and submits travel/field expenses with receipts. A manager reviews coverage, follow-ups, sample reconciliation, expenses and target performance. An offline retry, duplicate submit, reassignment, leave, device loss, stock return or MR exit must not duplicate transactions or erase evidence.

**Expected controls:**
- Firm-scoped MR, user, doctor/account, territory, assignment, visit, sample, expense and order references; an MR account can access only its own records while managers receive only their authorised reporting scope.
- Approved territory and account assignments with effective dates, primary/secondary ownership and auditable handover when an MR joins, leaves or changes territory.
- Tour plan lifecycle (draft → submitted → approved/rejected), immutable approval actor/time and controlled resubmission; visits report planned-vs-actual without silently rewriting approved plans.
- Attendance and visit timestamps are server-recorded; GPS is supporting evidence, not proof by itself. Store coordinate accuracy/source and make location collection transparent and purpose-limited. Permit documented exceptions where connectivity or device permissions fail.
- Visit records retain doctor/account, purpose, products discussed, outcome, professional feedback, next action and due follow-up. Do not collect patient-identifiable clinical information unless a separately approved lawful workflow requires it.
- Product detailing uses current approved product information and approved promotional material only. No unsupported therapeutic claims, inducements or prescription-linked rewards; legal/quality review is required for promotional policies.
- Sample allocation and handover are batch/expiry aware and reconcile warehouse → MR bag → doctor/account → returned/damaged/expired stock. Capture batch number, quantity, issue/consumption/return actor and timestamp; block quarantined, rejected, expired and recalled lots. Acknowledgement must be attributable and replay-resistant.
- Monthly doctor sample limits must remain correct under concurrent visits; quota checks and stock consumption need one transaction or an equivalent atomic reservation.
- Follow-up tasks have owner, due date, outcome and overdue escalation. Order capture creates or links to a real quote/order with pricing/credit/stock checks; a visit's free-text order amount is not treated as booked revenue.
- Expenses retain receipts, policy limits, maker-checker approval and reversal history. MR deactivation preserves attendance, visit, expense, sample and approval evidence; it must revoke access without deleting business history.
- Targets, sales attribution and commissions use approved order/invoice/collection definitions, effective territory ownership and reversals/returns; avoid hard-coded targets or counting cancelled/returned sales as achieved.
- Offline queues use idempotency keys and conflict handling; stale edits cannot overwrite later manager decisions or sample balances.

**Findings from code inspection:**
1. The original verifyMrAccess helper failed open for users without an MR mapping. This has been corrected: unmapped users are denied, privileged roles are explicitly allowlisted, and conflicting MR/email identity signals are rejected. A shared middleware now applies this check after authentication to all 24 routes carrying an :mrId parameter. Routes addressed by visit/expense/assignment IDs or query-based MR selectors still need a complete scope matrix and regression coverage.
2. The MR master delete route permanently deleted the MR and cascaded deletion of attendance, visits, expenses, tour plans and sample-bag rows. This destroyed operational and audit evidence. **Corrected:** the delete action now deactivates the MR, records deactivation time/actor, disables the linked user and clears active sessions, ends active assignments, and retains all operational/sample/financial history. The UI now describes deactivation accurately. Corrections must use reversal/adjustment records.
3. **Corrected:** Doctor monthly sample quota is now reserved with one conditional atomic increment on the tenant-scoped Doctor record inside the same MongoDB transaction as MR field-bag consumption and visit creation. Concurrent requests contend on the same doctor/month usage field; a request that no longer fits the remaining allowance is rejected and the transaction does not consume sample stock or create a visit. A single request larger than the full monthly allowance is rejected before the update. On first use of a month, the counter is conditionally seeded from legacy visit sample details for that doctor/date range, preventing pre-deployment handovers from being ignored. Category-derived defaults (A=10, B=5, C=2, other=5) have been removed. An explicit whole-unit monthly quota set by an authorised administrator/owner is required; missing policy blocks handover.
4. **Corrected in RWA-007:** visit sample handovers are immutable through ordinary edits; visits with sample handovers cannot be cancelled before reconciliation; visits without samples use reasoned soft cancellation and reverse PJP adherence transactionally. Pending expenses use reasoned cancellation; approved expenses cannot be deleted, and new claims enforce maker-checker approval. Approved-expense claim reversal is implemented in RWA-013; it requires an external finance adjustment reference and does not itself move funds. Legacy claims without maker-checker identity remain blocked pending migration policy.
5. The current geofence trusts client-provided coordinates and treats them as a verification signal. It needs accuracy/source metadata and anti-spoofing/exception policy; distance alone is not proof of a physical visit.
6. Sample issue/consumption needs full lifecycle coverage for returns, damaged stock, expiry, recalls and batch traceability, not only positive allocation and visit consumption.
7. **Corrected in RWA-008:** MR DCR, dashboard, leaderboard, scorecard, sales-performance and incentive reports now use finalized invoice sales less finalized customer credit notes; visit-entered amounts remain order enquiries, not sales. Dispatch, collections, chargebacks and full return reconciliation remain open.
8. `server/services/medicalRepService.js` previously derived daily order value, leaderboard target achievement and MR profitability from visit-level `orderAmount`/`orderTaken` fields, fallback targets/commission rates and a fallback sample unit cost. **Corrected in RWA-008/RWA-014:** sales reports use posted invoices and customer credit notes, targets require explicit configuration, and commission/ROI remain unavailable rather than using invented rates or costs. Verified per-box/per-piece source costs now flow through field-bag allocations and visit/direct handover issuance records; legacy unknown-cost inventory remains uncosted pending reconciliation.

**Code fixes made in this pass:** Corrected tour-plan approval status persistence and GPS coordinate edge cases. Closed fail-open MR self-scope and applied authenticated self-scope middleware to all 24 :mrId routes, plus visit/expense/assignment record IDs and MR body/query selectors including doctor matrix and event views. Added regression coverage for identity scope. Replaced destructive MR deletion with auditable deactivation. Doctor monthly sample quota is now an atomic transaction reservation, with first-use seeding from legacy visit handovers and concurrent quota tests. Visit sample handovers are immutable; no-sample visits can be cancelled with reason and retained history, with transactional PJP adherence reversal. Pending expenses can be cancelled with reason, approved expenses cannot be deleted, and new expense claims enforce maker-checker approval. MR financial metrics now use net invoiced sales, configured targets and no invented commission/ROI values. Frontend labels now distinguish order enquiries from invoiced sales and describe MR deactivation accurately. Focused middleware, quota, audit-history, invoice-attribution and UI regression tests have been added. CI verification for RWA-012/013 passed: 217 backend Jest suites, 1,144 tests, backend ESLint, frontend TypeScript/unit tests/web export, CodeQL, dependency audits and Gitleaks.

**Still open:** Complete the cross-domain tenant/role review; reconcile damaged/expired/recalled and legacy-untraceable sample returns; migrate legacy inventory entries without explicit purchase-rate basis; integrate paid reimbursements with the ledger; obtain owner-approved effective-dated sample quota and commission policies and connect commission payout to reconciled source ledgers; harden attendance/visit evidence privacy and anti-spoofing; complete refund/chargeback settlement; finish production-like reconciliation query measurement, mobile/offline UAT, Razorpay sandbox/settlement UAT and staging restore/operational drills. These items are not safe to infer or waive. Do not describe Phase 1 as production-ready until the applicable code, CI and staging/owner evidence is complete.

### RWA-006 — MR record-ID and selector routes needed consistent self-scope enforcement

**Risk:** Direct MR-scoped routes already used the shared `verifyMrAccess` guard, but several routes selected records by visit, expense, assignment, tour-plan or leave IDs, or accepted an MR identifier through query/body fields without applying the same identity check. A caller with a broad `mr:view`/edit permission could potentially access another representative's record by supplying its identifier. Unfiltered aggregate reports also needed an explicit organisation-role boundary.

**Change made:** Added `server/middleware/requireMrScope.js` with reusable guards for record references, body selectors, query selectors and organisation-wide reports. Applied record ownership checks to assignment edits, visit edits/deletes/check-out and visit notification/acknowledgement actions, expense deletion, and MR sample-ROI lookup. Applied MR body/query checks to leave applications, bulk doctor assignment, check-in, sample issuance, tour-plan compliance/suggestions, dashboard summaries, visit lists, leave lists, ROI reports, doctor classification matrix and doctor-event views. Organisation-wide assignment lookups, approval queues/actions, leaderboards, commission reports, sample distributions and heatmaps now require an explicitly privileged organisation role. The leave approval update was also corrected to persist the selected status value rather than a MongoDB query expression. The MR directory confirmation text now accurately describes the backend's history-preserving deactivation rather than claiming that records are permanently deleted; a frontend regression assertion covers this contract.

**Regression coverage added:** New middleware tests cover own-record access, cross-MR denial, missing and malformed records, body/query selector validation, manager-only unfiltered reporting and organisation-wide report restrictions.

**Verification:** MR selector and record-scope work is covered by focused regression tests. A later green baseline exists on `8013164`; the implementation passed all required workflows on `60710bc328fb4e4c208dc46037d0132ec89654f0`; staging validation remains separate.

**Remaining:** Review ID-based mutations for immutable history/reversal semantics, verify all query/body selector routes in the full route matrix, and run mobile/offline field UAT. The new middleware enforces MR ownership; it does not replace tenant-plugin firm isolation or route-specific permission checks.

### RWA-007 — MR visit and expense history must be corrected, not deleted

**Risk:** Visit deletion physically removed records even when sample handovers and quota reservations were attached. Visit edits could replace sample quantities without a matching field-bag/quota ledger adjustment. Expense deletion physically removed claims, and approval did not enforce maker-checker separation or a pending-only state transition.

**Change made:** Visit edits now reject changed sample details with `SAMPLE_LEDGER_ADJUSTMENT_REQUIRED`. A visit with positive sample handovers cannot be cancelled until a sample return/reconciliation workflow exists. A visit without sample handovers can be cancelled only with a substantive reason; actor, time and reason are retained on the visit record. Pending expenses can be cancelled with a reason while preserving the record; approved/rejected expenses cannot be deleted, and approved expense correction requires a controlled financial reversal. New expense claims record their submitter. Review actions require a pending claim, prevent the submitter from reviewing their own claim, use an optimistic concurrency check, and require a substantive rejection reason. Cancelled visits are excluded from the MR dashboard, doctor visit-frequency matrix, DCR, leaderboard, scorecard, footprint and visit-based commission aggregation; dashboard expense totals include approved claims only. Visit cancellation and the matching PJP target/adherence reversal now occur in one transaction, and a PJP target remains checked off if another non-cancelled same-doctor visit still satisfies it.

**Regression coverage added:** Integration tests verify visit cancellation history, sample-handover cancellation/edit blocks, pending-expense cancellation, approved-expense reversal protection and expense maker-checker enforcement.

**Remaining:** RWA-012 implements witnessed destruction and controlled sealed-sample re-entry to the exact source lot after independent QC and witness approval; RWA-013 implements finance-referenced expense claim reversal. Damaged/expired/recalled and legacy-untraceable sample reconciliation, legacy unknown-cost migration, approved quota/commission policy and payout, mobile/offline UAT, and the controlled transition policy for legacy expenses without submitter metadata remain open.

### RWA-009 — Direct MR-to-doctor sample issuance bypassed the monthly quota and used unverified cost

**Risk:** The compatibility endpoint for direct doctor sample issuance consumed MR bag stock and created issuance/conversion records without reserving the doctor's monthly quota. It also accepted a caller-supplied unit cost and otherwise substituted product selling price/MRP, which could make sample-cost and ROI reporting look complete without source-cost evidence.

**Change made:** Direct issuance now loads the doctor in the same tenant-scoped transaction, reserves the monthly quota through the same atomic quota helper used by visit handovers, then consumes MR bag stock and writes issuance/conversion records in that transaction. Quantity must be a positive whole number and the supplied date must be valid. Caller-supplied unit cost and selling-price fallback are no longer trusted; until source-batch cost is carried through the field bag, the issuance records zero/unknown cost and ROI remains incomplete. The visit-based quota path now also respects an explicitly configured zero quota rather than replacing it with a category default.

**Regression coverage added:** Direct issuance must reserve quota before consumption, zero/fractional quantities are rejected without quota or stock mutation, and unknown sample cost is persisted rather than fabricated.

**Verification:** MR self-scope and sample-hand-over implementation passed all required workflows on `60710bc328fb4e4c208dc46037d0132ec89654f0`; the later consolidated documentation state also passed all required workflows on `566a67423837c158246a3e542eaf722d42d3b88b`.

### RWA-010 — MR master detail and mutation routes did not apply self-scope

**Risk:** The MR directory detail route and ID-addressed update/deactivation routes relied on the permission check and tenant filter but did not call the shared MR identity guard. A non-manager account with the relevant permission could attempt another MR's master record by ID.

**Change made:** MR detail, update and deactivation now call `verifyMrAccess` before loading or mutating the target record. Privileged organisation roles retain their explicitly allowlisted access; other users must resolve to the same MR identity. History-preserving deactivation remains unchanged.

**Regression coverage added:** An MR identity attempting another representative's detail, update and deactivation endpoints receives 403, and no target record lookup is performed.

**Verification:** All required CI workflows passed on `566a67423837c158246a3e542eaf722d42d3b88b`.

### RWA-008 — MR sales, target, commission and ROI metrics were not grounded in the commercial ledger

**Risk:** DCRs, leaderboards and profitability reports treated visit-entered `orderAmount` as realised sales, used a default monthly target of ₹100,000, and calculated commission using hard-coded rates. Profitability also used product selling price or a fallback ₹50 as sample cost and presented an ROI despite missing commission and sample-cost policy evidence. These figures could materially misstate actual performance and payable incentives.

**Change made:** MR invoiced-sales attribution now uses finalized sale invoices linked by source MR or assigned MR and subtracts finalized customer credit notes in the reporting period. Visit-entered values remain separately exposed as order-enquiry values. DCR, monthly leaderboard, dashboard summary, sales-performance, scorecard, legacy analytics leaderboard and incentive reports use net invoiced sales; cancelled visits are excluded from the updated operational metrics. Targets are used only when explicitly configured on the MR record. The legacy commission calculation, sales-performance and incentive routes no longer invent target defaults or commission slabs; commission fields are null with `policy_not_configured` until an approved policy exists. Profitability no longer substitutes selling price or a ₹50 sample-cost default: recorded MR sample-issuance unit costs are used only when present and positive; visit handovers or zero/missing issuance costs make sample cost unavailable. ROI, net profit and total investment remain explicitly unavailable while sample cost and commission policy are incomplete. Dashboard expense totals use approved claims only.

**Regression coverage added:** Invoice attribution tests cover source-MR precedence, assigned-MR attribution, customer credit-note subtraction and empty scopes. Incentive route tests cover missing target configuration, null commission payout, invoice-backed sales and manager-only leaderboard access. Frontend assertions protect the distinction between order enquiries and invoiced sales and prevent the old arithmetic ROI label from returning.

**Remaining:** Finance must approve and activate the effective-dated commission policy and its payout semantics; commission remains unavailable until the payout workflow reconciles to source ledgers. Reconcile legacy inventory entries with unknown purchase-rate basis and product COGS against source invoices; complete business-owner approval and field UAT. Invoice sales are not the same as cash collected; dispatch/collection/refund/chargeback acceptance remains separate.


### RWA-011 — MR sample handovers needed strict batch and recall controls

**Risk:** Field-bag allocation accepted malformed lines by silently skipping them, and did not require an explicitly released, batch-identified finished-goods lot. Doctor handover consumption could silently skip malformed sample details, did not screen already allocated field-bag lots against later recalls, and did not preserve the actual FEFO batch split on the handover record. This could leave physical stock movement and visit/issuance history inconsistent or allow recalled samples to be handed out.

**Change made:** Field-bag allocation now validates every line before opening a transaction, requires a valid product and positive whole-unit quantity, and draws only from QC-approved, market-released, non-expired inventory entries with a non-empty batch number. Doctor/visit consumption now rejects malformed or fractional lines rather than skipping them, screens all candidate field-bag batches against tenant-scoped recall records before decrementing stock, and returns the exact batch/quantity allocation. A new batch-specific MR return endpoint atomically decrements the field bag and creates an immutable return record held in quarantine; the recorded expiry is taken from the field-bag lot, not caller input. Returned units do not silently re-enter saleable inventory. Fractional legacy warehouse or field-bag balances fail closed and require reconciliation rather than being split into fractional medicine samples. Visit sample details persist the actual batch split; direct doctor issuance stores the split in `MrSampleIssuance.batchAllocations`.

**Regression coverage added:** Invalid allocation and consumption lines, empty allocations, fractional legacy balances, exact batch-split handover, recalled-batch rejection before stock mutation, batch-specific quarantined returns and server-derived expiry, QR issuance after QC signoff, and public `NOT_RELEASED` status before independent market release.

**Remaining:** Damaged/expired/recalled returns require their approved disposition and reconciliation; legacy MR bag rows with missing batch identifiers/lineage remain excluded from doctor handover until reconciled. Source-batch cost is carried through verified allocations; legacy unknown-cost records remain uncosted. Staging field-operations UAT remains separate.

**Verification:** All required CI workflows passed on `60710bc328fb4e4c208dc46037d0132ec89654f0`; the implementation passed all required workflows on `60710bc328fb4e4c208dc46037d0132ec89654f0`; staging validation remains separate.

### RWA-012 — Quarantined MR sample returns needed an independent, witnessed final disposition

**Risk:** MR sample returns were correctly removed from the field bag and held in quarantine, but the lifecycle had no controlled final disposition. A quarantined return could remain indefinitely without an auditable quality decision, while allowing an ordinary operator to close it would create a risk of unverified stock re-entry.

**Change made:** Added a firm-scoped, paginated quality queue and a quality-authorised disposition endpoint under the manufacturing quarantine API. `GET /api/manufacturing/quarantine/mr-sample-returns` returns a bounded firm-scoped queue (quarantined by default); `PATCH /api/manufacturing/quarantine/mr-sample-returns/:id/disposition` records witnessed destruction. The only implemented terminal outcome is witnessed destruction; the route requires a substantive reason, a bounded evidence reference and an approved destruction method. The approver must differ from the original return recorder, the witness must be a third person, and the witness must be an active member of the same firm. The transition is transaction-backed, conditionally updates only a still-quarantined record using its observed timestamp, stores approver/witness identity and time, and writes an audit event. Returned stock is never added back to saleable inventory by this endpoint.

**Regression coverage added:** Invalid evidence/transaction rejection, approver/witness separation, return-recorder maker-checker rejection, same-firm active witness membership, immutable terminal state and optimistic-concurrency update contract.

**Remaining:** Physical destruction evidence must be checked in staging against the organisation's approved waste-disposal SOP and retained evidence repository. Controlled return-to-warehouse/re-entry is now implemented only for sealed, unexpired, non-recalled samples with exact source inventory-entry lineage, matching batch/packing/expiry and market-release evidence, independent QC approval and a separate same-firm witness. Damaged, expired, recalled or legacy-untraceable items remain blocked from re-entry and require their corresponding approved disposition and reconciliation.

### RWA-013 — Approved MR expense claims lacked a controlled correction path

**Risk:** Pending claims could be cancelled with a reason, while approved claims were correctly protected from deletion. There was no controlled way to correct an approved claim after a duplicate, policy exception or reconciliation error was identified.

**Change made:** Added a terminal `reversed` state and an organisation-scoped reversal endpoint for approved claims. Reversal requires a substantive reason and a finance journal/settlement reference. The original submitter and original approver cannot reverse the same claim. Legacy approved claims without both identities are blocked until a controlled finance migration policy is approved. The transition uses a conditional update against the still-approved record and its observed `updatedAt`, records the reversing actor/time/reason/reference, and emits an audit event. The MR expense UI now exposes the reversal action only for approved claims and requires the reference and reason; reversed claims have a dedicated status filter.

**Financial boundary:** This is a controlled claim-status reversal, not an automatic cash refund or accounting journal posting. Finance must post and reconcile the matching external adjustment first; the required reference is retained for traceability. Paid reimbursements, bank settlement and general-ledger balances still require integration/UAT before claiming end-to-end financial reversal. Legacy approved claims without submitter/approver metadata remain blocked pending a controlled migration policy.

**Regression coverage added:** Invalid identifier/reason/reference, missing claim, non-approved state, original submitter/approver separation, optimistic concurrency and duplicate reversal conflict.

### RWA-014 — MR promotional sample COGS was not traceable to source inventory cost

**Risk:** Sample handovers were traceable by batch, but sample issuance cost remained zero/unavailable. Guessing whether a stored purchase rate was per box or per piece would misstate promotional COGS and MR ROI.

**Change made:** Added an explicit inventory purchase-rate basis (`per_box`, `per_piece`, or `unknown`) and an inventory UI editor. Per-piece rates are multiplied by the entry's packing to derive cost per box; per-box rates are used directly. Unknown or zero rates remain uncosted. The MR field bag carries a quantity-weighted per-box cost only while every source contribution is verified. Doctor handovers now create visit-linked issuance records with exact batch splits, weighted unit cost and cost status in the same transaction as the visit. Direct sample handovers use the same issuance recorder. MR returns preserve cost evidence in quarantine records. Profitability reports return an unavailable sample-cost result when any visit handover is not recorded or any source allocation has unknown cost.

**Regression coverage added:** Per-box/per-piece conversion, unknown-basis refusal, weighted source-batch average, unknown-cost propagation, grouped visit-linked issuance records, malformed issuance rejection and preservation of verified cost when a full field-bag return empties the bag.

**Remaining:** Existing inventory entries default to `unknown` and must be reviewed by finance/procurement before sample COGS becomes complete. Reconcile purchase-rate basis and packing against source invoices in staging. This does not automatically post general-ledger entries or establish commission policy.

## Review rules

1. Preserve tenant isolation at both the parent record and every referenced record boundary.
2. Treat stock, payment, manufacturing and approval actions as state transitions, not generic CRUD.
3. Prefer atomic database operations or transactions for multi-record business invariants; document any deployment requirement such as MongoDB replica-set transactions.
4. Every retryable mutation must have a defined idempotency contract and a tested crash window.
5. Do not silently repair financial, inventory, batch, QC or audit history. Use explicit adjustment/reversal records with actor, reason and timestamp.
6. Use server-side pagination or bounded aggregation for operational lists and reports. A truncated report must say it is incomplete.
7. Never weaken a test baseline to make CI green. Update baselines only after reviewing the actual behavior and documenting intentional exceptions.
8. Separate repository verification from staging UAT, regulatory review and live operational evidence.

## Definition of done

A scenario is complete only when:
- the expected business rule is explicit;
- the API and UI enforce the rule;
- tenant and permission boundaries are covered;
- duplicate, concurrent, invalid-input and failure/retry paths are tested;
- audit evidence is retained where the workflow is controlled;
- CI passes on the exact branch head; and
- any required staging or live evidence is clearly recorded as pending until performed.



### RWA-016 — Multi-level MR doctor onboarding, field-book control and customer segmentation

**Risk:** A field representative could create a doctor directly, with no superior approval chain. Reporting lines were not sufficient to express configurable zonal/regional/national levels, and territory or doctor-book changes needed attributable transfer history. The customer directory also lacked an explicit B2C/B2B/HCP distinction.

**Change made:** Added tenant-scoped hierarchy seats with configurable title, level key/order, parent manager, region, zone and managed territories. Doctor nominations created by an MR remain inactive and pending until the assigned superior chain approves them in order. The approval record stores a doctor snapshot, each approver, decision, comments, timestamps, 48-hour step SLA, peer delegation, duplicate candidates/review, rejection and return-for-correction/resubmission events. Administrators can override the chain with an auditable final decision. Self-approval is blocked for non-admin requesters; possible duplicates cannot be approved until reviewed.

**Territory and doctor-book control:** An assigned superior or administrator can transfer an MR's territory, reporting line and selected doctor assignments. Territory changes update the MR's assigned doctors' area and append assignment history in the same MongoDB transaction. Explicit doctor reassignment or unassignment records previous/new MR, territory, actor, reason and effective time. The transfer itself is captured in an immutable audit record. Managers are limited to their reporting tree and configured territory scope; hierarchy-directory reads are likewise restricted to the caller's subtree, and only firm admins/owners retain organisation-wide control. The legacy bulk assignment endpoint now requires superior scope, an explicit reason and active approved Doctor records; it refuses cross-MR reassignment so that ownership moves must use the audited transfer workflow. Field users' doctor-list, detail, matrix and event queries are restricted to their own assigned doctors, while configured managers can access their reporting descendants.

**Customer directory design:** A single directory now classifies accounts as **B2C**, **B2B**, or **Doctor / HCP**. B2C represents an individual consumer/patient purchase relationship and uses consumer billing, retail pricing, delivery/consent and loyalty workflows. B2B represents a legal/commercial account (distributor, super stockist, wholesaler, retailer, pharmacy, hospital, clinic or institution) with GSTIN where applicable, drug licence where applicable, credit limit, payment terms, trade pricing, territory ownership, outstanding/ageing and account lifecycle. Doctors/HCPs are professional engagement records—not automatically debtors or retail buyers—and are linked to the approved Doctor record, specialty, clinic, MR assignment, visit cadence, sample history and approval trail. If a doctor or clinic also purchases stock, create a separate B2B billing account and link it to the HCP rather than mixing prescriptions/engagement with the financial ledger.

**Regression coverage added:** Doctor approval, hierarchy, SLA/delegation, duplicate review and assignment-audit model contracts; multi-level superior access tests; legacy assignment rejection for pending doctors, cross-MR moves and missing reasons; firm-role administrator scope. Existing MR self-scope tests remain in place.

**Remaining / release gate:** Configure real organisation users and reporting seats; validate manager territory scopes and approval policy with the business; test transaction behavior on the production MongoDB replica-set topology; add staging UAT for MR nomination, rejection/return, duplicate resolution, manager transfer and doctor-book handover. CI passed on `566a67423837c158246a3e542eaf722d42d3b88b`; production deployment and manager/field staging UAT remain pending. Historical doctor records default to approved for compatibility and require an administrator-reviewed data migration if the organisation wants to reclassify legacy ownership.


### RWA-015 — Sales invoices, dispatches, returns and collections needed one reconciliation view

**Risk:** Invoice finalisation, dispatch progression, customer returns/quality disposition, credit notes and payment allocations are recorded in separate workflows. Without a bounded cross-document view, operators can miss undelivered quantities, dispatch lines without batch references, returns awaiting QC, credit-note overages or differences between invoice payment totals and active payment allocations.

**Change made:** Added the read-only endpoint `GET /api/finance/reports/sales-fulfillment-reconciliation`. It pages through finalized sale invoices and correlates dispatch quantities/status, posted sales-return quantities and QC disposition, finalized customer credit notes, invoice-recorded payments and active payment allocations. It reports explicit discrepancy flags and keeps foreign-currency payment comparisons unavailable where the payment record does not establish a comparable currency. Date filters and pagination are strictly validated and bounded. The report never posts stock, payment, refund, credit-note or ledger adjustments.

**Regression coverage added:** Tests cover partial dispatch, partial delivery, approved versus pending/damaged returns, credit notes, payment-allocation variance, missing dispatch batch references, invalid date/pagination, empty results and unconfirmed foreign-currency comparison.

**Limitations:** The report is an exception-finding aid, not an accounting subledger or an automatic reconciliation engine. Unit/box conversions must be confirmed where source documents differ, and finance/warehouse operators must investigate and post any correction through the existing controlled workflows. Staging data reconciliation and owner UAT remain required.


### RWA-017 — MR invoiced sales could mix currencies in one KPI

**Risk:** MR performance summaries aggregated invoice and credit-note numeric amounts without considering invoice currency. A foreign-currency sale could therefore be added to INR totals, overstating or understating sales and incentive metrics.

**Change made:** MR sales attribution now selects invoice currency, keeps the existing numeric KPI fields explicitly INR-only, and provides a separate currency breakdown for each attributed MR. Finalized customer credit notes inherit the currency of their linked sale invoice; foreign-currency amounts are never converted using an assumed rate or mixed into INR totals.

**Regression coverage added:** Mixed INR/USD invoices and linked credit notes remain in separate currency buckets while the INR KPI includes only INR invoice and credit-note amounts.

**Limitations:** This is a currency-separation safeguard, not an FX accounting feature. Any converted reporting must use an approved rate source, rate date, rounding policy and audit trail.


### RWA-018 — MR field-stock expiry and recall screeningRWA-018 — MR field-stock expiry and recall screening

### RWA-019 — MR sample custody exception queue
- Organization admins/owners can review a bounded, firm-scoped exception queue for active recalled product+batch pairs, expired/near-expiry stock, missing expiry, missing batch lineage and quarantined sample returns.
- Cross-MR visibility is protected by the organization-scope guard; ordinary MR/superior access remains limited to the existing MR-specific endpoints.
- Quarantined returns are reported separately and are never presented as usable stock. Each source is capped and the response marks truncation rather than implying completeness.

**Risk:** MR field bags previously treated missing expiry dates as eligible for doctor handover, and recall screening matched only batch number. Unknown-expiry stock could therefore be distributed without verified shelf-life evidence, while a batch label reused by another product could cause an unrelated recall match.

**Change made:** Both warehouse-to-MR sample allocation and MR-to-doctor consumption now require an explicit expiry date on or after the current date. Missing-expiry warehouse lots cannot be transferred into field bags, and missing-expiry legacy field-bag quantities cannot be handed to doctors; both require reconciliation to source-lot evidence. Recall screening now matches both product ID and batch number, within the tenant-scoped recall model, before any bag quantity is decremented.

**Regression coverage added:** Tests assert that unknown-expiry stock is excluded from eligible field-bag queries and that recall lookup uses the exact product plus batch pair before stock mutation.

**Limitations:** The bounded firm-scoped exception queue surfaces the implemented MR custody and batch/expiry/recall exceptions, but its completeness and usability must be validated against production-like stock volumes and source-data quality. Damaged, expired, recalled and missing-lineage returns remain blocked from re-entry and require the applicable approved disposition. Sealed, traceable, unexpired and non-recalled samples may re-enter only the exact source lot after independent QC and witness approval.


### RWA-020 — Raw-material expiry eligibility at production reservation
- Production planning availability and batch reservation exclude raw-material lots with missing or expired expiry dates.
- Existing plan reservations are revalidated at batch creation; a reservation whose source lot has unknown expiry is rejected before the batch is created.
- Dispensing submission and independent verification both re-check the source lot expiry, so a lot that expires or loses its expiry evidence after reservation cannot be consumed.
- Missing-expiry legacy lots require source documentation and controlled master-data correction; they are not silently treated as shelf-stable.


### RWA-021 — Public batch verification must fail closed without expiry evidence

**Risk:** A QR scan could otherwise present a released batch as verified even when its expiry date was missing or invalid. Consumers must not be asked to infer shelf-life status from an incomplete batch record.

**Change made:** Public batch verification now returns `EXPIRY_UNKNOWN` and `verified: false` when the batch has no valid expiry date, even if QC approval and market release are recorded. The consumer-facing message directs the user not to use the product until the manufacturer confirms its status. Existing expired, recalled, revoked and not-released states remain distinct, and the consumer-field allowlist is preserved.

**Regression coverage added:** A released batch with a missing/invalid expiry date returns HTTP 200 with `EXPIRY_UNKNOWN`, `verified: false` and no fabricated expiry value.

**Verification:** PR #143 merged to `audit/production-readiness` as `af43892dfe744ab372077c01f2c4ba5e840e824f`. Its exact head passed backend ESLint/Jest, frontend TypeScript/unit tests/web export, CodeQL zero-open-alert enforcement, backend/frontend dependency audits and Gitleaks.

**Remaining:** Reconcile legacy batch expiry against approved source records; inspect physical BMR QR labels and scan behavior in staging; verify manufacturer data and public consumer disclosure with QA/regulatory owners. No production or regulatory acceptance is claimed.


### RWA-022 — MR location evidence needed bounded retention and server-owned timestamps

**Risk:** Background location pings accepted zero coordinates as missing, did not validate coordinate/speed/accuracy ranges, and appended breadcrumbs without a retention bound. Check-in/check-out timestamps were assigned before spreading request data, allowing a caller-supplied timestamp to override the server clock. Unbounded location history could grow indefinitely.

**Change made:** Location pings now require finite numeric latitude/longitude within geographic bounds (including valid zero coordinates), constrain speed and reported accuracy, accept pings only during an active check-in, and retain at most the latest 500 points while explicitly marking truncated history. Missing accuracy remains unknown rather than being represented as zero. Check-in timestamps are assigned after validated request fields; check-out persists only an allowlist of evidence fields and always uses server time. Client-reported GPS remains supporting evidence, not proof of physical presence; no anti-spoofing guarantee is claimed.

**Regression coverage added:** Zero-coordinate acceptance, out-of-range rejection without mutation, bounded history/truncation metadata, and server-owned check-out timestamps.

**Remaining:** Add privacy notice/retention policy approval, device-source/accuracy review, tamper-resistance or independent corroboration where operationally justified, exception approval for denied/offline GPS, and mobile field UAT. Geofence distance alone is not proof of a visit.

### Repository consolidation and branch governance — 2026-12-08

**Historical canonical branch note:** `project/production-readiness` was originally created from `audit/production-readiness`; PR #145 later promoted the consolidated state to `main`. The current working branch is recreated from that merged `main` baseline.

**Consolidation review:** The canonical branch contains the current implementations for MR hierarchy/doctor governance, sample COGS/expiry/recall controls, sample stock exception reporting, expense claim reversal, currency-safe MR sales, CodeQL quarantine hardening, interrupted idempotency reconciliation, invoice-to-dispatch/collection reconciliation, raw-material expiry reservations, public QR expiry verification and MR location evidence safeguards. Stale duplicate PRs #131–#135 were closed; their old branch snapshots were not merged over newer code.

**Outstanding branch review:** `feat/ui-gaps-qa-colours` is divergent and contains older snapshots of screens and UI-conformance files. It is not considered merged as a whole. Its remaining candidate changes must be reviewed and selectively ported against current UI implementations and standards.

**Future workflow:** All remaining Phase 1/2/3 implementation, tests and documentation must be committed directly to `project/production-readiness`. Do not create more feature branches or target `main` until the full release and operational acceptance gates are complete.


## Phase 1 — new finding RWA-014: sales-return source-lot lineage and release eligibility

**Severity:** High — stock integrity and batch traceability.

**Observed discrepancy:** The sales-return workflow correctly places returned goods into the `under_test` inventory bucket. However, posted sale Challans did not consistently snapshot the exact InventoryEntry actually deducted, and the SalesReturn line schema did not retain source lot, production batch, manufacture/expiry dates, market-release evidence or explicit purchase-rate basis. Posting the return therefore created a new QC-hold entry without enough source metadata to prove that it represented the original lot. The independent QC disposition path also set `marketReleased=true` whenever a reviewer selected `approved`, without rechecking source expiry and original market-release evidence.

**Change in progress on `project/production-readiness`:**
- Persist the exact InventoryEntry selected by the stock deduction on each posted Challan line, with production batch, manufacturing unit, manufacture/expiry dates, market-release state and purchase-rate basis.
- Snapshot the exact source InventoryEntry reference and lot metadata onto each return line when the source Challan identifies that entry.
- Preserve production-batch/manufacturing-unit references, manufacture/expiry dates, source market-release state and purchase-rate basis when creating the QC-hold stock entry.
- Fail closed on saleable QC approval when source lineage is missing, expiry is missing/invalid/expired, or the original lot was not market-released.
- For manufactured lots, recheck the current BatchProduction completion, QC approval and independent release evidence before moving returned stock to approved inventory.
- Preserve rejection/destruction pathways; do not make unknown-lineage stock saleable.

**Migration/legacy handling:** Existing return records without source-lot evidence remain non-releasable through this path. They require a controlled physical/source-document reconciliation; no batch or expiry data may be inferred from a text label.

**Verification required:** Add regression tests for missing lineage, missing/expired expiry, unreleased source, incomplete production release and valid lineage preservation. Run backend lint/Jest, frontend checks, CodeQL and dependency/secret scans on the exact phase commit. Staging UAT must verify original lot and expiry remain visible after return, quarantine, QC disposition and subsequent stock selection.


## Phase 1 — new finding RWA-015: unsupported sales-return resolutions

**Severity:** High — customer credit and fulfilment correctness.

**Observed discrepancy:** The SalesReturn model allowed `replacement` and `refund` resolutions, but the posting service only created a credit note for `credit_note`. A `replacement` return could therefore be posted without generating or linking a replacement Sales Order. A cash/bank refund was also intentionally unsupported and must not be confused with reversing an erroneous receipt.

**Change made on `project/production-readiness`:**
- Reject replacement resolution at draft creation and again at posting, until a separately approved replacement Sales Order and its fulfilment linkage are implemented.
- Keep refund resolution blocked and explicitly direct it to a dedicated authorised refund-payment workflow.
- Add regression tests to prevent either unsupported path from being silently recorded as completed.

**Remaining:** Implement replacement-order linkage and authorised refund execution/reconciliation as separate controlled workflows; do not treat this guard as completion of those workflows.


## Phase 1 — RWA-016: preserve source-lot allocations through MR field-bag movements

**Severity:** High — field sample genealogy and stock valuation.

**Observed discrepancy:** MR field bags were aggregated by product and batch label. When the same batch label had stock from multiple warehouse entries, the bag did not retain which source inventory entry contributed each unit. Doctor handovers and returns therefore preserved batch text but not a provable source-lot split.

**Change made on `project/production-readiness`:**
- Field-bag records now store source inventory entry, warehouse, batch, packing, expiry, manufacturing batch/unit, release and purchase-rate-basis allocations, together with source-specific unit cost and cost status.
- Weighted field-bag cost is recomputed from the remaining source allocations after issue/return so a partial movement does not leave a stale weighted average.
- New warehouse allocations append quantities to the exact source-entry allocation. Legacy field-bag balances with missing/incomplete lineage fail closed rather than being silently merged.
- Doctor handovers consume the source allocations FIFO and carry source-entry, warehouse and expiry references into issuance batch allocations.
- MR returns consume the same source-allocation split and persist it on quarantined return lines; legacy bags without complete source lineage cannot be returned as reusable stock.

**Safety boundary:** Returned samples remain quarantined until a quality approver and independent witness complete disposition. A controlled `returned_to_warehouse` disposition is now available only for sealed stock with complete source lineage; it revalidates the original inventory entry, warehouse, packing, expiry, release state, recall state and linked manufacturing batch, then posts the receipt to the exact original lot in the same transaction. Damaged/expired/recalled/untraceable stock remains ineligible for re-entry.

**Verification:** Focused cost/lineage regression and full CI passed on `60710bc328fb4e4c208dc46037d0132ec89654f0`. Existing field-bag records still require source-document reconciliation; this change does not fabricate lineage for historical stock.


## Phase 1 — RWA-017: controlled warehouse re-entry for sealed MR sample returns

**Change made:** Extended the existing independent quality disposition to support `returned_to_warehouse` in addition to witnessed destruction. Re-entry requires sealed condition, complete source allocation quantities, exact source inventory-entry/warehouse/batch/packing/expiry evidence, original market release, current manufacturing batch release (where applicable), no matching recall, independent quality approver, a third-party same-firm witness and an evidence reference. The transaction increments the original InventoryEntry and Product stock balances and writes a deterministic IN StockLedger movement against that exact source lot. Legacy or incomplete lineage fails closed. Regression coverage verifies that missing lineage cannot trigger any inventory or ledger mutation.

**Operational acceptance:** The quality owner must approve the physical seal/reinspection SOP, test source-lot re-entry in staging and confirm the warehouse's FEFO selection and ledger balance after the receipt. The feature is not a substitute for physical inspection or owner signoff.


## Phase 1 — RWA-018: accepted-stock supplier return did not adjust inventory

**Severity:** High — procurement and stock ledger integrity.

**Observed discrepancy:** The existing supplier-return workflow correctly limited rejected-quantity returns to goods that were never inwarded. It had no separate path for accepted stock later found defective after QC release, so such a return could not decrement the original warehouse lot or product stock balance.

**Change made on `project/production-readiness`:** GRN lines now persist the exact source inventory entry. Supplier returns identify whether the quantity is rejected (not inwarded) or accepted stock. Accepted-stock dispatch revalidates source QC, expiry, recall/market-release and available quantity, then atomically decrements the exact source entry and product balance (or raw-material entry), posts the corresponding OUT ledger movement and records dispatch evidence. The rejected-quantity path remains non-stock-moving.

**Verification:** Regression coverage checks accepted finished-goods and raw-material dispatch, reservation protection and exact stock-ledger movement. Full CI passed; staging supplier-handover rehearsal remains an acceptance check.


## Phase 1 — RWA-016: effective-dated commission policy governance

**Change implemented:** The existing commission-rule record now supports an immutable approval lifecycle: draft/pending approval, approved, rejected and superseded. New API endpoints let users with explicit commission permissions list, submit, independently approve and reject policies. Proposals are inactive until approval; creator self-approval is blocked; invalid effective periods, invalid percentage/slab definitions and overlapping approved policies for the same scope are rejected. Policy creation records creator/submission evidence; approval/rejection records reviewer identity, timestamp and decision evidence.

**Important financial boundary:** This establishes controlled policy configuration, not an automatic commission payable. Existing reporting continues to show commission as unavailable until the policy calculation, collection-basis source, payroll/finance reconciliation and owner-approved policy values are connected and tested. No rate or target is invented. Finance/business owners must still supply the actual rates, thresholds, scope and effective dates and complete staging signoff.


## Phase 1 — RWA-023: bank reconciliation suggestions needed bounded scans

**Severity:** Medium — finance reporting reliability and availability.

**Observed discrepancy:** The bank reconciliation suggestion endpoint loaded every unmatched/flagged bank statement and every active payment into application memory before matching. As the ledger grows, a routine review request could become an unbounded scan and memory workload. If a future cap were added without completeness metadata, a partial result could also be mistaken for a complete reconciliation.

**Change implemented:** Both source queries now use stable date/ID ordering and a 2,001-row lookahead, then analyze no more than 2,000 rows from each source. The API returns source scan counts, hasMoreBankLines, hasMoreLedgerPayments, and an explicit complete flag. If either side exceeds the limit, a warning states that the suggestions are partial. No automatic match confirmation or ledger posting is performed. Regression tests cover both truncated and complete scans.

**Remaining:** Add date-window/pagination controls for operators who need to reconcile more than the bounded page; validate indexes and query plans against production-like tenant volumes; confirm finance users understand that complete=false requires another scoped scan.

## 2026-12-09 — Phase 3 release/recall race hardening

- Review found that a recall could be initiated independently of the batch release route. A release preflight that only read recall records could be vulnerable to a concurrent recall/release race.
- Added BatchProduction.recallHold and writes it in the same MongoDB transaction as recall creation and inventory containment. The release transaction writes the same batch document, checks the permanent hold and re-reads recall records, so concurrent operations conflict on the shared batch record rather than allowing saleable stock to be restored after recall.
- Market release now revalidates effective product specification, line-clearance approvals, material dispensing/genealogy, packaging reconciliation, retention-sample evidence, equipment calibration and deviations within the transaction that records release and updates finished-stock saleability.
- Added server/__tests__/batchRecallReleaseRace.test.js to guard the transactional source boundary. Existing stage qualification, equipment calibration, lifecycle cockpit, genealogy, QR issuance/public verification and recall tests remain relevant regression suites.
- The cockpit's challan, dispatch and invoice detail queries remain separately permission-gated. BMR QR generation remains tied to independent QC sign-off; public verification remains blocked until separate market release.
- Required CI was triggered on the final code commit; repository CI/security outcomes and dependency audit findings must be checked on the final branch head. Staging transaction rehearsal, physical QR scan, full mock recall reconciliation and quality-owner sign-off remain outstanding.

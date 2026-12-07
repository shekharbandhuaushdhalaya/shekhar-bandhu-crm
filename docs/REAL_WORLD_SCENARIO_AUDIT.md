# Real-World Scenario Audit

**Working branch:** `audit/production-readiness`  
**Started:** 2026-12-07  
**Status:** In progress — scenario-driven code review and hardening  
**Rule:** A feature is not considered production-ready merely because its route or UI exists. Each scenario needs a defined expected outcome, automated regression coverage where practical, and staging evidence for environment-dependent behavior.

## Objective

Review the application as an operating Ayurvedic medicine business, not as a collection of screens. Exercise realistic day-to-day and failure conditions across CRM, sales, procurement, inventory, manufacturing, quality, traceability, finance, users, and operations.

This review does not claim AYUSH/GMP/legal compliance. Product configuration, statutory requirements, validated procedures, authorised signatories, and deployment evidence must be confirmed by the responsible quality and regulatory personnel.

## Scenario catalogue and exit evidence

| Domain | Real-world scenario | Expected system behaviour | Current review status |
|---|---|---|---|
| Identity and tenancy | A user switches firms, is removed from a firm, or submits another firm's record ID | Every read, write, assignment, notification and reference remains scoped to an active firm membership | Focused quality-audit reference checks implemented; broader route-by-route review pending |
| Roles and separation of duties | The same person attempts to create, approve and release a controlled record | Enforce configured permissions and required independent approvals; preserve actor and timestamp evidence | Existing QC/release gates identified; end-to-end role matrix and negative tests pending |
| CRM and field operations | Two reps update the same doctor/contact; an offline rep retries a visit | No silent overwrite or duplicate activity; stale requests are ignored; retry is safe and visible | Existing lifecycle protections identified; concurrent-edit and offline replay tests pending |
| Procurement and GRN | Partial delivery, excess delivery, damaged goods, supplier return, duplicate invoice/GRN | Accepted, quarantined and rejected quantities reconcile; duplicate posting is prevented; supplier and lot evidence is retained | Workflow inventory and exception-path tests pending |
| Inventory and warehouses | Two users issue the last available stock; a transfer is interrupted; a lot expires or is recalled | No negative/duplicated stock; ledger and balance update atomically; FEFO and blocked-lot rules are enforced | Ledger/idempotency foundations identified; concurrency, rollback and high-volume reconciliation tests pending |
| Manufacturing planning | BOM changes after planning; a raw-material lot is short, rejected or expired; a plan is cancelled | Batch uses an immutable approved BOM snapshot; reservations are released/reallocated correctly; rejected lots cannot be consumed | Existing reservation and BOM snapshot mechanisms identified; adversarial lifecycle tests pending |
| BMR and process execution | Operator skips a stage, records abnormal loss, uses overdue equipment or lacks current training | Required stages, line clearance, equipment status, operator qualification and deviations block inappropriate progression | Existing BMR/equipment/training controls identified; full state-transition and evidence audit pending |
| QC and market release | A test fails, a retest is entered, QC approves but QA/market release is incomplete | Failed/invalid tests cannot be bypassed; retests retain history; QC approval and independent market release remain distinct | QR path and release gate present; role-separation and staging rehearsal pending |
| Batch and pack traceability | Customer scans a QR for a valid, expired, recalled, revoked, wrong-firm or unknown batch | Only the intended consumer allowlist is disclosed; status is accurate and no private supplier/manufacturing data leaks | Public batch QR path and regression tests present; full cross-firm and physical-label UAT pending |
| Sales, dispatch and returns | Order is partially fulfilled, dispatch is retried, goods are returned or a complaint triggers a recall | Reserved, dispatched, returned and saleable quantities reconcile; affected batches can be located and blocked | Workflow-by-workflow code review and scenario tests pending |
| Finance and GST | Payment webhook is duplicated or delayed; gateway is unavailable; credit note is reversed | Settlement is idempotent; ledger postings balance; provider errors do not leak secrets; reconciliation is auditable | Gateway error handling and tests present; full duplicate/out-of-order settlement and accounting tests pending |
| Reliability and recovery | Browser loses network during save; API times out after database commit; process restarts mid-request | User sees an actionable state; retries do not duplicate business actions; stale processing locks recover safely | Existing idempotency/offline mechanisms identified; crash-window and replay tests pending |
| Operations and security | Database becomes unavailable; backup is corrupt; deployment has bad configuration; credentials are exposed | Readiness fails closed; backups are independently verified and restorable; secrets are not logged; rollback is documented | Repository runbooks and CI gates present; live restore, monitoring and deployment drills pending |

## Confirmed findings from the first code pass

### RWA-001 — Quality audit references were not checked against the active firm

The internal-audit creation route accepted auditor IDs without checking active membership in the authenticated firm. The training-record creation route looked up a global User record by ID without first verifying that the user belonged to the current firm. The audit location reference was also accepted without confirming that the referenced warehouse-backed location belonged to the current tenant.

**Change made:** Added `server/utils/qualityAuditScope.js` and regression tests. Internal audit creation now verifies the location through the tenant-scoped Warehouse model and verifies every auditor against active `UserFirm` membership. Training-record creation resolves the operator only after active membership in the current firm is confirmed. Route responses preserve intentional 403/404 validation statuses.

**Verification:** Code and focused tests committed on this branch; GitHub Actions verification is pending.

### RWA-002 — Inventory reconciliation workload was not bounded by the requested result limit

`server/utils/inventoryReconciliation.js` previously loaded all matching inventory/raw-material entries and grouped ledger slots into application memory before applying the response discrepancy limit.

**Change made:** Reworked reconciliation as tenant-scoped MongoDB aggregation pipelines that union stored and ledger-only lots, group and compare them in the database, enable disk use for large grouping workloads, and return bounded discrepancy details with complete counts. Both union branches explicitly filter by the active firm. The response now includes `complete` and `truncated`; if the requested result cap is exceeded, `ok` is forced false so a partial scan cannot be mistaken for a clean reconciliation. Finalized-challan inspection is bounded and its truncation is reported. Internal database errors now return a controlled message.

**Regression coverage added:** Matching and mismatching finished-goods slots, stored-only and ledger-only lots, raw-material-only lots, cross-firm isolation, bounded result behavior, and rejection outside a firm context.

**Verification:** CI verification is pending. The large-tenant query plan and runtime should still be measured against production-like data before go-live.
### RWA-003 — Interrupted idempotent requests and provider webhooks needed explicit recovery states

`server/middleware/idempotency.js` creates a processing record before the business handler runs. The TTL index expires only records with a non-null `completedAt`, which remains null if the process exits before the response is completed.

**Change made:** Added the `needs_review` state. A matching request that finds a processing record older than 15 minutes atomically moves it to `needs_review` and returns `IDEMPOTENCY_OUTCOME_UNKNOWN`. It does not automatically execute the mutation again, because the original process may have committed its stock/finance write before crashing or losing the response. Malformed supplied idempotency keys now return HTTP 400 rather than silently bypassing idempotency.

The Razorpay webhook inbox now records a processing timestamp and unique attempt token. Failed/received events and processing events older than 15 minutes can be claimed atomically. The token prevents an older worker from overwriting the status of a newer attempt. Payment posting is protected by the tenant-scoped unique gateway transaction ID, so a retried captured payment cannot create a second receipt.

**Remaining:** CI verification is pending. A controlled operator workflow for inspecting and resolving `needs_review` idempotency records is still required; do not delete or reset these records without reconciling the corresponding business transaction.

### RWA-004 — Gateway verification needed provider-side capture and exact amount evidence

The original checkout verification accepted a valid signature and immediately posted the invoice's full outstanding amount without fetching the payment from Razorpay. This could record an authorised-but-not-captured payment as received, and could misstate partial captures. The server also dynamically required the Razorpay SDK even though it was not declared in the backend package manifest or lockfile.

**Change made:** Replaced the undeclared SDK runtime dependency with a bounded native HTTPS request to Razorpay's fixed API host. Checkout verification now fetches the payment and requires matching payment/order IDs, INR currency, a positive integer paise amount and provider status `captured`. The exact captured amount is posted. Captured amounts above the remaining invoice balance are preserved as unallocated customer credit rather than silently truncated. `order.paid` webhooks without a payment entity are explicitly marked `ignored`; the provider configuration must enable `payment.captured` so the actual transaction can be posted.

**Regression coverage added:** Provider-confirmed captured payment, rejection of authorised-but-uncaptured payment, retryable webhook claim conditions, and incomplete `order.paid` payload handling.

**Verification:** CI is pending. Live Razorpay credentials, sandbox webhook delivery, refund/chargeback handling, settlement reconciliation and finance-team UAT remain outstanding.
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


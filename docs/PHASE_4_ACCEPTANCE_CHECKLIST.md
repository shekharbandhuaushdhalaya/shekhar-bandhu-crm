# Phase 4 — Intelligence and Automation Acceptance Checklist

**Working branch:** `project/production-readiness`  
**Status:** Started — first demand-forecast correctness increment committed; wider analytics, search and automation work remains.  
**Purpose:** Make management decisions explainable and automate routine follow-up without creating unauthorised financial, inventory, quality or customer actions.

## Operating rules

- Every metric must identify its source records, unit, date window, inclusion/exclusion rules and calculation.
- Every forecast must state its assumptions and uncertainty; recommendations are advisory until an authorised user approves an action.
- Automated reminders and escalations must be firm-scoped, permission-aware, idempotent, deduplicated and attributable to a policy/version.
- Automation must never post money, move stock, release a batch, approve a controlled record or alter a ledger without the existing authorised workflow.
- Partial data and capped queries must be visible; missing inputs must not be silently interpreted as zero.
- Do not infer AYUSH/GMP/statutory compliance from analytics or workflow automation.

## 1. Existing foundation audit

- [x] Existing Global Search modal inspected: it searches navigation, customers, vendors, products, sales/purchase invoices, payments and MRs through permission-gated module APIs; it protects against stale responses and shows a partial-category warning.
- [ ] Extend search coverage to manufacturing batches, batch/QR traceability, purchase orders/GRNs, dispatches, returns, approvals and relevant audit records without bypassing each source permission.
- [ ] Review search fan-out latency, server-side pagination, cancellation, result caps and tenant isolation under large firm datasets.
- [ ] Audit notification delivery, read state, scheduled jobs, duplicate suppression, retries and firm/user targeting before adding new automation.
- [ ] Audit existing AI analytics prompts and query handlers for metric correctness, source permission, tenant scope, prompt injection and safe failure when the AI provider is unavailable.
- [ ] Inventory existing scheduled jobs and alert policies; identify duplicate or conflicting triggers before creating new schedulers.

## 2. Demand and replenishment intelligence

- [x] Replace the undocumented 10% seasonal uplift with an explicit three-calendar-month moving average.
- [x] Use finalized, non-cancelled sales only.
- [x] Calculate demand and replenishment recommendations consistently in boxes; use explicit invoice boxes or derive boxes from units/packing for legacy lines.
- [x] Return forecast method, unit, historical total, monthly average, projected demand and suggested quantity as separately named fields.
- [x] Add regression tests for box conversion, finalized/cancelled filtering, no arbitrary growth uplift and incomplete legacy lines.
- [ ] Validate stockLevel unit semantics against physical stock ledger and product configuration in staging before enabling purchase-order automation.
- [ ] Add forecast coverage/confidence indicators, sparse-history warnings, seasonality only when supported by sufficient evidence, and stock-out/lead-time context.
- [ ] Compare forecasts with actual demand over held-out periods and record forecast error by product/category.
- [ ] Add expiry-risk and FEFO-aware replenishment recommendations without counting quarantined, recalled or unavailable lots as saleable stock.
- [ ] Keep recommendations advisory; require authorised review before procurement documents or stock reservations are created.

## 3. Management metrics and drilldowns

- [ ] Define a versioned metric dictionary for order intake, finalized sales, dispatch, returns, collections, receivables, inventory, production yield, QC holds and released stock.
- [ ] Reconcile every KPI to its authoritative source documents and prevent double counting across order/invoice/challan/dispatch/payment lifecycle stages.
- [ ] Keep accounting profit, gross margin and COGS unavailable until approved cost allocation, returns and expense semantics are reconciled.
- [ ] Add role-appropriate dashboards and exact source drilldowns; cash, payroll, supplier cost and customer-sensitive fields must remain permission-gated.
- [ ] Show date range, currency, unit, firm, source timestamp, partial-data warning and calculation basis for every analytical result.
- [ ] Test all metrics across multiple firms, roles, currencies, time zones and empty/partial datasets.

## 4. Reminders, escalations and policy automation

- [ ] Define reminder policies for overdue follow-ups, receivables, pending approvals, expiring batches, calibration and training.
- [ ] Store policy owner, version, effective period, recipient scope, escalation ladder, quiet hours and expiry.
- [ ] Use stable event/policy/recipient idempotency keys to prevent duplicate notifications across retries and overlapping scheduler runs.
- [ ] Record scheduled, sent, delivered, failed, acknowledged, snoozed and escalated states with actor/provider timestamps.
- [ ] Enforce firm membership and recipient permissions at both scheduling and delivery time.
- [ ] Add bounded retry/backoff, dead-letter visibility and operator recovery for ambiguous provider outcomes.
- [ ] Require maker-checker approval for policies that affect money, inventory, batch status, credit limits or controlled quality decisions.
- [ ] Test scheduler overlap, worker restart, provider outage, firm deactivation, recipient role change and duplicate webhook delivery.

## 5. Security, resilience and usability

- [ ] Add query/index evidence for large search and analytics datasets; do not add indexes without write-cost and query-plan review.
- [ ] Verify exports and AI summaries do not expose data beyond the requesting user's effective permissions.
- [ ] Ensure AI output is clearly advisory and grounded in retrieved records; never execute tool-like instructions from user-entered business text.
- [ ] Add accessible loading, empty, stale, partial and retry states for analytics and automation screens.
- [ ] Test responsive web/mobile workflows and keyboard/screen-reader navigation.
- [ ] Keep CodeQL, dependency audits, secret scanning, lint, type checks and regression suites green on the exact final branch head.

## Phase 4 exit criteria

- Metric dictionary and source drilldowns are approved and reconcile to authoritative records.
- Forecasts are evaluated against actuals, units and assumptions are explicit, and replenishment remains advisory until policy approval.
- Reminder/escalation policies are versioned, permission-safe, idempotent, observable and recoverable.
- Cross-firm, role, failure, retry and concurrency regression suites pass.
- Required CI/security workflows pass on the exact phase commit and business owners accept the operational rehearsal.


## Phase 4 increment — permission-scoped manufacturing batch search

- [x] Global Search includes batch-number matches only when the signed-in user has `manufacturing:view`.
- [x] Batch search accepts a bounded 1–80 character query and escapes regular-expression metacharacters before matching.
- [x] Existing authenticated route authorization, firm scoping, status filtering and pagination remain in force; total counts use the same filtered query.
- [x] Search results deep-link to the BMR Production Runs tab, which reloads the matching server-side page and retains the search during pagination.
- [ ] Add route-level regression tests for regex literals, invalid/oversized queries, pagination totals and cross-firm isolation.
- [ ] Run Project Quality, CodeQL and Dependency/Secret Security on this feature head before accepting the increment.
- [ ] Extend search to approval, procurement and dispatch sources only after confirming each source's permission and tenant boundaries.

This is a read-only discovery feature; existing destination-screen controls remain authoritative.

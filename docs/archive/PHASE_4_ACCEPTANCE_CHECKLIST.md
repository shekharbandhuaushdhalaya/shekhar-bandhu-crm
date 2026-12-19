# Phase 4 — Intelligence and Automation Acceptance Checklist

**Working branch:** `project/production-readiness`  
**Status:** In progress — completed-month box forecasting and rolling-origin backtesting, seven governed metric definitions, permission-scoped search for batches/GRNs/dispatches/returns/purchase orders/audit events, governed AI analytics and firm-configurable idempotent overdue-task reminder/escalation are implemented. Project Quality, CodeQL and Dependency/Secret Security passed on exact head `f6286a973e19e74d8c3f6f95439a8279db5963fe` (2026-12-09). Remaining work is reconciled returns/collections/receivables/valuation/QC/released-stock KPIs, approval-record search pending a canonical source API, additional reminder domains and delivery lifecycle controls, broader cross-firm/role integration coverage, and operational owner acceptance.  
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
- [x] Extend Global Search to manufacturing batch numbers, GRNs, dispatches and sales returns through their existing permission-gated, tenant-scoped APIs; deep links open the authoritative destination screens. Sales-return number matching is bounded and regex-escaped.
- [x] Extend Global Search to audit events for users with `audit:view`; the result deep-links into the audit workspace with the selected event's action/description as the server-side search.
- [x] Extend Global Search to purchase orders for users with `vendor:view`; add a bounded search result set and an exact, validated PO detail endpoint/workspace.
- [ ] Extend search coverage to approval records only after confirming a record-level source API and permission contract.
- [x] Use bounded server-side pagination (20 records per supported category) and a 20-result render cap in Global Search; bound the search input to 100 characters.
- [ ] Measure search fan-out latency, add request cancellation, and verify query/index plans and tenant isolation under large firm datasets.
- [x] Audited the existing hourly overdue-task checker, six-hour expiry/reorder checker, daily digest scheduler, notification model and job worker; did not create a parallel scheduler.
- [x] Added a firm-scoped unique notification event key and retry-safe overdue-task reminder creation so overlapping checker runs cannot duplicate the same task alert.
- [ ] Complete provider delivery/read-state, retry/backoff, dead-letter and recipient permission review across all notification channels.
- [ ] Audit existing AI analytics prompts and query handlers for metric correctness, source permission, tenant scope, prompt injection and safe failure when the AI provider is unavailable.
- [ ] Inventory existing scheduled jobs and alert policies; identify duplicate or conflicting triggers before creating new schedulers.

## 2. Demand and replenishment intelligence

- [x] Replace the undocumented 10% seasonal uplift with a moving average over the three most recently completed UTC calendar months (the current partial month is excluded).
- [x] Use finalized, non-cancelled sales only.
- [x] Calculate demand and replenishment recommendations consistently in boxes; use explicit invoice boxes or derive boxes from units/packing for legacy lines.
- [x] Return forecast method, unit, window bounds, historical total, monthly average, projected demand and advisory quantity as separately named fields.
- [x] Expose months with observed sales and distinguish `no_sales_history`, `limited_history` and `three_month_history` coverage so a zero forecast is not presented as high confidence.
- [x] Add regression tests for box conversion, finalized/cancelled filtering, no arbitrary growth uplift and incomplete legacy lines.
- [ ] Validate stockLevel unit semantics against physical stock ledger and product configuration in staging before enabling purchase-order automation.
- [ ] Add forecast coverage/confidence indicators, sparse-history warnings, seasonality only when supported by sufficient evidence, and stock-out/lead-time context.
- [ ] Obtain procurement/manufacturing owner acceptance of forecast error interpretation and product/category stock-unit semantics. (Implementation: three rolling-origin held-out completed months with MAE, WAPE and MAPE; exact-head CI passed on `b51b9dfaf5277b2af23984263ab15eba83779694`.)
- [ ] Add expiry-risk and FEFO-aware replenishment recommendations without counting quarantined, recalled or unavailable lots as saleable stock.
- [ ] Keep recommendations advisory; require authorised review before procurement documents or stock reservations are created.

## 3. Management metrics and drilldowns

- [x] Add a versioned metric dictionary API and AI Analytics glossary for finalized sales invoice amount, demand forecast, INR month-to-date sales change, low-stock count, manufacturing yield anomalies and customer order-frequency decline, including source fields, filters, formula, unit, permission and limitations (`docs/METRIC_DICTIONARY.md`).
- [x] Govern the AI `/query`, `/ask` and `/ai-insights` handlers: validate prompts, enforce domain permissions, use finalized sales and currency-separated totals, refuse unsupported profit/GST calculations, compare equivalent month-to-date windows, and send aggregate-only context to the external narrative model.
- [ ] Expand the dictionary to order intake, dispatch, returns, collections, receivables, inventory valuation, QC holds and released stock only after their source calculations are reconciled.
- [ ] Define governed KPI calculations and drilldowns for the remaining metrics.
- [ ] Reconcile every KPI to its authoritative source documents and prevent double counting across order/invoice/challan/dispatch/payment lifecycle stages.
- [ ] Keep accounting profit, gross margin and COGS unavailable until approved cost allocation, returns and expense semantics are reconciled.
- [ ] Add role-appropriate dashboards and exact source drilldowns; cash, payroll, supplier cost and customer-sensitive fields must remain permission-gated.
- [ ] Show date range, currency, unit, firm, source timestamp, partial-data warning and calculation basis for every analytical result.
- [ ] Test all metrics across multiple firms, roles, currencies, time zones and empty/partial datasets.

## 4. Reminders, escalations and policy automation

- [x] Make the existing overdue-task reminder idempotent across overlapping scheduler runs, with a firm-scoped unique event key and safe recovery when notification creation succeeds but the task marker write is interrupted.
- [x] Add a versioned default overdue-task policy: immediate assignee reminder and a 72-hour notification-only escalation to the assigning user, with policy version and escalation timestamp stored on the task.
- [x] Reset reminder/escalation markers when a task is rescheduled, reassigned or reopened; include assignment and due-date generation in the deduplication key.
- [x] Add a firm-scoped, rbac:manage-controlled overdue-task policy endpoint; only the active firm can configure enablement and a bounded 24–720 hour escalation window, with an incrementing policy revision and audit event. The escalation recipient remains fixed to the assigning user.
- [ ] Extend versioned reminder policies to receivables, pending approvals, expiring batches, calibration and training.
- [x] Store firm ownership and policy revision for overdue-task reminder settings; task records retain the exact policy version used.
- [ ] Add effective periods, recipient scope, escalation ladder, quiet hours and expiry before expanding reminder domains.
- [ ] Use stable event/policy/recipient idempotency keys to prevent duplicate notifications across retries and overlapping scheduler runs.
- [ ] Record scheduled, sent, delivered, failed, acknowledged, snoozed and escalated states with actor/provider timestamps.
- [x] Re-check active firm membership and the current firm role's `task:view` permission immediately before sending both assignee reminders and assigning-user escalations; recipients without current access are skipped without consuming the event marker, so delivery can be retried if access is restored.
- [ ] Add bounded retry/backoff, dead-letter visibility and operator recovery for ambiguous provider outcomes.
- [ ] Require maker-checker approval for policies that affect money, inventory, batch status, credit limits or controlled quality decisions.
- [ ] Test scheduler overlap, worker restart, provider outage, firm deactivation, recipient role change and duplicate webhook delivery.

## 5. Security, resilience and usability

- [ ] Add query/index evidence for large search and analytics datasets; do not add indexes without write-cost and query-plan review.
- [ ] Verify exports and AI summaries do not expose data beyond the requesting user's effective permissions.
- [ ] Ensure AI output is clearly advisory and grounded in retrieved records; never execute tool-like instructions from user-entered business text.
- [ ] Add accessible loading, empty, stale, partial and retry states for analytics and automation screens.
- [ ] Test responsive web/mobile workflows and keyboard/screen-reader navigation.
- [x] Keep CodeQL, dependency audits, secret scanning, lint, type checks and regression suites green on verified head `b51b9dfaf5277b2af23984263ab15eba83779694` (Project Quality, CodeQL and Dependency/Secret Security all succeeded on 2026-12-09). Re-run after any subsequent commit.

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
- [x] Add route-level regression tests for literal regex matching, invalid/oversized queries, status filtering and pagination totals; reject negative, fractional, oversized and skip-without-limit pagination before querying.
- [x] Add a multi-firm integration test for batch-number search and exact foreign batch lookup under real firm tenant context.
- [x] Run Project Quality, CodeQL and Dependency/Secret Security on feature head `5ef1e23d4404148e232197d5cd9c0094542a7553`; all three workflow groups completed successfully.
- [ ] Extend search to approval, procurement and dispatch sources only after confirming each source's permission and tenant boundaries.

This is a read-only discovery feature; existing destination-screen controls remain authoritative.


## Phase 4 increment — forecasting, metric governance, search and reminder reliability (2026-12-09)

- [x] Demand forecasting now queries only the three completed UTC calendar months, excludes both capitalised and lower-case cancelled statuses, and exposes window bounds plus observed-sales coverage.
- [x] Added forecast regressions for completed-month boundaries, sparse/no-history coverage, legacy line conversion and advisory reorder semantics.
- [x] Global Search now adds GRNs (`vendor:view`), dispatches (`dispatch:view`) and sales returns (`salesreturn:view`) alongside manufacturing batches (`manufacturing:view`). Each uses its existing authenticated API and destination screen; sales-return searches are bounded/literal and dispatch deep links explicitly remove the default date window so historical matches remain visible.
- [x] Added a versioned metric dictionary API (`analytics:query`) and an expandable glossary in AI Analytics. The dictionary now defines seven governed metrics, including forecast backtest error; it explicitly excludes unsupported profit, cross-currency conversion and automatic replenishment claims.
- [x] Added firm-scoped unique notification deduplication and retry-safe overdue-task reminder handling; concurrent hourly checker runs create one alert per task.
- [x] Added regression suites for overdue reminder overlap, completed-task suppression, 72-hour escalation, governed metric metadata, AI query/ask permission checks, currency grouping and unsupported metric rejection.
- [ ] Add broader cross-firm/role integration tests for search and reminder delivery, complete approval search only when a canonical record API exists, expand metric definitions after reconciliation, and backtest forecast error against actuals.
- [x] Re-run Project Quality, CodeQL, dependency audit and Gitleaks on exact Phase 4 head `b51b9dfaf5277b2af23984263ab15eba83779694`; all three workflow groups completed successfully (2026-12-09). Any subsequent commit requires a fresh exact-head run.
- [ ] Complete operational and owner acceptance.

No reminder or forecast action posts money, moves inventory, approves a controlled record, releases a batch or creates a purchase order.


## Phase 4 AI analytics governance update — 2026-12-09

- [x] Sales revenue queries use finalized, non-cancelled sale invoices and group by month and currency; no currency is converted or added to another.
- [x] Profit, margin, COGS and GST liability requests return an explicit `METRIC_NOT_GOVERNED` response instead of silently substituting invoice revenue.
- [x] AI workspace query and ask endpoints validate user prompts and enforce the relevant financial, customer, inventory or manufacturing permission before querying records.
- [x] AI insights compare current month-to-date with the same elapsed calendar days in the previous month, report INR scalar change separately from other currency totals, and use the actual Product `minReorder` field.
- [x] Yield anomaly baselines exclude the batch being evaluated; customer order-frequency baselines use the prior three completed months and stable customer IDs where available.
- [x] External narrative prompts receive aggregate summaries only; customer names, batch identifiers, product names and warehouse labels remain in the CRM response and are not sent to the AI provider.
- [ ] Reconcile returns/credit notes, COGS, tax and expense allocations before exposing net sales, profit, margin or GST KPIs.


## Phase 4 CI reliability follow-up — 2026-12-09

- [x] Keep MongoDB Node Driver 7.8.0 in the memory-server dependency tree to retain the security fixes for the 7.x driver line; do not downgrade below the patched release to work around Jest.
- [x] Enable Node's VM modules in the backend Jest CI process so the driver's OS runtime adapter resolves correctly in Jest's CommonJS VM. The Jest-only Mongoose connection adapter remains in `server/jest.setup.js`; production connection behavior is unchanged.
- [x] Reject bracket-operator-shaped batch search query keys under Express 5's simple query parser rather than silently ignoring them.
- [x] Treat malformed or negative explicit box quantities as invalid evidence; only absent/zero legacy box values may fall back to units/packing conversion.
- [x] Align overdue-task reminder tests with the idempotent notification + conditional task-marker write contract.
- [x] Re-run the full backend suite and confirm remaining failures are resolved on exact branch head `5ef1e23d4404148e232197d5cd9c0094542a7553`.



## Phase 4 increment — forecast backtesting and MRP production-plan integrity (2026-12-09)

- [x] Add a rolling-origin backtest endpoint for the three-month moving-average forecast. Each held-out month is predicted only from its preceding three completed months; no same-month or future sales leak into the prediction.
- [x] Report MAE in boxes, WAPE and MAPE percentages, evaluated product-month count, zero-actual count and explicit evaluation/history windows. MAPE excludes zero-actual months; percentage metrics are null when mathematically undefined.
- [x] Add a permission-gated backtest summary to AI Analytics for users with `report:view`.
- [x] Add the backtest calculation and limitations to metric dictionary version 1.1.0.
- [x] Align MRP raw-material demand and production-plan quantities with the governed `recommendedReorderQtyBoxes` forecast field (not retired legacy quantity fields).
- [x] Require a configured manufacturing warehouse and active BOM for every generated production plan; resolve all prerequisites before writing any plan to prevent partial creation.
- [x] Persist each selected BOM's ID and a complete recipe snapshot in the planned batch, satisfying the current ProductionPlan schema and preserving the recipe used for planning.
- [x] Confirm the MRP/backtest regression tests, backend Jest, frontend build, CodeQL, dependency audits and Gitleaks pass on exact verified branch head `5ef1e23d4404148e232197d5cd9c0094542a7553` (2026-12-09).
- [ ] Validate forecast error interpretation, product box/stock units and MRP ingredient scaling with procurement/manufacturing owners in staging.


## Phase 4 increment — permission-gated audit search (2026-12-09)

- [x] Global Search now queries the existing audit-log API only when the caller has `audit:view`; the API's existing permission and firm scope remain authoritative.
- [x] Audit results show action labels and deep-link to the audit workspace using the event description/action as the search query.
- [x] Audit workspace accepts the deep-link search parameter and preserves the existing date filters, pagination and server-side search behavior.
- [x] Purchase-order search now opens a dedicated read-only `/purchase-orders` workspace and loads the exact selected PO by validated ID; list/search fan-out is capped at 100 (20 in Global Search).
- [x] Approval Centre now lists pending records (purchase requisitions, purchase orders, sales orders, product and incoming-material quality specifications, supplier returns) through the read-only `GET /api/workspace/approvals`. It is permission-gated per source, firm-scoped, bounded (default 10, max 25 per source), reports truncation and partial sources, and hides actions on records the user created. Decisions go to the existing domain endpoints with an Idempotency-Key; the queue creates no parallel approval state. Covered by `server/__tests__/approvalQueue.test.js` and `admin-crm/tests/approvalDecision.test.cjs`.
- [ ] Approval Centre gaps: stock transfers are excluded because their approve route has no maker-checker; purchase orders, specifications and supplier-return rejection have no reject/history parity across domains; doctor onboarding, MR expenses, goods receipts, sales returns and bank verification remain count-and-link only; stale-record handling relies on each domain endpoint's own 409 and has not been verified against a database in this environment (CI only).
- [x] Add API-level tenant-isolation regression tests for audit search query matching and cross-firm non-disclosure (`server/__tests__/auditSearchTenantIsolation.test.js`).
- [x] Add API integration coverage using the real authorization middleware to prove roles without `audit:view` are denied audit search.
- [ ] Add UI integration coverage for audit search deep-link behavior.


## Phase 4 increment — purchase order search and exact read-only details (2026-12-09)

- [x] Added the canonical Purchase Orders workspace and navigation entry, with `vendor:view` gating.
- [x] Added Global Search purchase-order results using the existing firm-scoped procurement list route; the global result set is capped at 20.
- [x] Added bounded list query fan-out (maximum 100 records) and a validated `GET /:id` detail endpoint under the existing `vendor:view` authorization and tenant context.
- [x] Added a read-only detail screen showing supplier, status, order/expected dates, totals, approval metadata and ordered/received line quantities.
- [x] Added route regression tests for literal PO search, exact detail lookup, invalid/missing identifiers and maximum result limits.
- [x] Verify the procurement API/UI changes with exact-head backend Jest, frontend typecheck/build, CodeQL, dependency audit and Gitleaks on f30b7939a2c3e302ee89bf1a6d82ccb3696d2494.
- [ ] Approval record search remains open pending a canonical record-level API and source permission design.


## Phase 4 increment — financial and inventory KPI source-of-truth audit (2026-12-09)

This audit distinguishes existing reconciliation controls from metrics that are safe to publish in management analytics. A reconciliation API is not, by itself, approval to publish a new KPI.

### Existing controls verified in source

- [x] Payment allocation reconciliation compares active payment totals, allocated/unallocated amounts, payment-side allocations and invoice-side payment references; it is read-only and returns discrepancy codes without party names or invoice identifiers.
- [x] Credit/debit-note reconciliation checks note arithmetic, party existence/type and linked invoice finalization/type/party consistency; it returns aggregate discrepancy codes rather than source identifiers.
- [x] Party-balance reconciliation rebuilds regular/cash party balances from finalized invoices, active payments and finalized notes, with cash checks explicitly suppressible.
- [x] Receivables ageing is based on finalized invoice balances and excludes cash records unless the caller has cash access. This remains an invoice-ageing view, not a currency-normalized consolidated receivables KPI.
- [x] Sales-return posting is linked to the original posted Challan and (for credit-note resolution) its finalized sale invoice. Returns have explicit posted/reversed lifecycle states, and linked credit notes are controlled through the return workflow.
- [x] Returned inventory is segregated into QC-held stock and cannot be treated as market-released until independent QA disposition and source-lot/expiry checks pass.

### KPI publication gates still open

- [ ] **Net sales after returns:** derive only from posted, non-reversed Sales Returns and their controlled finalized credit notes; link each adjustment to the original invoice and its currency. Prevent double counting the return and its generated credit note. Validate partial returns, reversals, free quantities and tax arithmetic against finance-approved examples.
- [ ] **Collections:** reconcile active customer receipt payments by currency and mode, distinguish allocated receipts from unapplied customer credit, and prove both payment-side and invoice-side allocation totals. Payment records currently do not carry an explicit currency; do not combine currencies or publish a currency-specific collection KPI until the currency source is formally established.
- [ ] **Receivables:** reconcile invoice balance-due calculations against payment allocations and party ledgers, including finalized notes, cash/regular separation, reversed payments and legacy invoice payment references. Keep currency totals separate. A single consolidated receivables scalar is not approved.
- [ ] **Inventory valuation:** reconcile snapshot totals with lot-level quantities and purchase-rate basis. Exclude unknown rate basis from valued totals or report it as unvalued; validate raw-material versus finished-goods treatment and avoid treating a snapshot as current without its effective date.
- [ ] **QC-held/released stock:** report quantities separately by explicit qcStatus and marketReleased state, and reconcile against stock-ledger movements. Never include held, rejected, recalled, expired or otherwise unreleased lots in saleable-stock totals.
- [ ] Add representative fixtures for returns/credit-note lifecycle, allocation/reversal, cash permission, unknown purchase-rate basis, QC holds and market release; include firm-isolation and role-gating integration tests before exposing the measures.

**Decision:** keep net sales, collections, unified receivables, inventory valuation and saleable/QC stock measures out of the governed metric dictionary until the above reconciliation and owner sign-off gates pass. Existing payment/credit-note/party reconciliation endpoints are supporting controls, not evidence that these analytics KPIs have already been reconciled.

## Phase 4 increment — firm-scoped overdue-task reminder policy controls (2026-12-09)

- [x] Added a read endpoint for the active firm's effective overdue-task policy.
- [x] Added an rbac:manage-protected update endpoint that writes only to the authenticated firm's settings; unknown fields and invalid escalation windows are rejected.
- [x] Added a firm-level enable/disable switch and a bounded escalation window (24–720 hours); escalation remains notification-only and targets the assigning user, never reassigning tasks or changing status.
- [x] Increment the policy revision on each update, stamp the resolved version onto reminder/escalation task markers, and audit policy changes.
- [x] Scheduler resolves policy independently inside each firm's tenant context; disabled policy produces no overdue notifications.
- [x] Added route and scheduler regression coverage for firm-scoped settings, validation, disabled reminders and custom escalation timing.
- [ ] Additional reminder domains, effective dates, quiet hours, richer delivery/acknowledgement state and maker-checker governance remain open.


## Phase 4 exact-head CI verification — 2026-12-09

- [x] Project Quality workflow `48261374590` completed successfully on `b51b9dfaf5277b2af23984263ab15eba83779694`.
- [x] CodeQL workflow `48261374586` completed successfully on the same exact head.
- [x] Dependency and secret security workflow `48261374706` completed successfully on the same exact head.
- [ ] Re-run all workflows after the next code or documentation commit; this verification applies only to the recorded SHA.

## Phase 4 increment — Global Search tenant isolation hardening (2026-12-09)

- [x] Added Dispatch search validation for plain-text search terms and bounded input length; added firm-isolation coverage for shared tracking IDs and direct cross-firm dispatch lookup in `server/__tests__/dispatchSearchTenantIsolation.test.js`.
- [x] Added GRN search and exact-record tenant-isolation regression coverage in `server/__tests__/goodsReceivedNoteSearchTenantIsolation.test.js`.
- [x] GRN search rejects operator-shaped query parameter keys, including bracket, dot and dollar syntax, before constructing database filters.
- [ ] Confirm Dispatch and GRN regression tests pass in backend Jest on the exact final branch head; rerun the complete CI suite after the latest procurement route correction.
- [ ] Extend the same tenant/role matrix to remaining Global Search categories and validate permission-gated UI deep-links.



## Phase 4 increment — bounded Global Search fan-out (2026-12-09)

- [x] Bound Global Search input to 100 characters to avoid sending oversized search terms to module APIs.
- [x] Apply page 1 and a 20-record server-side limit to customers, vendors, products, sales invoices, purchase invoices, payments and medical representatives; manufacturing batches, GRNs, dispatches, sales returns, audit records and purchase orders already use bounded page/limit parameters.
- [x] Keep a client-side 20-record category cap as a defensive limit for legacy endpoints that return arrays rather than paginated payloads.
- [ ] Validate search fan-out latency, cancellation behavior and query plans against representative large-firm datasets.
- [ ] Run exact-head Project Quality, CodeQL and Dependency/Secret Security checks for the implementation commit before closing this increment.


## Phase 4 increment — reminder recipient authorization at delivery (2026-12-09)

- [x] Overdue-task reminders require an active UserFirm membership for the assignee at delivery time.
- [x] Escalations independently require an active UserFirm membership for the assigning user at delivery time.
- [x] Read the current firm-scoped role permission record without the HTTP authorization cache; users whose current role lacks `task:view` receive no task content.
- [x] Do not set reminder/escalation markers when the intended recipient lacks active membership or permission, allowing safe retry if access is restored.
- [x] Add regressions for inactive/missing membership, an active role without task permission, and an assigning user whose current role cannot view tasks.
- [ ] Verify the implementation and regression tests with all CI/security workflows on the final exact Phase 4 head.


## Phase 4 increment — strict manufacturing batch search pagination (2026-12-09)

- [x] Reject malformed, fractional, negative and oversized batch-list pagination values before database queries.
- [x] Require a positive integer page size (maximum 500) and a non-negative integer offset; reject an offset supplied without a page size.
- [x] Add route regressions proving invalid pagination returns `INVALID_BATCH_PAGINATION` and does not execute list/count queries.
- [ ] Complete real multi-firm batch-list integration coverage and final exact-head CI verification.


## Phase 4 increment — manufacturing batch search tenant isolation (2026-12-09)

- [x] Add real Mongo-backed, two-firm route integration coverage for matching batch-number searches.
- [x] Verify a firm's search results and total count exclude another firm's matching batch.
- [x] Verify exact foreign batch-number searches return no records under the active firm's tenant context.
- [ ] Verify the new integration suite and all other required workflows on the final exact Phase 4 head.


## Phase 4 security increment — private reminder socket delivery (2026-12-09)

- [x] Authenticated staff sockets join both their firm room and their own user room.
- [x] Overdue reminder and escalation payloads, including task-specific notification text, are emitted only to the intended recipient's user room rather than broadcast to every member of the firm.
- [x] Add a regression proving reminder and task-update events target the assignee room and never the firm-wide room.
- [ ] Verify socket delivery and reminder regression suites in exact-head CI; perform role-based multi-user staging verification.


## Phase 4 security increment — private task-assignment notifications (2026-12-09)

- [x] Add a request-scoped `toUser` socket emitter that targets the authenticated user's private room.
- [x] Route both task-created and task-reassigned notification payloads to the assigned user only; keep non-sensitive task refresh events separate.
- [ ] Verify task creation/reassignment and private socket notification behavior in exact-head CI and role-based staging tests.


- [x] Add task-route regressions confirming both initial assignment and reassignment notification payloads are sent through the recipient-only socket emitter.


## Phase 4 exact-head CI verification — 2026-12-09

- [x] Project Quality push run `48275805998` and pull-request run `48275815694` completed successfully on exact head `cfff22c6f22a4c05b6143fce71ab59391849fb4a` (backend lint/Jest and frontend typecheck/web build).
- [x] CodeQL push run `48275806088` and pull-request run `48275815589` completed successfully on the same exact head.
- [x] Dependency and secret security push run `48275805900` and pull-request run `48275815805` completed successfully on the same exact head (backend/frontend dependency audits and Gitleaks).
- [x] Backend Jest reported 82 suites passed and 415 tests passed in the push run.
- [ ] Operational acceptance remains open: finance/operations reconciliation and owner sign-off for the withheld KPIs; canonical approval-record source API and permission contract; broader reminder-domain/delivery lifecycle controls; large-firm search performance evidence; and staging/UAT.

CI success verifies code quality and security gates only. It does not waive source-of-truth, staging, or business-owner acceptance requirements.


## Phase 4 increment — scheduler failure visibility and tenant continuation (2026-12-09)

- [x] The overdue-task scheduler now logs top-level failures instead of silently swallowing a rejected initial or recurring check.
- [x] Added a two-firm regression proving that a task-query failure in one firm is reported while the next firm still receives its overdue reminder.
- [x] Existing one-firm failure reporting test now restores its mock in a `finally` block, including when an assertion fails.
- [ ] Verify all Project Quality, CodeQL and Dependency/Secret Security workflows on exact head `f7e8f76d2ba363b6a68e825b803f8233d032bade` before treating this increment as validated.


## Phase 4 increment — executive digest integrity and failure isolation (2026-12-09)

- [x] Separate finalized invoice values by currency in the daily digest; do not add currencies together or label gross invoice value as net sales.
- [x] Explicitly disclose that returns and credit notes are not deducted from digest invoice values.
- [x] Isolate provider failures per recipient and firm so one failed send does not stop later recipients or tenants.
- [ ] Validate this increment with Project Quality, CodeQL and Dependency/Secret Security on the exact resulting head.
- [ ] Operationally verify delivery-provider outcomes and finance-approved KPI definitions before relying on the digest for decisions.


## Phase 4 security increment — private notification read events (2026-12-09)

- [x] Route single-notification read-state socket updates to the authenticated recipient's private `user:<id>` room rather than broadcasting the event to all connected sockets.
- [x] Add route-level regression coverage proving read-state events reach only the authenticated recipient room (`server/__tests__/notificationSocketPrivacy.test.js`).
- [ ] Verify the regression and all Project Quality, CodeQL and Dependency/Secret Security workflows on the exact final head.

## Phase 4 increment — doctor greeting scheduler failure isolation (2026-12-09)

- [x] Isolate birthday and anniversary delivery failures per doctor/event so one provider outage does not prevent other scheduled greetings.
- [x] Treat provider responses without an explicit `success: true` as failed; persist the dispatch notification only after confirmed provider success.
- [x] Isolate firm-level doctor-query failures so later tenants continue processing.
- [x] Return per-firm sent/failed counts and failure summaries without exposing recipient phone numbers.
- [x] Greeting idempotency and durable retry state are implemented with tenant-scoped event keys and expiring claims; provider delivery receipts and exactly-once semantics remain open.
- [ ] Verify regression tests and all Project Quality, CodeQL and Dependency/Secret Security workflows on the exact resulting head.


## Phase 4 increment — durable doctor greeting delivery lifecycle (2026-12-09)

- [x] Add tenant-scoped delivery state keyed by firm, doctor, greeting type and calendar year.
- [x] Use atomic claims and expiring leases to prevent ordinary overlapping scheduler runs from dispatching the same greeting concurrently.
- [x] Persist failures and permit retry on a later scheduler run; suppress routine repeat sends after confirmed success.
- [x] Add regression coverage for failed-send retry, successful-send deduplication and firm isolation.
- [ ] Confirm this change in backend Jest and all exact-head Project Quality, CodeQL and Dependency/Secret Security workflows.
- [ ] Exactly-once delivery remains unavailable until the messaging provider supports idempotency keys or delivery-status reconciliation; current semantics are retryable at-least-once.


## Phase 4 increment — audit search permission regression (2026-12-09)

- [x] Add a real-middleware API regression proving a role without `audit:view` receives 403 from audit search; existing tests continue to prove firm-scoped results.
- [ ] UI deep-link behavior remains to be verified with frontend integration coverage.

## Finance reconciliation — net invoiced sales (2026-12-10)
- [x] Added `GET /api/finance/reports/net-sales-reconciliation`: currency-separated gross invoiced less finalized credit notes, with return/credit-note double-count protection, withheld net on incomplete ledgers, over-credit detection, bounded periods and tenant-scoped queries. Covered by `server/__tests__/netSalesReconciliation.test.js`.
- [ ] Pending business approval (finance owner): confirm Invoice.amount vs CreditNote.totalAmount tax/TCS basis; decide refund-return netting; approve credit-date period attribution. Until then the report is not a governed KPI.
- [ ] Pending staging/UAT: run against a real firm's ledger and compare to the accounting system.
- [ ] Not yet done: collections and outstanding receivables, payment allocation and unallocated credits, invoice-to-dispatch and invoice-to-collection reconciliation (the existing sales-fulfillment-reconciliation report is unreviewed in this pass).

## Inventory valuation and stock integrity (2026-12-10)
- [x] Existing: `GET /api/inventory/reconciliation` compares stored lot quantities with the append-only stock and raw-material ledgers (tenant-scoped, bounded, read-only) and flags posted challans with no ledger reference.
- [x] Added `GET /api/inventory/reconciliation/position`: finished-goods boxes by status (saleable, awaiting release, QC-held, quarantined, recalled, expired) with the most restrictive condition winning, plus explicit cost coverage. A lot is costed only with a positive purchase rate and a recorded unit basis; uncosted stock is never valued, and valuation is reported with `currencyBasis: not_recorded` because stock lots store no currency. Negative or invalid quantities are reported as anomalies rather than netted. Covered by `server/__tests__/inventoryPosition.test.js`.
- [ ] Not yet done: raw-material and packaging position by status, lot-level cost for manufactured stock (no cost is recorded on production lots, so they are uncosted by design), opening-stock and physical-adjustment audit-trail checks, sales/supplier-return lot-lineage checks, and query-plan/large-firm load evidence.
- [ ] Pending business approval (finance/operations): how manufactured-lot cost is to be recorded, and a currency source for stock cost, before any inventory valuation is published as a KPI.
- [ ] Pending staging/UAT: run both reports against a real firm and compare with a physical count.
- [ ] Blocked: collections and receivables KPIs. Payment records carry no explicit currency, so a currency-specific collection figure cannot be published until a currency source is formally established.

## Reminder and notification delivery lifecycle (2026-12-10)
- [x] Doctor greeting deliveries now follow a bounded lifecycle (`server/utils/deliveryLifecycle.js`): claim with an expiring lease, failure schedules a retry with exponential backoff (15 minutes doubling to a 6 hour cap), at most 5 attempts, then `dead_letter` (needs review). A delivery whose worker died on its final attempt is moved to `dead_letter` rather than left stuck in `sending`. Existing behaviour is preserved: one durable record per doctor/event/year, duplicate suppression, provider response validation (unconfirmed responses are failures) and the in-app notification being secondary to the delivery record.
- [x] Visibility and manual recovery: `GET /api/workspace/reminder-deliveries` lists failed and dead-lettered deliveries (no phone numbers or message text; `mr:approveDoctors`), and `PATCH /api/workspace/reminder-deliveries/:id/requeue` resets the attempt budget with a required reason, a conditional update, a `requeueCount` and an audit-log entry (`REMINDER_DELIVERY_REQUEUED`) holding the previous status, attempts and error.
- [x] Tests: `server/__tests__/deliveryLifecycle.test.js` (rules and routes) and extended DB-backed cases in `doctorGreetingsScheduler.test.js` (backoff deferral, dead letter, stale-lease recovery). The DB-backed cases run only in CI because MongoDB cannot be downloaded in the authoring sandbox.
- Delivery is at-least-once with duplicate suppression. It is NOT exactly-once: the provider call and the durable "sent" write are separate, so a crash between them can repeat one greeting. Exactly-once would need provider idempotency keys or delivery-status reconciliation, which the current providers are not verified to offer.
- [ ] Not yet done: the same lifecycle for task-overdue, receivables, pending-approval, expiring-batch, calibration and training reminders (only doctor greetings use the durable lifecycle today); effective-dated reminder policies for greetings; quiet hours; recipient active-membership checks; socket notification delivery state; a UI screen for the review list.
- [ ] Pending staging/UAT: provider failure drill against the real WhatsApp/SMS providers.

## Global Search and batch QR traceability (2026-12-10, branch project/phase-4-search-security)
- [x] Global Search audit: every source endpoint used by the search (customers, vendors, products, sale and purchase invoices, payments, medical representatives, batches, GRNs, dispatches, sales returns, audit logs, purchase orders) was read for query type checks, length bounds and regex escaping. All were bounded and escaped; the medical-representative list was the exception (no string check, no length cap, no handling of `search[...]` keys) and now rejects them with a 400. Covered by `server/__tests__/medicalRepListSearch.test.js`.
- [x] The search access map (13 sources and their view permissions) and the result-to-screen deep links were extracted to `admin-crm/utils/globalSearch.ts`, used by `GlobalSearchModal`, and tested in `admin-crm/tests/globalSearch.test.cjs` (role visibility including shared permissions, a manufacturing-only role, and every deep link).
- [ ] Global Search not yet done: no component-level (rendered) test of the modal; in-flight requests are ignored when superseded but not aborted (13 requests per debounced query); the legacy unpaginated medical-representative list still returns every record when no page/limit is given (search always paginates); query-plan and large-firm performance evidence; a server-side unified search endpoint with cross-source counts does not exist, so counts and snippets cannot leak but also cannot be merged server-side.
- [x] QR traceability audit against the required lifecycle: QC-approval gating, issuance after QC signoff and before release, hash-only token storage, release gating, recall race protection and genealogy were already covered by existing tests. Added public-scan tests for EXPIRED, REVOKED, status precedence, recall hold, hash-only lookup, firm-scoped lookup and malformed tokens (`publicBatchVerification.test.js`, 12 tests).
- [x] Safety fix: the public scan now also treats an active `recallHold` on the batch as RECALLED. Previously it relied only on a Recall document matching the batch number, so a recall hold without a matching document could still verify.
- [ ] QR not yet done: a concurrent-issuance test, a BMR print/export render test, an end-to-end rehearsal across all ten lifecycle steps, and the physical label inspection and device scan rehearsal in staging (documented in docs/archive/BATCH_QR_TRACEABILITY.md, not yet performed).

## AI analytics audit (2026-12-10, branch project/phase-4-search-security)
- [x] Reviewed `POST /api/analytics/ask`: prompt validated (1-300 chars); profit, margin and GST questions refused (HTTP 422, METRIC_NOT_GOVERNED); finalized sales are grouped by month and currency and never summed across currencies; customer names, batch numbers, product names and warehouse labels stay in the CRM and only an aggregate summary is sent to the external model; the prompt tells the model to treat the question as a question; queries are tenant-scoped through the tenant plugin.
- [x] Fixed: the permission helper used inside `/ask` and `/query` resolved the role from `user.role`, while the route middleware uses `firmRole || role` and a `*` wildcard. It now uses the same `getRolePermissions` and `hasPermission`, so the in-handler check cannot disagree with `authorize()`. Added tests for firm-role resolution and the wildcard role.
- [x] Fixed: `/ask` returned the raw internal error message on failure; it now returns a generic error with code `ANALYTICS_ASK_FAILED`.
- [ ] Not yet verified: keyword routing in `/ask` is substring-based (for example a question mentioning "sale" is treated as financial before customer or inventory); there is no per-user rate limit specific to the external model call; `/ai-insights`, `/demand-forecasting` (rolling-origin backtest windows), `/material-requirements-plan`, `/custom-reports` and the scheduled digest jobs have not been audited in this pass; prompt-injection testing against the live model and staging forecast backtesting have not been performed.

## Security and reliability audit (2026-12-10, branch project/phase-4-search-security)
Method: targeted code review and pattern scans over `server/` (authentication coverage of every `/api` mount, per-route guards in `/api/system`, error-message exposure, mass assignment, unescaped regular expressions, tenant plugin and idempotency middleware), plus re-verification of the earlier discrepancy list against this branch. CodeQL, dependency audit and secret scan run in CI and passed on every pushed commit of this branch; they are not a substitute for the review items below.

Fixed in this branch:
- [x] Customer portal catalog (`GET /api/portal/catalog`): the search text went unescaped and unbounded into three `$regex` clauses (regex injection and catastrophic backtracking by an external customer). It is now type-checked, limited to 100 characters and escaped. The same file counted unreleased lots as available stock; availability now applies the same `marketReleased` gate the order service enforces. Tests: `portalCatalogSearch.test.js`.
- [x] Batch routes, audit trail (earlier finding A1, confirmed still present): the controlled correction of a released batch wrote an audit record without the required `description`, so the route failed with a 500 and the correction feature was unusable; the dual e-signature route wrote invalid fields (`module`, `user`) and swallowed the error, so no signature ever produced an audit record. Both now write valid records. The correction writes its audit record first and is not applied if that fails. The e-signature response carries `auditRecorded` so a failed audit write is visible. Tests: `bmrEsignAndCorrectionAudit.test.js`.
- [x] Dual e-signature hardening (part of A3): a QA signature now requires the `manufacturing:verify` permission (the signer role is still chosen in the request body, so it can no longer be claimed without the permission), and cancelled, rejected or released batches cannot be signed.
- [x] AI analytics permission helper aligned with `authorize()` and error text no longer returned (see the AI analytics section).
- [x] Public batch QR scan fails closed on an active recall hold (see the QR section).

Verified acceptable (no change):
- Every `/api` mount without a mount-level JWT guard is intentionally public (public tenant routes, auth, HMAC-verified webhooks, batch/pack verification, customer portal with its own authenticator) or authenticates per route (`/api/system`: every route has `authenticateToken` and a permission). A global rate limiter and a stricter auth limiter are installed.
- `POST /api/system/reset-db` has been retired: the route and its schema are deleted, so it answers 404 in every environment. Development resets run as `npm run reset:dev`, which refuses production and non-loopback hosts. HTTP backup and restore are disabled (HTTP 410).
- The tenant plugin scopes find/update/delete/count/aggregate/bulkWrite queries and rejects changes to tenant ownership; it still does nothing when no tenant context exists (earlier finding A11, unchanged: background jobs must set a firm context explicitly).
- Request bodies reaching `create(req.body)` on MR leave are stripped by the Zod validator first.

Still open (not fixed in this pass):
- [ ] About 230 handlers return `err.message` in 5xx responses, which can expose internal detail (database errors, file paths). A central error responder exists (`sendInternalError`) but is not used everywhere. Needs a mechanical sweep with tests; not done here to avoid a large unreviewed change.
- [ ] Remaining earlier findings not re-verified or not fixed: A2 (stage verification gate skipped when `status` is omitted), the rest of A3 (QA signature sets stage state and a verifier without a performer), A4 (non-atomic batch completion), A5, A6, A7, A8, A9 (needs a business decision on QC-failure stock hold), A10 (transaction helper silently runs without a transaction on standalone MongoDB), A12 (idempotency is optional outside production on money and stock creators), A13 (default RBAC cannot satisfy the four-eye gates). Several are product or quality decisions.
- [ ] `PharmacopoeiaEntry.create(req.body)` and `Product.create(req.body)` accept unvalidated bodies (schema strict mode drops unknown fields, but values are not validated).
- [ ] No penetration test, no staging DAST, no dependency-license review, and no backup/restore drill were performed.

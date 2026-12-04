# Project Improvement Roadmap

This roadmap is the implementation backlog for Shekhar Bandhu CRM. Work is delivered incrementally, with each phase reviewed and tested before moving on. Existing features are not assumed to be broken merely because they appear in this list; each item must be audited before changing it.

## Delivery rules
- Work only on `project/complete-improvement-roadmap` until explicitly directed otherwise.
- Do not merge to `main` without explicit approval.
- Preserve existing business rules, permissions, data contracts, and responsive behavior.
- Prefer shared components and services over duplicated implementations.
- For each change: inspect current behavior, implement a focused change, test affected workflows, run available checks, and document any validation gaps.
- Treat security, accounting, inventory, batch traceability, and compliance controls as high-risk areas requiring regression tests.

## Phase 1 — Stability and defect baseline
- [x] Run frontend TypeScript check and production web build; record and fix failures. Evidence: passed in CI on push and pull-request runs for commit 486dc94 (job `Frontend typecheck and web build`); no failures outstanding.
- [x] Run backend Jest suite and lint; record and fix failures. Evidence: passed in CI on push and pull-request runs for commit 486dc94 (job `Backend lint and tests`); no failures outstanding. Local sandbox cannot run MongoDB-backed suites, so CI is the source of truth for those.
- [ ] Audit browser and server errors, loading/error/empty states, and API failure handling.
- [ ] Verify CRUD, search, filters, pagination, sorting, duplicate-submit protection, and destructive-action confirmation.
- [ ] Audit validation, referential integrity, idempotency, and data consistency for critical workflows.
- [ ] Add regression tests for confirmed defects.

## Phase 2 — UI/UX design system

Progress (2026-12-04): The existing shared theme tokens and workspace primitives are being reused rather than introducing parallel styling systems. Shared workspace tabs now expose tab-list semantics and accessible labels, including route-group and dashboard-section labels; shared workspace buttons and sidebar navigation items and global-search controls/results expose button roles, readable labels, and selected state. Workspace tabs expose individual accessible names and selected state; breadcrumbs and empty-state actions expose accessible roles/names, and loading states expose a labelled busy progress indicator. Regression tests cover these shared semantics. Workspace loading failures are now announced as accessible alerts, with a focused regression assertion. The MR analytics date-window controls expose accessible names and selected state. The monthly-sales financial-year selector and its options now expose button roles, expanded/selected state, labels, and a usage hint, with regression assertions. Recent-page history is cleared on sign-out so a subsequent user session cannot inherit the previous user's navigation history; a regression assertion covers the logout reset. The Products route now uses the same `product:view` permission as global search and dashboard product data. The earlier UI work also consolidated workspace tabs on the inventory, sales, CRM, and GST workspaces. A static pattern audit covered all 62 TypeScript/TSX files under `admin-crm/app` for shared primitives, responsive table/scroll patterns, loading/error handling, and native dialogs. Native `Modal` instances now have Android back-dismiss handlers (including manufacturing, campaign, profile MFA, and global loading dialogs); the app-wide regression test enforces this. Manufacturing close controls now expose accessible button labels; GST, QC, orders, payments, quotations, and pipeline load failures announce alert roles. Shared pressable controls now show a high-contrast visible focus border on keyboard focus while preserving consumer focus callbacks; page-header breadcrumbs distinguish navigable links from the current text crumb and expose accessible names. Automated tests cover these behaviors. The semantic light-warning/info and dark-primary/danger colors, plus the light muted-text token, were adjusted to meet a 4.5:1 WCAG AA text-contrast baseline. Automated contrast tests now cover semantic colors and primary/secondary/muted text in both themes. A route-wide static pattern audit covered all 62 TypeScript/TSX files under `admin-crm/app`; it is not a substitute for manual device and assistive-technology verification. The global header's dashboard-brand and profile navigation controls now expose explicit button roles and accessible names, with regression coverage in `workspaceAccessibility.test.cjs`. The shared PageHeader back controls, breadcrumbs, workspace tabs, and empty-state actions now provide minimum 44-point touch targets; focused regression tests cover the sizing. This improves touch usability but does not replace manual device testing. This is a source-level and automated regression audit: PageHeader narrow-screen stacking and wrapping are covered by source assertions, as are shared keyboard focus callbacks/indicators. Actual laptop/tablet/mobile visual checks, complete end-to-end focus-order/keyboard traversal, and remaining duplicated form/table patterns still require verification; this phase is not complete.
- [ ] Audit every route against shared page, header, toolbar, table, form, dialog, status, loading, and empty-state components.
- [ ] Standardize spacing, typography, color tokens, surfaces, controls, badges, and modal/drawer behavior.
- [ ] Improve responsive behavior for laptop, tablet, and mobile widths.
- [ ] Remove duplicated UI patterns and consolidate shared components without changing business logic.
- [ ] Ensure accessible labels, focus states, keyboard operation, and readable contrast.

## Phase 3 — Dashboard and navigation

Progress (2026-12-04): The canonical route registry continues to drive grouped sidebar navigation and workspace tabs. The sidebar now tracks up to five recent pages for the current session and filters them by the user's route permissions. The canonical route registry now aligns customer, vendor, order, quotation, contact, and payment route visibility with their backend view permissions, so grouped navigation and global-search destinations respect the same access rules. Dashboard analytics tabs and data requests are permission-aware; customer, vendor, invoice, challan, product, and inventory requests are skipped when the corresponding view permission is absent, and financial tiles are restricted to permitted report viewers. Initial and deferred dashboard loads have retry/error states. Website sales/order metrics now exclude drafts and cancellations and distinguish delivered orders; invoice-derived stock value is explicitly labelled as an estimate. Dashboard website-sales aggregation now excludes drafts/cancellations and scopes active/delivered order counts to website orders, with regression assertions. MR analytics date-window calculation is centralized and the Last Month range now includes the full final calendar day; frontend regression tests cover month/quarter boundaries, navigation-registry permission/group integrity, group defaults/ownership, and unique route/deep-link metadata. Dashboard business-pulse metrics now provide accessible drill-downs to orders, CRM enquiries, reports, and inventory, with destination controls gated by the matching view permission; regression tests cover the destinations and MR date-window selected-state semantics. Dashboard API regression coverage now asserts the exact CRM-stage aggregation and website-order filters, plus the product-query count contract, rather than only checking that aggregation methods were invoked. Dashboard COGS estimation now resolves each sale line's latest finalized purchase rate on or before that sale invoice date, preventing future purchases from repricing historical sales; tests cover out-of-order invoices, future/draft purchase exclusion, same-day invoice-date ties resolved by creation time, packing quantities, populated product references, and createdAt fallback. The overview now offers This Month, Last Month, and This Quarter filters for finalized sales revenue, estimated invoice margin, customer collections, and vendor payments; the selected period is announced accessibly and applies to finalized customer/vendor credit/debit-note adjustments. A payment-summary endpoint aggregates active payments within the selected date range and enforces the existing cash-access restriction server-side. Current receivables/payables remain current-state ledger balances and are not presented as period-filtered values; the stock-value metric remains an all-time invoice-derived proxy, not a current stock-ledger valuation. The dashboard now labels gross profit as an estimate because its COGS basis is invoice-derived rather than a reconciled stock ledger. Overlapping dashboard refreshes are sequence-guarded so late responses from older requests cannot overwrite newer results; regression assertions cover the guard and unmount invalidation. Dashboard receivables/payables now sum the schema-backed `regularBalance` and `cashBalance` fields instead of the nonexistent `pakkaBalance`; the Customer and Vendor schemas and invoice/payment posting services confirm those maintained fields. The Payables tile is permission-gated and drills into the vendor workspace. Finalized revenue now uses taxable `baseAmount` where present (legacy fallback to `amount`), excluding drafts. The sale-invoice list endpoint now honors `mode=all` instead of silently forcing `regular`, so dashboard revenue/COGS requests include cash and other sale modes while the invoice workspace can still request a specific mode; a focused backend regression test covers this contract. Purchase-rate lookup normalizes populated and unpopulated product references, and estimates are hidden when invoice permission is absent. The invoice-margin and purchase-cost figures remain explicitly estimates; both now display their calculation limitations directly under the metrics, including that stock-ledger adjustments and production consumption are excluded from the purchase-cost proxy. Finalized credit/debit-note adjustments now use taxable base with nullish fallback, so a legitimate zero base is not replaced by a tax-inclusive total; tests cover zero values, draft exclusion, and party/note type. Regression tests cover ledger balances, taxable revenue, all-mode sale invoice retrieval, populated references, estimate permission gating, and existing date boundaries/drill-downs. A read-only, date-scoped payment-allocation reconciliation endpoint compares active payment allocations with invoice-side payment references, checks unallocated balances, applies the existing cash-access restriction, and returns aggregate discrepancy codes without party/invoice details. Unit and API regression tests cover matched evidence, over-allocation, missing/mismatched links, reversed payments, legacy allocation fields, invalid date ranges, and cash scoping. A second read-only credit/debit-note integrity endpoint now checks finalized/cancelled note totals, party existence/type, and linked finalized invoice ownership, returning discrepancy codes only; unit and API tests cover valid customer/vendor notes, missing parties/invoices, invalid totals, type-scoped party identity, and response privacy. The inventory reconciliation utility now checks the union of stored raw-material lots and ledger lots, so it detects both stock lots with no ledger history and orphan ledger rows; regression tests cover missing-ledger, ledger-only, and matched lots. The dashboard finished-goods expiry alert panel now supports 30-, 60-, and 90-day windows, reloads the selected range, and announces the selected option accessibly; regression coverage checks the API parameter and selection semantics. These note checks validate note references and arithmetic but do not prove party running balances against all invoice/payment/adjustment history. Full reconciliation against credit/debit-note party ledgers, production consumption; date filters for receivables/stock/expiry/production/QC/dispatch/product/team summaries; and full role-by-role drill-down verification remain open. The payment reconciliation endpoint does not modify balances and is not a substitute for live tenant-level accounting sign-off; this phase is not complete.
- [ ] Review dashboard metrics for correctness against source records and reports.
- [ ] Improve date filters, revenue/sales/collections, receivables, stock/expiry, production/QC, dispatch, product and team summaries.
- [ ] Add useful drill-downs and role-appropriate quick actions.
- [ ] Review sidebar grouping, global search, active states, recent pages, and role-aware navigation.

## Phase 4 — Product, inventory, manufacturing, and compliance

Progress (2026-12-04): Raw-material cleaning/pre-processing now validates cleaned quantity against current and reserved stock, updates the lot and writes the corresponding negative adjustment ledger movement within one database transaction. A regression suite covers quantity boundaries, reservation protection, and transactional ledger posting. Broader product, inventory, batch, QA/QC, and GMP/AYUSH route audits remain in progress; this phase is not complete.
- [ ] Products: simplify product forms, ingredient selection, units, recipes/BOM, variants, SKU/barcode, documents, and product history.
- [ ] Inventory: clarify available/reserved/quarantined stock, warehouse/batch views, stock ledger, transfers, stocktakes, reconciliation, reorder and expiry alerts.
- [ ] Manufacturing: improve planning, material allocation, actual-vs-planned consumption, batch progress, yield/wastage, BMR, traceability, and costing.
- [ ] QA/QC: verify specification-driven checks, dual approvals/signatures, CoA generation, and release gates.
- [ ] GMP/AYUSH: improve equipment calibration, deviations/CAPA, vendor qualification, stability, recall, retention samples, audits, and pharmacopoeia validation.
- [ ] Add regression coverage for stock, batch, and compliance invariants.

## Phase 5 — Sales and CRM
- [ ] Customers/vendors: improve profiles, activity timeline, ledger, credit terms/limits, pricing, and transaction history.
- [ ] Sales: improve quotation-to-order, fulfilment, challan, invoicing, returns, credit/debit notes, discounts, schemes, and document sharing.
- [ ] CRM: improve lead assignment, pipeline, follow-ups, activity logging, tasks, reminders, and conversion.
- [ ] Doctors/MRs: improve territory/visit planning, daily logs, sample bag and OTP issuance, returns/conversions, expenses, targets, and incentives.

## Phase 6 — Finance and reporting
- [ ] Improve payment capture/allocation, receivables ageing, customer/vendor ledgers, bank reconciliation, expenses, and recurring invoices.
- [ ] Verify GST, TDS/TCS, e-way bill, and accounting exports against applicable business rules.
- [ ] Standardize report filters, drill-downs, exports, print layouts, and scheduled delivery.
- [ ] Reconcile report totals with source invoices, payments, and stock ledgers.

## Phase 7 — Automation, integrations, and intelligence
- [ ] Review low-stock, expiry, overdue-payment, lead-follow-up, approval, and production notifications.
- [ ] Review WhatsApp, email, payment gateway, Tally, customer portal, courier, and public API integrations.
- [ ] Improve AI insights and forecasts with source attribution, sensible confidence indicators, and human approval for consequential actions.
- [ ] Add monitoring and actionable failure reporting for background jobs and integrations.

## Phase 8 — Security, performance, and maintainability
- [ ] Audit backend authorization, firm/tenant isolation, sessions, MFA, sensitive data, uploads, rate limits, and audit coverage.
- [ ] Review backups, restore drills, migrations, deployment preflight, and rollback procedures.
- [ ] Optimize slow APIs, database indexes, large lists, dashboard loading, images, bundle size, and socket usage.
- [ ] Consolidate API utilities, validation, error handling, and duplicated business logic.
- [ ] Expand frontend, backend integration, and end-to-end coverage for critical user journeys.
- [ ] Document APIs, operational procedures, and release checks.

## Suggested execution order
1. Stability baseline and confirmed defects.
2. Shared UI system and responsive page audit.
3. Dashboard and navigation.
4. Products and inventory.
5. Manufacturing and compliance.
6. Sales and CRM.
7. Finance and reporting.
8. Automation and integrations.
9. Security, performance, and release hardening.

## Completion criteria
A task is complete only when its behavior is implemented, permissions and responsive states are checked, relevant automated tests pass (or a test gap is documented), and no unrelated business behavior is regressed.

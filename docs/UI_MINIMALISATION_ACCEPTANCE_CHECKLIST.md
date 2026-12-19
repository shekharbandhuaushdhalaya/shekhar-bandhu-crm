# UI Minimalisation Acceptance Checklist

This checklist is the acceptance record for `project/ui-minimalisation`. Check an item only when implementation and evidence exist.

## Governance and baseline
- [x] Branch `project/ui-minimalisation` is isolated from the Phase 4 delivery branch.
- [x] Initial audit completed for `docs/UI_STANDARDS.md`, `AppTextInput`, `FormField`, `WorkspaceButton` and the UI-conformance rules. Full component/screen inventory remains open.
- [x] Route-level screen inventory records navigation area, risk, rollout priority and migration status in `docs/archive/UI_MINIMALISATION_SCREEN_INVENTORY.md` (screen-by-screen visual inspection remains open).
- [x] UI-conformance baseline has not been expanded to hide new deviations; exact-head frontend test passed on the previous verified commit. Re-run on final head.
- [ ] `project.md` and this checklist are updated after each implementation batch.

## Shared design system
- [ ] Theme tokens cover backgrounds, surfaces, borders, text, semantic states and focus.
- [ ] Typography and spacing scales are consistently used.
- [ ] Shared buttons, inputs, form fields, tabs, tables, dialogs, status pills and toasts are used.
- [x] Product Query status/convert actions use shared WorkspaceButton variants; failure feedback uses the existing toast provider.
- [x] MetricTile surfaces use a quieter theme surface with no decorative border; content, values, drilldowns and loading state are unchanged.
- [x] Shared primary actions are adopted in ListToolbar, EmptyState, dashboard recovery actions and Pack Serialisation actions.
- [ ] Loading, empty, error and retry states are consistent across all routes (focused passes completed for Customers, Leads, Contacts, Medical Representatives, Campaigns, Purchase Requisitions, Orders, Quotations and Products).
- [x] EmptyState actions use the shared WorkspaceButton.
- [x] No new raw React Native TextInput is introduced in screens; use AppTextInput within FormField.

## Navigation and shell
- [x] Sidebar groups continue to use the canonical route registry; redundant WORKSPACE caption removed without changing destinations.
- [ ] Duplicate entries are removed only after route verification.
- [ ] Role-aware visibility remains correct for every role.
- [ ] Desktop, collapsed and mobile navigation remain usable.
- [ ] Active state, keyboard operation and accessible names are verified.

## Dashboard and workspaces
- [x] Dashboard recovery actions use the shared button primitive; primary KPIs remain permission-gated and retain existing drilldowns.
- [ ] Dashboard prioritises actionable information without losing data or drilldowns.
- [ ] KPI currency, permission and source-of-truth rules remain unchanged.
- [ ] Search, filters, toolbars, tables, row actions and pagination are consistent.
- [ ] Exact-record navigation, sorting, exports and refresh behaviour remain intact.

## Forms and critical workflows
- [ ] Forms use consistent labels, helper text, required markers and validation.
- [ ] Required fields and approval steps are not removed or silently deferred.
- [ ] Destructive actions retain confirmation and audit semantics.
- [ ] Manufacturing, BMR, QC/QA, release, QR, recall, inventory and finance workflows pass regression tests.
- [ ] Authentication, RBAC, tenant isolation and maker-checker boundaries are unchanged.

## Accessibility, responsive behaviour and performance
- [ ] Contrast, focus, keyboard navigation and screen-reader semantics are verified.
- [x] Product Query image preview trigger, close action and full-size image have accessible labels.
- [x] Pack Serialisation QR images expose descriptive accessible labels.
- [ ] Desktop, tablet and mobile layouts are checked.
- [ ] Touch targets and overflow behaviour are checked on supported devices. Shared 44px sizing and focused Sales/Invoice controls are implemented; device review remains open.
- [ ] No material regression in render performance or request volume is introduced.

## Verification and acceptance
- [ ] Focused UI tests pass.
- [ ] UI-conformance test passes and fixed deviations are removed from the baseline.
- [x] Frontend typecheck and unit tests passed on commit `3e2c6acb0fb550702e3dda2f6ab0ba8225b9e5aa`; rerun on final head.
- [x] Production web build passed on commit `3e2c6acb0fb550702e3dda2f6ab0ba8225b9e5aa`; rerun on final head.
- [ ] Relevant backend tests pass when workflows are affected.
- [x] CodeQL and dependency/secret security workflows passed on commit `3e2c6acb0fb550702e3dda2f6ab0ba8225b9e5aa`; rerun on final head.
- [ ] Staging and role-based business acceptance are recorded separately from CI.
- [ ] No merge to `main` occurs without explicit user approval.

### Leads workspace state migration — 2026-12-09
- [x] Leads pipeline uses shared loading, first-load error/retry and empty/no-search-results states.
- [x] Empty-state lead creation remains gated by `contact:create`; populated-list retry uses `WorkspaceButton`.
- [ ] Verify keyboard/screen-reader behaviour and responsive pipeline layout on desktop, tablet and mobile.
- [ ] Run exact-head UI-conformance, frontend tests/typecheck/build and required backend/security workflows.

### Sales list state consistency — 2026-12-09
- [x] Orders retry action uses `WorkspaceButton`; existing table loading, refresh, pagination and status filters are retained.
- [x] Quotations retry action uses `WorkspaceButton`; empty search results are distinct and clearable; create action remains permission-gated.
- [ ] Verify screen-reader announcements and responsive list layouts on desktop, tablet and mobile.
- [ ] Run exact-head UI-conformance, frontend tests/typecheck/build and required backend/security workflows.

### Product catalogue empty state — 2026-12-09
- [x] Product catalogue differentiates no search matches from an empty result set.
- [x] Create action in the empty state respects `product:create`; search can be cleared directly.
- [ ] Verify responsive layout and accessibility; run exact-head UI-conformance and full CI.


### Orders, quotations and product catalogue — 2026-12-09
- [x] Orders retry action uses WorkspaceButton without changing table, refresh, pagination or filter behaviour.
- [x] Quotations retry action uses WorkspaceButton; empty search results are distinct and clearable; create action remains permission-gated.
- [x] Product catalogue distinguishes no search matches from an empty catalogue; create action remains permission-gated.
- [ ] Run focused screen tests, UI-conformance, frontend typecheck/unit tests and production web build on the final branch head.
- [ ] Complete desktop/tablet/mobile and keyboard/screen-reader review.


### Contacts and vendor empty-state permission review — 2026-12-09
- [x] Contacts use shared error/retry and empty/no-match states; create remains gated by `contact:create`.
- [x] Vendor empty-state creation is gated by `vendor:create`; clearing search does not require create permission.
- [ ] Verify vendor/contacts screens with role-specific accounts and desktop/tablet/mobile layouts.
- [ ] Run UI-conformance, frontend typecheck/unit tests/web build and exact-head CI.


### Purchase requisitions — 2026-12-09
- [x] First-load errors with no data use shared WorkspaceError and retry; populated lists retain visible data with an inline alert.
- [x] Existing status filters, pagination, create/submit/review permissions and quotation comparison flows are preserved.
- [ ] Verify role-specific access and responsive/accessibility behaviour; run focused tests and exact-head CI.


### Campaigns — 2026-12-09
- [x] First-load failures with no campaign data use shared WorkspaceError and retry; errors with existing campaign data remain inline.
- [x] Existing filters, pagination, social feed, publishing and campaign lifecycle actions are retained.
- [ ] Verify campaign role permissions, responsive layouts and assistive-technology behaviour; run focused tests and exact-head CI.


### Sales CRM — complaints, samples and targets — 2026-12-09
- [x] Replaced toast-only resource load failures with persistent, resource-specific error state.
- [x] Empty first-load failures expose shared WorkspaceError retry; successful resource loads clear their own errors.
- [x] Existing list data is retained on failed refresh; complaint/sample pagination, filters, target and commission business logic are unchanged.
- [ ] Verify permissions and responsive/accessibility behaviour across the three tabs.
- [ ] Run focused Sales CRM tests, UI-conformance, frontend typecheck/build and exact-head CI.


### Doctor directory — 2026-12-09
- [x] Directory load failures use shared WorkspaceError and retry without discarding already loaded records.
- [x] Empty directory and no-match search/category results are distinguished; filters can be cleared.
- [x] Doctor classification, event, nomination, approval and permission workflows were not intentionally changed.
- [ ] Review the remaining doctor workspace tabs and verify role-specific access, responsive layout and accessibility.
- [ ] Run doctor directory regression tests, UI-conformance, frontend typecheck/build and exact-head CI.


### Doctor workspace tabs — 2026-12-09
- [x] Classification, events, approval inbox and personal nominations retain tab-specific load errors and expose shared retry actions.
- [x] Successful reload clears the matching tab error; failed refresh does not discard already loaded records.
- [x] Approval decisions, duplicate resolution, nomination resubmission and permission gates remain unchanged.
- [ ] Run doctor workspace regression tests, UI conformance, frontend typecheck/build and exact-head CI.
- [ ] Verify admin/MR role visibility, responsive layouts and keyboard/screen-reader behaviour.


### Medical Representatives — field operations — 2026-12-09
- [x] Attendance, visits, expenses and portfolio assignments expose persistent resource-specific error and retry states.
- [x] Failed refreshes retain already loaded field activity and portfolio records.
- [x] Dashboard and administrator hierarchy initial-load failures provide retry feedback.
- [x] GPS, visit/sample, expense approval/reversal, transfer audit and hierarchy business rules remain unchanged.
- [ ] Run MR attendance/visit/expense/portfolio/dashboard/hierarchy regression tests, UI conformance, frontend typecheck/build and exact-head CI.
- [ ] Verify MR/admin permission variants, responsive layouts and keyboard/screen-reader behaviour.


### Procurement and inventory integrity — 2026-12-09
- [x] Purchase Orders list failures use shared retry UI; a failed request is not shown as an empty result.
- [x] Inventory reconciliation and recent-movement failures expose shared retry feedback.
- [x] A failed reconciliation refresh does not misrepresent stale variance data as a successful clean report.
- [x] No stock repair, ledger mutation, PO status change or procurement business rule was added.
- [ ] Verify purchase-order detail error/retry, inventory reconciliation tests, UI conformance, frontend typecheck/build and exact-head CI.


### Goods Received Notes — 2026-12-09
- [x] Dedicated shared retry UI for GRN list/pagination load failures.
- [x] Failed list loads do not display a misleading no-GRNs empty state.
- [x] List-load errors are separate from detail, verification and supplier-return action errors.
- [x] Existing GRN verification, rejection, supplier-return and COA review logic remains unchanged.
- [ ] Verify GRN detail retry semantics, workflow regression tests, UI conformance, typecheck/build and exact-head CI.


### Main Inventory workspace — 2026-12-09
- [x] Main stock-list and inventory pagination failures expose persistent shared retry feedback.
- [x] Dead-stock and stock-transfer load/pagination errors are tracked separately from the main stock list.
- [x] Failed dead-stock/transfer loads preserve prior records and suppress misleading empty-result states.
- [x] Existing stock adjustment, transfer, ledger, costing/valuation and mutation workflows were not intentionally changed.
- [ ] Run inventory/transfer/dead-stock regression tests, UI conformance, frontend typecheck/build and exact-head CI.
- [ ] Verify role variants, responsive layouts and keyboard/screen-reader behaviour.


### Dispatches and movement archive — 2026-12-09
- [x] Dispatch pagination/refresh errors remain visible without hiding already loaded dispatch records.
- [x] Failed dispatch loads do not show a misleading no-dispatch empty state.
- [x] Historical movement archive retains loaded rows on refresh failure and suppresses its empty state during errors.
- [x] Dispatch lifecycle and the archive's read-only behaviour were not intentionally changed.
- [ ] Run dispatch/archive regression tests, UI conformance, frontend typecheck/build and exact-head CI.


### Incoming QC — 2026-12-09
- [x] Initial list errors use shared retry feedback.
- [x] Quarantine-lot and eligible-entry pagination errors are tracked independently with section-level retry actions.
- [x] Previously loaded records remain visible after pagination failures; false empty states are suppressed after initial-load failure.
- [x] QC specification, inspection, independent disposition, eligibility and permission workflows were not intentionally changed.
- [ ] Run incoming-QC regression tests, UI conformance, frontend typecheck/build and exact-head CI.


### Purchase Orders — 2026-12-09
- [x] Existing list rows remain visible while search/refresh requests are loading.
- [x] List and detail errors are independent; detail retry stays within the selected purchase-order modal.
- [x] Failed refresh preserves last successful list; successful refresh clears list error.
- [x] Read-only purchase-order behaviour and procurement business rules were not intentionally changed.
- [ ] Run purchase-order regression tests, UI conformance, frontend typecheck/build and exact-head CI.


### Purchase Requisitions — 2026-12-09
- [x] Existing requisition rows remain visible during refresh when records are already loaded.
- [x] Failed list requests suppress the misleading empty state and retain retry feedback.
- [x] Creation, submission, approval/rejection and supplier quotation review rules were not intentionally changed.
- [ ] Run requisition regression tests, UI conformance, frontend typecheck/build and exact-head CI.


### Manufacturing workspace — 2026-12-09
- [x] Dataset load errors are independently tracked and retryable within the active manufacturing tab.
- [x] Batch and raw-material pagination failures remain visible with retry actions and preserve loaded rows.
- [x] Successful dataset reloads clear their own error without invalidating unrelated datasets.
- [x] No intentional changes to BMR, batch lifecycle, production planning, QC sign-off, CoA, traceability, stock consumption or GMP controls.
- [ ] Run manufacturing regression tests, UI conformance, frontend typecheck/build and exact-head CI.


---

## Modern UI transformation programme — 2026-12-09

### Batch 1 — Foundation and global shell
- [x] Refresh shared light/dark palettes to a neutral modern enterprise surface system while retaining brand accent and semantic status colours.
- [x] Standardise shared radius tokens.
- [x] Tighten sidebar vertical rhythm without removing navigation entries or changing permission filtering.
- [x] Reduce page-header and list-toolbar excess spacing.
- [x] Align workspace navigation and shared panel/metric surfaces to the modern palette.
- [ ] Verify theme rendering in light/dark mode, desktop/tablet/mobile shell, keyboard/focus and UI conformance.
- [ ] Run frontend typecheck, tests, production build and exact-head CI.

### Batch 2 — Dashboard and overview
- [x] Increase dashboard content width for desktop while retaining responsive width behaviour.
- [x] Reduce excessive vertical spacing and standardise analytics chart surfaces.
- [x] Give quick actions a clear, contained workspace surface.
- [x] Preserve KPI data, financial date ranges, chart periods, drilldowns and permission checks.
- [ ] Verify dashboard date ranges, role-specific metric visibility, financial summaries, manufacturing/MR/marketing tabs and refresh behaviour.
- [ ] Run dashboard regression tests, UI conformance, frontend typecheck/build and exact-head CI.

### Remaining programme batches
- [ ] CRM and commercial workspaces.
- [ ] Inventory, warehouse and procurement.
- [ ] Manufacturing and GMP.
- [ ] Finance and compliance.
- [ ] Administration and support.
- [ ] Cross-module accessibility, responsive, performance and final regression.


### Batch 3 — CRM and commercial workspaces
- [x] Sales workspace desktop content width and content spacing aligned with the modern shared canvas.
- [x] Leads board cards and summary spacing refined without changing pipeline stage transitions.
- [x] Contacts workspace canvas/search spacing aligned with the shared design system.
- [x] Doctor workspace header/control spacing tightened.
- [x] Campaign statistics and campaign cards use consistent modern surfaces.
- [x] Orders and quotations retain their existing table, search, detail and action behaviour; shared theme/radius changes apply consistently.
- [ ] Verify role-specific actions, filters, pagination, search, sales calculations, campaign lifecycle and doctor/lead workflows.
- [ ] Run focused CRM regression tests, UI conformance, frontend typecheck/build and exact-head CI.


### Batch 4 — Inventory, warehouse and procurement
- [x] Main Inventory workspace content canvas widened and header/summary/control surfaces compacted.
- [x] Dispatch workspace uses the shared content width and modern bordered card surfaces.
- [x] Stock movement archive search/table spacing aligned with the modern layout.
- [x] Inventory reconciliation content spacing tightened.
- [x] GRN list/detail cards and toolbar spacing aligned with shared surfaces.
- [x] Purchase Orders and Purchase Requisitions list spacing/card surfaces aligned.
- [x] No intentional changes to inventory mutations, stock transfers, dispatch lifecycle, GRN verification/returns, PO approvals/receipts or requisition approval logic.
- [ ] Verify stock adjustments, lot/warehouse filters, transfer/dispatch workflows, GRN QC/COA, PO/PR approvals and role variants.
- [ ] Run inventory/procurement regression tests, UI conformance, frontend typecheck/build and exact-head CI.


### Batch 5 — Manufacturing and GMP visual foundation
- [x] Manufacturing shared workspace cards use consistent bordered modern surfaces and compact spacing.
- [x] Manufacturing primary/outline controls and batch lifecycle actions retain accessible minimum touch height.
- [x] Manufacturing modal inputs/select wrappers retain a minimum 44px control height.
- [x] MRP plan cards and action controls aligned with the shared surface/touch-target system.
- [x] No intentional changes to batch lifecycle, production scheduling, MRP calculations, material consumption, BMR, CoA, QC sign-off, genealogy, QR traceability or GMP controls.
- [ ] Verify BMR/CoA print output, batch transitions, production plan creation, material reconciliation, QC sign-off and genealogy on representative roles/devices.
- [ ] Run focused manufacturing/QC tests, UI conformance, frontend typecheck/build and exact-head CI.


### Batch 6 — Finance and compliance visual pass
- [x] Payments search/filter/stat surfaces use the modern shared radius and bordered surfaces; action targets retain a usable touch height.
- [x] Receivables/payables ageing cards and refresh action aligned with the modern surface/touch-target system.
- [x] GST returns tabs and summary metric cards aligned with shared surfaces and minimum touch height.
- [x] Credit-note summary and record cards use consistent modern surfaces; actions retain minimum touch height.
- [x] Compliance workspace cards/actions/detail surfaces and approval queue spacing aligned with the shared design system.
- [x] Audit and Reports page header spacing tightened.
- [x] No intentional changes to financial calculations, payment allocation/reconciliation, GST filing/evidence, credit-note approval, compliance lifecycle, approval sequencing or audit records.
- [ ] Verify financial totals, payment matching, GST returns/evidence, credit-note approval, compliance workflows, audit visibility and role variants.
- [ ] Run finance/compliance regression tests, UI conformance, frontend typecheck/build and exact-head CI.


### Batch 7 — Administration and support
- [x] RBAC user/role cards and role-selection controls aligned with modern surfaces and accessible touch heights; permission logic retained.
- [x] Profile settings cards and content spacing aligned with shared surfaces.
- [x] More-navigation content spacing tightened without changing route visibility.
- [x] Queries tabs and search/header spacing aligned with shared navigation/touch-target rules.
- [x] AI analytics configuration controls and cards use consistent surface/touch-target styling.
- [x] Pricing header/action spacing and Sales Pipeline summary/deal card surfaces refined.
- [x] No intentional changes to RBAC grants, user activation, profile security, query triage, AI configuration/storage, pricing calculations or sales pipeline stages.
- [ ] Verify permission matrices, user role variants, profile security settings, query handling, AI settings, pricing and pipeline transitions.
- [ ] Run admin/support regression tests, UI conformance, frontend typecheck/build and exact-head CI.


### Batch 8 — Cross-module accessibility foundation
- [x] Shared input and standard control token heights raised to 44px; small-button token adjusted to 40px.
- [x] DataTable desktop rows and pagination controls now retain a 44px minimum target.
- [x] DataTable mobile cards and container use the modern shared radius.
- [ ] Complete keyboard/focus and screen-reader audit across all routes.
- [ ] Complete desktop/tablet/mobile visual regression, contrast review and overflow checks.
- [ ] Run UI conformance, frontend typecheck, frontend tests, production web build and exact-head CI.


### Batch 9 — Sales, field-day, intelligence and invoices — 2026-12-09
- [x] Sales Returns spacing and action/choice controls aligned with shared modern surfaces and 44px touch targets.
- [x] MR My Day selector and content spacing aligned with the shared system; responsive two-column layout retained.
- [x] Sales Intelligence input, list row and content spacing aligned with the shared system.
- [x] Sales and Purchase Invoice add, row-action, filter, status, mode and item-entry controls raised to 44px minimum targets where applicable.
- [x] No intentional changes to invoice calculations, GST, payment status, invoice lifecycle, returns processing, field-day assignment or intelligence calculations.
- [ ] Verify sales return posting/reversal, MR My Day assignments, invoice creation/editing, GST calculations, payment allocation and purchase invoice workflow with role variants.
- [ ] Verify invoice and returns layouts at desktop/tablet/mobile widths, including horizontal table overflow and keyboard/screen-reader operation.
- [ ] Rerun UI conformance, frontend typecheck/tests/build, backend tests and security workflows on the final head.


### Batch 10 — Manufacturing sub-workspace foundation — 2026-12-09
- [x] Manufacturing shared section headers and action rows wrap cleanly for narrower layouts.
- [x] Shared void/delete/remove/add-row actions use at least 44px touch targets.
- [x] Consumed-material detail surface aligned with modern bordered surfaces.
- [x] Raw Materials Ledger/Delete controls use 44px minimum touch targets.
- [x] No intentional changes to production, material, QC, QA, BMR, QR or traceability business logic.
- [ ] Validate manufacturing tabs at desktop/tablet/mobile widths and with keyboard/screen reader.
- [ ] Quality-owner review and focused regression for batch lifecycle, stage actions, raw-material allocation/consumption, BMR, QC sign-off, independent QA release, QR issuance and genealogy.
- [ ] Run exact-head frontend/backend tests, UI conformance, web build, security scans and CodeQL after the programme stabilises.


### Batch 11 — Manufacturing production and material controls — 2026-12-09
- [x] Production batch trace, stage, expand, document and lifecycle action hit areas enlarged without changing callbacks or workflow conditions.
- [x] Raw-material unit/status filters, clear-search, edit, ledger and delete controls aligned to 44px minimum targets.
- [x] Manufacturing section/action rows wrap at narrower widths.
- [x] No intentional changes to batch lifecycle, stage progression, QC/QA, stock consumption or material eligibility.
- [ ] Verify manufacturing action states with production, QA and inventory role accounts; confirm all guarded actions remain correctly enabled/disabled.
- [ ] Run focused manufacturing tests and final-head frontend/backend/security CI; complete responsive and keyboard/screen-reader review.


### Batch 12 — Public medicine verification — 2026-12-09
- [x] Batch verification presentation uses theme-aware shared surfaces, typography and status/error states; all existing verification fields retained.
- [x] Pack verification presentation uses shared spacing, typography, radii and neutral cards.
- [x] Token validation, API endpoints, cache policy, status semantics and statutory disclaimers were not intentionally changed.
- [ ] Verify valid, invalid, expired, revoked and non-verified token states and ensure no private/internal data is exposed.
- [ ] Verify public QR scan pages on mobile and desktop, including long medicine/manufacturer fields and narrow screens.
- [ ] Run public verification regression tests, typecheck/build, UI conformance and final-head CI.


### Batch 13 — Authentication accessibility — 2026-12-09
- [x] Password visibility toggle has an explicit accessible name and 44px minimum hit area.
- [x] Forgot-password and return-to-login links use 44px minimum hit areas.
- [x] Login, MFA, password-reset validation, session handling and responsive layout were not intentionally changed.
- [ ] Verify keyboard/screen-reader operation and desktop/mobile login layout.
- [ ] Run authentication, MFA and password-reset regression tests on the final head.


### Batch 14 — GMP material master and pharmacopoeia controls — 2026-12-09
- [x] Raw Material form option chips, presets, category/unit choices and close action aligned to 44px minimum targets.
- [x] Pharmacopoeia close, tabs, bulk import, filters, search clear, verify/import and monograph-reference controls aligned to 44px targets.
- [x] No intentional changes to material master data, Schedule E1, monograph verification or import business logic.
- [ ] Verify material create/edit, packaging/ingredient presets, Schedule E1, pharmacopoeia approval/import and master-data refresh with QA/procurement roles.
- [ ] Run focused GMP/master-data tests, frontend typecheck/build, UI conformance and final-head security/CI checks.


### Batch 15 — Product catalogue and forms — 2026-12-09
- [x] Product search/add/filter controls and row actions aligned to 44px minimum targets.
- [x] Product view/type selection/dropdown/edit/delete controls aligned to shared 44px sizing.
- [x] Existing larger form input sizing retained; full-screen product sheet remains a documented exception.
- [x] No intentional changes to SKU/variant, pricing/MRP/GST, packaging/BOM, stock/reorder, image, delete-permission or inventory-ledger behaviour.
- [ ] Verify product create/edit, variants, packaging/BOM, pricing and GST fields, role permissions and delete/ledger preservation.
- [ ] Verify product forms and details at desktop/tablet/mobile widths; run product regression, typecheck/build, UI conformance and final-head CI.


### Batch 16 — QC and BOM dialog controls — 2026-12-09
- [x] Finished-product QC specification, Pass/Fail, close/footer and submit controls aligned to 44px minimum targets.
- [x] Manufacturing completion/QC sign-off close and split-yield controls aligned to 44px; shared add/remove-row controls inherit the shared system.
- [x] BOM/recipe close, remove-row and active/default toggles aligned to 44px.
- [x] No intentional changes to specification selection, QC results, QA separation, market release, yield calculations, BOM stages/ingredients or activation rules.
- [ ] QA-owner verifies analyst/independent reviewer separation, failed-test retest, QC completion and market-release guards.
- [ ] Manufacturing regression verifies batch yield/split, BOM ingredient/stage edits, stock transfer and downstream inventory postings.
- [ ] Run focused QC/BOM tests, typecheck/build, UI conformance and final-head CI.


### Batch 17 — Manufacturing modal close controls — 2026-12-09
- [x] BMR Report, CoA, Launch Batch and Stock Trace close controls use 44px minimum hit areas.
- [x] Existing accessible close labels and callbacks retained.
- [x] No intentional changes to BMR generation/printing, CoA evidence, batch launch validation or stock genealogy.
- [ ] Verify all four dialogs on desktop/mobile and with keyboard/screen reader; run their focused workflow tests and final-head CI.


### Batch 18 — Remaining screen coverage and shared modal chrome — 2026-12-09
- [x] Production Scheduler BMR action aligned to 44px minimum.
- [x] Raw-material deletion Cancel/Delete actions aligned to 44px and footer wraps on narrow widths; stock-positive deletion block retained.
- [x] Product Add/Edit close, packaging-row remove and Back/Next/Save controls aligned to 44px.
- [x] Shared AppModal close controls/footer buttons aligned to 44px; footer groups wrap for narrow layouts.
- [x] Confirmed Manufacturing Units tab uses shared typography/cards/WorkspaceButton; Product Detail uses updated product action styles; public QR routes delegate to refreshed verification components.
- [ ] Verify AppModal and native Product Add/Edit modal on narrow mobile/tablet widths, including footer wrapping and keyboard interaction.
- [ ] Verify manufacturing unit create/edit, batch lifecycle evidence display, deletion stock guard, scheduler BMR access, product variant/packaging edits and public QR token states.
- [ ] Run full typecheck/build, backend Jest, UI conformance, CodeQL and security workflows on the latest commit.


## Exact-head automated verification — 2026-12-09

Verified against commit `8f8af1be7cdc4636a6caf008c937de971888942f`.

- [x] TypeScript check.
- [x] Frontend unit tests.
- [x] Production web export/build.
- [x] Backend ESLint.
- [x] Jest shard 1 of 3.
- [x] Jest shard 2 of 3.
- [x] Jest shard 3 of 3.
- [x] Admin frontend and backend dependency audits.
- [x] Gitleaks secret scan.
- [x] CodeQL analysis and zero-open-alert enforcement.

All jobs in the three exact-head GitHub Actions workflows completed successfully: Project quality checks (run 48337149161), Dependency and secret security checks (run 48337149345), and CodeQL security analysis (run 48337149158).

**Still pending and not implied by CI:** physical-device/browser responsive review, keyboard/focus and screen-reader verification, role-based workflow regression with representative accounts, and regulated-workflow/quality-owner acceptance. Keep these unchecked until actually performed.

### Batch 19 — Doctors directory load/error distinction — 2026-12-09
- [x] A failed initial directory request shows the retryable error and does not imply that the directory is successfully empty.
- [x] A successful empty result still shows the existing empty-state prompt; cached records remain visible alongside a refresh error.
- [ ] Verify directory search/filter, doctor classification, approval inbox and nomination tabs with representative roles on desktop/mobile; run final-head UI and backend regression checks.

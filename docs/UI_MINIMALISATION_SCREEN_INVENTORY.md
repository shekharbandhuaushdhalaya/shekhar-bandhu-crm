# UI Minimalisation Screen Inventory

Source of route names and role gates: `admin-crm/constants/routes.ts` (`APP_ROUTES` and `APP_NAV_GROUPS`). This is a route-level inventory, not a claim that every screen has been visually inspected. The route registry is canonical; do not duplicate, remove or regroup destinations without verifying deep links and role permissions.

| Navigation area | Screens / route families | Risk | Rollout priority | Status |
|---|---|---:|---:|---|
| Approval Centre | `/approval-centre` | Critical | Later, after approval API/role review | Not yet migrated |
| Sales & Orders | Sales workspace, quotations, orders, sales invoices, returns, sales intelligence | High | High | Sales workspace, orders, quotations, invoices, returns and sales intelligence have focused visual/state passes; full route-level visual acceptance remains open |
| CRM & Field Operations | Customers, leads, contacts, doctors, medical representatives, MR My Day, campaigns, web queries, Sales CRM, pipeline | Medium | Medium | Customers, Leads, Contacts, Doctors, Medical Representatives, MR My Day, Campaigns, Product Queries, Sales CRM and Pipeline have focused visual/state passes; full responsive/accessibility acceptance remains open |
| Inventory Operations | Inventories, products, reconciliation, dispatch, incoming QC, stock movements, manufacturing/BMR | Critical | Later for QC/manufacturing; inventory overview first | Inventory, Products, Reconciliation, Dispatch, Incoming QC, Stock Movements and Manufacturing overview have focused passes; manufacturing sub-tabs and regulatory modals require dedicated review |
| Procurement | Vendors, requisitions, purchase orders, GRN, purchase invoices | High | Medium | Vendors, requisitions, purchase orders and GRN have focused passes; purchase invoice screen has touch-target pass; full visual and workflow acceptance remains open |
| Finance & GST | Payments, credit/debit notes, GST returns, receivable ageing | Critical | Later, after finance KPI and permission review | Payments, credit/debit notes, GST returns, ageing and sales/purchase invoice controls have focused visual passes; finance workflow acceptance remains open |
| GMP & Compliance | Compliance workspace | Critical | Later, quality-owner review required | Compliance and manufacturing overview have focused styling/recovery passes; BMR, QC sign-off, batch lifecycle and traceability modals require dedicated quality-owner review |
| Reports & Analytics | Reports, AI Business Assistant | High | Medium | Reports, AI analytics and Sales Intelligence have focused visual passes; full responsive/data validation remains open |
| Settings & Users | Profile, access control, audit logs, pricing | High | Medium | Profile, RBAC, audit logs and pricing have focused visual passes; role-specific acceptance remains open |

## Shared-shell and cross-screen components

| Component / area | Current finding | Work completed in this branch |
|---|---|---|
| Sidebar | Canonical groups and permission-filtered items already exist. Removed the redundant “WORKSPACE” caption; retained every route, active-state rule, expand/collapse behaviour and permission filter. | First navigation declutter pass |
| ListToolbar | Shared toolbar owns search, filters, counts and optional primary action. | Primary action now delegates to `WorkspaceButton`; search clear target enlarged to 40×40 |
| WorkspacePrimitives | Shared `MetricTile`, `Panel`, `EmptyState`, `WorkspaceError`, `WorkspaceTabs` are available. | Empty-state action now delegates to `WorkspaceButton` |
| Dashboard | Permission-gated overview and deferred analytics tabs already exist. | Retry actions use shared `WorkspaceButton`; no KPI formulas, date windows, currency assumptions or permission gates changed |
| Pack Serialisation | Existing form fields already use `AppTextInput` in `FormField`. | Screen actions use `WorkspaceButton`; QR images have descriptive accessibility labels |
| Product Queries | ListToolbar and StatusPill were already in use; image lightbox is intentionally full-screen. | Status transitions and lead conversion use shared WorkspaceButton; failures use toast feedback; image preview controls are labelled |

## Migration order and acceptance notes

1. Shared shell and low-risk shared components (in progress).
2. Dashboard overview and low-risk list workspaces.
3. CRM/field operations and procurement.
4. Sales/returns and inventory overview, with regression coverage for calculations and record navigation.
5. Manufacturing, incoming QC, GRN approvals, compliance and finance only with focused workflow/role regression tests and business-owner review.
6. Remaining reports, administration and settings.

Every screen migration must preserve route/deep-link behaviour, server-side authorization, role/tenant scoping, audit semantics, validation, exports, filters, pagination and existing business calculations. Hidden navigation is not an authorization control.

## Known standards and constraints

- Follow `docs/UI_STANDARDS.md`; do not relax or inflate the conformance baseline.
- Inputs use `AppTextInput` wrapped by `FormField`.
- Approval-sensitive quality forms and large full-screen forms are known exceptions in the existing standards; do not mass-convert them without dedicated review.
- CI, staging, role-based UAT, physical-device checks and business-owner acceptance are separate evidence categories.

## Leads workspace — shared state migration

- Migrated the leads pipeline's initial loading, first-load error/retry and zero-results states to `WorkspaceLoading`, `WorkspaceError` and `EmptyState`.
- The empty state distinguishes an empty pipeline from a search with no matches; the first-lead action remains permission-gated by `contact:create`.
- Retry on an already populated pipeline uses `WorkspaceButton`; existing lead stages, summary calculations, search, pagination, drag/move callbacks and record detail flows are unchanged.
- This is a focused state-consistency pass, not a claim of full screen visual or device acceptance.

## Sales documents — orders and quotations

- Orders: replaced the bespoke retry action in the list error banner with `WorkspaceButton`; retained the existing DataTable loading, refresh, pagination, status filtering, row selection and empty-state behaviour.
- Quotations: replaced the bespoke retry action with `WorkspaceButton`; differentiated empty search results from a genuinely empty quotation list and added a clear-search action. The create-quotation empty-state action remains gated by `quotation:create`.
- No quotation calculations, GST/printing logic, API contracts, order status transitions or permission rules were changed.

## Product catalogue — empty state

- Product catalogue empty state now distinguishes a search with no matches from an empty catalogue and provides a clear-search action.
- The empty-catalogue create action is permission-gated by `product:create`, matching the existing toolbar action.
- Existing product filtering, pagination, pricing tab, data loading, detail and edit flows are unchanged.


## Additional focused migrations — 2026-12-09

- **Orders:** list error retry now uses the shared WorkspaceButton; existing DataTable loading, refresh, pagination, status filtering, selection and empty-state behaviour are retained.
- **Quotations:** list retry uses WorkspaceButton; empty search results are distinguished from a genuinely empty list and can be cleared. Create action remains permission-gated by quotation:create.
- **Products:** empty catalogue distinguishes no search matches from an empty catalogue and offers a clear-search action. Create action remains permission-gated by product:create.
- These are targeted consistency changes, not full visual redesigns or responsive/device acceptance.


## Contacts and vendor permissions — 2026-12-09

- Contacts: first-load failures now use the shared WorkspaceError; retry on an already populated list uses WorkspaceButton; the zero-results state distinguishes empty data from no search matches. Contact creation remains gated by `contact:create`.
- Vendors: the empty-state create action now respects `vendor:create`; search-clear remains available independently of create permission. Existing ledger, cash/regular balance, vendor detail, pagination and API flows are unchanged.


## Procurement — purchase requisitions

- First-load failures with no requisition data now use the shared `WorkspaceError` recovery state and retry through the existing refresh/load path.
- When requisitions are already visible, a subsequent load error remains an inline alert so existing data stays on screen.
- Status filters, paging, create/submit/review permissions, quotation comparison and requisition business actions are unchanged.


## CRM marketing — campaigns recovery state

- First-load failures with no campaign records use the shared `WorkspaceError` and existing campaign reload callback; errors after records are loaded remain inline so the current list is preserved.
- Existing campaign filters, pagination, social promotion feed, publishing, campaign lifecycle actions and permission-gated creation remain unchanged.


## Sales CRM — complaints, samples and targets

- Complaints, sample records, sales targets, users and commission report now retain resource-specific load errors instead of showing only transient toasts.
- When a tab has no records because its initial request failed, it presents the shared `WorkspaceError` with retry; successful resource loads clear only their own error.
- Existing data is retained when a refresh fails, and complaint/sample lists, pagination, filters, target periods, commission calculations and record actions remain unchanged.
- This is a focused load-recovery migration; role-specific, responsive, accessibility and exact-head CI verification remain outstanding.


## Doctor directory — recovery and empty states

- The doctor directory now uses the shared workspace error/retry state for failed directory loads, including later-page failures; already loaded doctor records remain visible.
- Empty results distinguish an empty directory from search/category filters with no matches, with a clear-filters action for the latter.
- Existing doctor records, search/category filters, pagination, classification, events, nomination approvals and permission gates are unchanged. The other doctor workspace tabs still require focused recovery-state review.


## Doctor workspace tabs — recovery states

- Classification matrix, birthday/events, approval inbox and personal nomination tabs now retain resource-specific load errors and expose the shared WorkspaceError retry action.
- Successful reloads clear only the corresponding tab error; failed refreshes do not clear already loaded records.
- Classification and event tabs distinguish an empty result from a failed request. Approval and nomination actions, hierarchy routing, duplicate review, permissions and API contracts are unchanged.
- Exact-head typecheck, focused doctor workflow tests, role/device/accessibility review and CI remain outstanding.


## Medical Representatives — field operations recovery

- Attendance, visit history, expense claims and portfolio assignments now retain resource-specific load errors and display shared retry controls. Failed refreshes preserve the previously loaded records.
- The MR performance dashboard and administrator hierarchy view expose persistent error/retry feedback on initial failure; successful reloads clear the corresponding error.
- Existing GPS check-in/check-out requirements, visit GPS validation, sample/inventory handling, expense approval/reversal controls, territory-transfer audit reason, reporting hierarchy rules and role gates were not intentionally changed.
- Field-operation regression tests, UI conformance, responsive/accessibility checks and exact-head CI remain outstanding.


## Procurement and inventory integrity — recovery states

- Purchase Orders now use the shared workspace error/retry presentation and suppress the “no purchase orders” empty state when the list request failed.
- Inventory Reconciliation now uses shared retry feedback for reconciliation and recent-movement failures. Failed reconciliation refreshes no longer present stale zero-variance arrays as a successful clean result; previously loaded report data remains visible for context.
- The report remains read-only: no inventory repair, stock ledger mutation, purchase-order status change or procurement workflow change was introduced.
- Purchase-order detail failure handling, inventory reconciliation regression coverage, UI conformance, frontend typecheck/build and exact-head CI remain to be verified.


## Goods Received Notes — list recovery

- GRN list failures now have a dedicated shared retry state, separate from verification, supplier-return, and detail/action errors.
- Failed list or pagination requests no longer render the “No GRNs found” empty state; already loaded GRNs remain available for context.
- Retry reloads the first page. GRN verification, rejection, supplier-return workflows, COA review, traceability fields and permission checks were not changed.
- Detail/action failure retry semantics and GRN workflow regression tests remain to be verified.


## Main Inventory workspace — loading recovery

- Main stock-list and pagination failures now use persistent shared retry feedback rather than transient toasts alone.
- Dead-stock and stock-transfer requests retain independent error states; failed requests no longer overwrite previously loaded records with empty arrays or display misleading empty-result messages.
- Refresh failures preserve existing stock, dead-stock and transfer records for context. Retry reuses the existing loader.
- Stock adjustments, additions, transfers, ledger operations, costing/valuation and inventory mutation rules were not intentionally changed.
- Inventory regression tests, UI conformance, frontend typecheck/build, role/device/accessibility review and exact-head CI remain outstanding.


## Dispatches and movement archive — recovery refinement

- Dispatch pagination failures now remain visible alongside already loaded dispatch records; the page no longer replaces a populated dispatch workspace with a blocking error view.
- A failed dispatch request does not render the no-dispatch empty state. Successful reloads clear the persistent error.
- The read-only historical stock movement archive now retains its table when a refresh fails and displays retry feedback; its empty state is suppressed during a failed request.
- Dispatch lifecycle/status updates, challan eligibility, shipment details and the read-only nature of the movement archive were not intentionally changed.
- Dispatch and archive regression tests, UI conformance, frontend typecheck/build and exact-head CI remain outstanding.


## Incoming QC — list and pagination recovery

- Incoming QC initial-load failures now use shared retry feedback instead of an unstructured inline error.
- Quarantine-lot and eligible raw-material-entry pagination failures have separate persistent error states and section-level retry actions.
- Existing loaded records remain visible after pagination failures; successful page loads clear only the corresponding error.
- Empty states are suppressed when the initial list request failed. QC specification authoring/approval, inspection recording, independent disposition, quarantine eligibility and permission checks were not intentionally changed.
- Incoming QC regression coverage, UI conformance, frontend typecheck/build and exact-head CI remain outstanding.


## Purchase Orders — list and detail recovery

- Refresh/search loading retains previously loaded purchase-order rows instead of replacing the workspace with a blocking spinner.
- List errors and purchase-order detail errors are tracked separately; detail failures show retry feedback within the detail modal and do not overwrite list state.
- Failed refreshes preserve the last successful list. Successful list refresh clears its error.
- Purchase orders remain read-only; approval, receipt, supplier, pricing and procurement business logic were not intentionally changed.
- Purchase-order regression tests, UI conformance, frontend typecheck/build and exact-head CI remain outstanding.


## Purchase Requisitions — refresh resilience

- Previously loaded requisition rows remain visible while status changes and refresh requests load.
- Failed list requests suppress the no-requisitions empty state; the existing retry feedback remains available.
- Requisition creation, submission, approval/rejection, supplier quotation comparison and independent-review rules were not intentionally changed.
- Requisition regression tests, UI conformance, frontend typecheck/build and exact-head CI remain outstanding.


## Manufacturing workspace — dataset and pagination recovery

- Manufacturing tab datasets now retain independent persistent load errors with retry actions scoped to the active tab; transient toasts no longer serve as the only feedback for failed dataset loads.
- Batch and raw-material pagination failures now remain visible with section-level retry actions; successfully loaded rows are retained.
- Successful dataset reloads clear the corresponding error. Failed datasets are made retryable without invalidating unrelated loaded datasets.
- No intentional changes to BMR generation, batch lifecycle, production planning, QC sign-off, CoA, traceability, stock consumption or GMP controls.
- Manufacturing regression tests, UI conformance, frontend typecheck/build and exact-head CI remain outstanding.


---

## Modern UI transformation — foundation and dashboard batch

- Updated shared light/dark theme surfaces to a neutral slate-based palette with a restrained terracotta brand accent and retained semantic status tones.
- Standardised shared corner-radius tokens; tightened sidebar spacing while retaining all navigation entries and permission-aware visibility.
- Reduced shared page-header and list-toolbar vertical spacing; aligned workspace navigation and shared panels/metrics to the new surface system.
- Dashboard now uses a wider responsive desktop content canvas, reduced vertical section spacing, contained quick actions and consistent analytics chart surfaces.
- Dashboard data, KPI values, financial periods, chart data, navigation destinations, permission checks, manufacturing/MR/marketing tabs and refresh behaviour were not intentionally changed.
- Theme/device visual review, UI conformance, frontend typecheck/build, dashboard regression tests and exact-head CI remain pending.


## CRM and commercial workspace visual pass

- Updated Sales Workspace responsive content width and compacted the content canvas spacing.
- Refined Leads board summary/deal card surfaces; no intentional change to pipeline stage transitions, lead ownership or contact permissions.
- Expanded Contacts content width and tightened the search container spacing.
- Tightened Doctors header/control vertical rhythm.
- Standardised Campaign statistics and cards with the shared modern radius and bordered surface treatment.
- Orders and Quotations inherit the modern global palette/radius system; their tables, filters, pagination, detail and action logic were not intentionally changed.
- CRM role variants, lifecycle actions, search/filter/pagination, tests, UI conformance, typecheck/build and exact-head CI remain to be verified.


## Inventory, warehouse and procurement visual pass

- Main Inventory canvas expanded to a 1440px responsive maximum; header, summary and control surfaces use tighter spacing and shared modern radii.
- Dispatch content canvas and cards use the shared width and bordered surface treatment.
- Stock movement archive search/table spacing and Inventory Reconciliation content spacing tightened.
- GRN list/detail cards and toolbar spacing aligned with shared surface tokens.
- Purchase Orders and Purchase Requisitions list spacing/card surfaces aligned with the modern system.
- No intentional changes to stock mutations, lot lineage, warehouse filters, transfers, dispatch lifecycle, GRN verification/returns, PO approvals/receipts or requisition review logic.
- Workflow regression, role/device review, UI conformance, frontend typecheck/build and exact-head CI remain pending.


## Manufacturing and GMP visual foundation

- Updated shared manufacturing workspace styles: compact content spacing, consistent bordered card surfaces and modern shared radii.
- Primary/outline controls, batch cancel/complete controls, modal inputs, picker wrappers and modal actions now retain at least 44px minimum touch height.
- MRP planning cards and controls aligned to the same surface and touch-target rules.
- No intentional changes to batch lifecycle, production scheduling, MRP calculations, material consumption, BMR, CoA, QC sign-off, genealogy, QR traceability or GMP controls.
- Manufacturing/QC workflow regression, BMR/CoA print review, UI conformance, typecheck/build and exact-head CI remain pending.


## Finance and compliance visual pass

- Payments search/filter/stat surfaces and action controls aligned with shared modern surfaces and touch targets.
- Ageing summary cards and refresh action aligned with the modern surface system.
- GST Returns tabs and summary metric cards aligned with shared surface/radius tokens.
- Credit Notes summary/record cards and action controls standardised.
- Compliance cards, actions and detail surfaces aligned with shared tokens; Approval Centre queue cards and content spacing tightened.
- Audit and Reports page header spacing tightened.
- No intentional changes to financial calculations, payment allocation/reconciliation, GST filing/evidence, credit-note approval, compliance lifecycle, approval sequencing or audit records.
- Finance/compliance workflow tests, role/device review, UI conformance, frontend typecheck/build and exact-head CI remain pending.


## Administration and support visual pass

- RBAC user/role cards and role selection controls aligned with modern shared surfaces and touch targets; permission checks and role mutation behaviour were not intentionally changed.
- Profile settings card/content spacing standardised.
- More navigation content spacing tightened without changing route visibility.
- Queries search/header spacing and tabs aligned with shared navigation/touch-target rules.
- AI analytics configuration cards and controls aligned with the shared surface/touch-target system.
- Pricing header/action spacing and Sales Pipeline summary/deal card surfaces refined.
- No intentional changes to RBAC grants, user activation, profile security, query triage, AI configuration/storage, pricing calculations or pipeline stage transitions.
- Role/permission regression, settings/security review, tests, UI conformance, typecheck/build and exact-head CI remain pending.


## Cross-module accessibility foundation

- Shared input and standard control-height tokens now target 44px; the small-button token is 40px.
- DataTable desktop rows and pagination controls enforce a 44px minimum height; mobile card surfaces use the modern shared radius.
- Full keyboard/focus, screen-reader, contrast, responsive overflow and route-by-route visual regression audits remain pending.


## Batch 9 — Sales, field-day, intelligence and invoice controls

- Sales Returns: standardised page/card spacing and brought modal choice chips and secondary/action/danger controls to 44px minimum height.
- MR My Day: tightened page spacing and set the day selector row to a 44px minimum while retaining the responsive two-column panels.
- Sales Intelligence: tightened workspace padding, set list rows to a 44px minimum and aligned the input to 44px.
- Sales Invoices: enlarged add and row-action hit areas to 44px, aligned filter/status/mode controls and item-entry/remove controls with the shared target size.
- Purchase Invoices: enlarged add/row-action controls, standardised form inputs, status/mode/filter controls and item table inputs/actions to 44px.
- No intentional changes to invoice calculations, GST, payment status, invoice lifecycle, returns processing, field-day assignment or intelligence data calculations.
- Device-level overflow checks, role-based workflow regression and final-head CI remain open.


## Batch 10 — Manufacturing sub-workspace foundation

- Shared manufacturing styles now use wrapping section/action rows, modern bordered consumed-material surfaces and consistent 44px minimum targets for void/delete/remove/add-row actions.
- Raw Materials Ledger and Delete actions now have 44px minimum touch targets and consistent spacing.
- Manufacturing Units and Production Scheduler already use the shared card/button primitives; this batch preserves their existing route and callbacks.
- No intentional changes to batch creation, stage advancement/skip/failure, production yield/costing, raw-material reservation/consumption, QC sign-off, independent QA release, BMR evidence, QR issuance or batch traceability.
- This is a shared visual foundation pass, not acceptance of regulated manufacturing workflows. BMR/QC/QA/batch lifecycle and traceability require dedicated quality-owner review and regression evidence.


## Batch 11 — Manufacturing production and material controls

- Production batch actions for trace, stage completion, skip/fail, expansion, document open/delete and controlled lifecycle actions now have larger minimum hit areas; the shared visual primitives remain in place.
- Raw-material unit/status filters, search clear, edit, ledger and delete controls now have consistent 44px minimum targets.
- Shared manufacturing section and batch action rows wrap at narrow widths.
- No callbacks, stage state transitions, QC sign-off/QA release, stock consumption, material eligibility or batch lifecycle rules were changed intentionally.
- This is a touch-target/layout pass only; regulated workflow regression and quality-owner acceptance remain open.


## Batch 12 — Public medicine verification pages

- Public batch verification now uses theme-aware modern cards, typography and status/error surfaces while retaining the complete medicine, batch and manufacturer fields.
- Public pack verification now uses shared typography, spacing, radii and neutral cards for pack identity, medicine and batch/manufacturer evidence.
- Token validation, public API endpoints, cache policy, verification status semantics, displayed fields and regulatory disclaimers were preserved.
- Public verification flows require focused tests for valid/invalid/expired tokens, revoked/non-verified states and responsive device presentation.


## Batch 13 — Authentication surface accessibility

- Login password visibility toggle now has an explicit accessible name and a 44px minimum hit area.
- Forgot-password and return-to-login links now have 44px minimum hit areas.
- Existing authentication, MFA, password-reset validation, session handling, heritage branding and responsive two-panel layout were not intentionally changed.
- Authentication/MFA/password-recovery regression and screen-reader/device verification remain required.


## Batch 14 — GMP material master and pharmacopoeia controls

- Raw Material form close, material-type choices, preset suggestions, packaging/material category choices, plant-part, standards and unit chips now use 44px minimum touch targets.
- Pharmacopoeia library close, review tabs, bulk import, filters, search clear, approve/verify, import and monograph-reference controls now use consistent 44px targets and shared radii.
- No intentional changes to material classification, Schedule E1 flags, botanical/packaging fields, monograph source data, verification state, import logic or material refresh callbacks.
- QA/quality-owner review remains necessary for Schedule E1, API/AFI verification and master-data workflows.


## Batch 15 — Product catalogue and product forms

- Shared product styles now use 44px add/search/filter/action targets and modern shared control radii.
- Product view, type selection, dropdown, edit and delete controls use 44px minimum hit areas; form inputs retain their existing larger sizing.
- These shared styles apply to the product catalogue, product detail and add/edit product sheets.
- The large add/edit product sheet remains a documented raw full-screen modal exception; it was not converted to a different dialog implementation in this pass.
- No intentional changes to product SKU/variant creation, pricing/MRP/GST fields, packaging/BOM mappings, stock/reorder data, image handling, delete permissions or inventory-ledger preservation.
- Product create/edit/variant, pricing, packaging, role and responsive regression remains open.


## Batch 16 — Regulated QC and recipe dialog controls

- Finished-product QC dialog now gives specification choices, Pass/Fail decisions, close/footer actions and primary submit controls 44px minimum hit areas.
- Manufacturing completion/QC sign-off dialog close and split-yield controls use 44px minimum hit areas; shared remove/add-row actions inherit the manufacturing touch-target system.
- BOM/recipe dialog close, remove-row and active/default toggles use 44px minimum hit areas.
- No intentional changes to approved-specification selection, test result entry, pass/fail recording, analyst/QA separation, independent market release, yield/split calculations, BOM ingredients/stages or recipe activation.
- These are regulated workflows: focused regression and QA-owner acceptance are mandatory before release.


## Batch 17 — Manufacturing modal close controls

- BMR Report, CoA, Launch Batch and Stock Trace modal close controls now expose 44px minimum hit areas with existing accessible names.
- No changes to BMR generation/printing, CoA evidence, batch launch validation, stock genealogy calculations or traceability content.
- Batch launch, BMR/CoA and stock trace workflows remain subject to focused regression and role/quality-owner review.


## Batch 18 — Close remaining uncovered screen files and shared dialogs

- Manufacturing Units tab confirmed to use shared typography, themed manufacturing cards and WorkspaceButton; no extra screen-local patch was needed.
- Production Scheduler BMR action now has a 44px minimum hit area.
- Batch Lifecycle Cockpit remains a read-only AppModal evidence snapshot; its shared modal chrome is now covered by the 44px close/footer update.
- Raw-material Confirm Delete footer actions now have 44px minimum hit areas and wrap on narrow widths; stock-positive deletion block and delete confirmation callbacks remain unchanged.
- Manufacturing Unit form uses the shared AppModal footer and shared 44px manufacturing inputs; the shared modal close/footer controls are now 44px.
- Product Detail inherits the refreshed product edit/delete control styles and shared AppModal controls.
- Product Add/Edit form close, packaging-row removal and Back/Next/Save actions now have 44px minimum hit areas; existing shared form input and product catalogue styles remain in place.
- Shared AppModal close controls and footer buttons are now 44px minimum; footer/action groups wrap to accommodate narrow layouts. This also covers multiple dialogs that were already using AppModal.
- Public batch/pack verification route files are intentionally thin route wrappers; their underlying public verification screens were refreshed in Batch 12.
- No intentional changes to production scheduling, BMR, batch lifecycle evidence, stock deletion safeguards, manufacturing unit fields, product pricing/variants/BOM or public token verification behaviour.

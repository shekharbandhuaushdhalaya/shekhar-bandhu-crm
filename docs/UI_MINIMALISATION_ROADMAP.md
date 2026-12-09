# UI Minimalisation Roadmap

## Objective
Deliver a clean, modern, low-clutter enterprise interface across the admin CRM without changing business behaviour. Preserve every existing workflow, permission boundary, API contract, validation rule, audit event, approval gate and manufacturing/AYUSH control.

## Working rules
- Work on `project/ui-minimalisation`; keep this work isolated from the Phase 4 branch and do not merge without explicit approval.
- Start from shared design-system components and theme tokens. Do not introduce one-off component systems or relax UI-conformance baselines.
- Prefer incremental, reviewable screen migrations; preserve route names, deep links, form fields, keyboard behaviour and responsive layouts.
- Keep role/tenant visibility and server-side authorization unchanged. Hiding a control is not authorization.
- Use `AppTextInput` inside `FormField`; use shared buttons, tabs, tables, dialogs, status pills, toasts and loading/empty/error states.
- Avoid broad rewrites of complex manufacturing, QC, finance or approval screens without focused regression coverage.

## Workstreams and order

### 1. Foundation and inventory
- Audit the current theme tokens, typography scale, spacing, shared primitives and UI-conformance rules.
- Build a screen inventory by module and classify each issue: visual inconsistency, duplicated pattern, navigation, density, accessibility, responsive behaviour or performance.
- Record before/after conformance counts. The baseline may only shrink when a real deviation is fixed.

### 2. Navigation and global shell
- Simplify sidebar hierarchy and group related workspaces.
- Remove duplicate navigation entries only after confirming route coverage and role visibility.
- Standardise active, expanded, collapsed and mobile drawer states; retain accessible labels and keyboard navigation.

### 3. Dashboard and overview screens
- Prioritise actionable KPIs, alerts and next actions.
- Remove redundant cards and decorative chart chrome only when the underlying information remains available.
- Preserve date filters, permission gates, currency separation, drilldowns and partial-load/error states.

### 4. Data-heavy workspaces
- Standardise toolbars, search/filter placement, table density, row actions, pagination and empty/loading/error states.
- Remove or defer redundant columns only where the same information remains discoverable.
- Preserve exact-record links, sorting, server pagination, exports and list refresh behaviour.

### 5. Forms and transaction flows
- Group fields by task and use progressive disclosure only where it does not hide required controls or validation.
- Standardise labels, helper text, required markers, inline errors and action placement.
- Preserve approval sequencing, maker-checker separation, idempotency, confirmation and audit semantics.

### 6. Module rollout
Apply the shared patterns in controlled batches across Admin CRM, Manufacturing, Inventory, Procurement, Sales, Distribution, QC/QA, Finance, Reporting, Doctor/MR, users/roles, settings, tasks and notifications. Start with low-risk high-visibility screens; treat manufacturing, QC, finance and approval flows as high-risk.

### 7. Accessibility, responsive design and performance
- Verify contrast, focus visibility, accessible names/hints, keyboard traversal and screen-reader semantics.
- Check desktop, tablet and mobile breakpoints, touch targets, overflow and long content.
- Avoid unnecessary renders, duplicate requests and decorative animation that impairs responsiveness.

## Non-negotiable invariants
- No API, database, business-rule, authentication, RBAC, tenant-isolation or audit changes as a side effect of visual work.
- Preserve batch/BMR/QR generation after QC signoff, market release, recall holds, genealogy and public verification.
- Preserve inventory lot lineage, QC/quarantine states, finance source-of-truth and currency boundaries.
- Preserve all existing workflow capabilities and role-specific access.

## Verification for every batch
- Run focused component/screen tests and the UI-conformance test.
- Run frontend typecheck, unit tests and production web build.
- Run backend tests when shared workflows or API-facing components are touched.
- Run CodeQL, dependency/secret security checks and exact-head CI before declaring a batch validated.
- Review the changed-screen list and confirm no new UI-conformance deviations.
- Record what was actually run; do not infer staging, physical-device or business-owner acceptance from CI.

## Initial implementation focus
1. Establish this roadmap and an itemised acceptance checklist.
2. Re-audit current shared primitives and the current conformance baseline.
3. Select the first low-risk, high-visibility screen batch based on actual source findings.
4. Migrate screens without expanding the baseline, then repeat by module.

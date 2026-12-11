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


---

# Modern UI transformation programme — 2026-12-09

The user approved an all-module modern redesign. Execute as coordinated, sequential batches on `project/ui-minimalisation`; do not wait for per-screen approval or merge to another branch without explicit approval.

## Programme batches

1. **Foundation and global shell** — modern neutral light/dark palettes, shared surface/radius tokens, sidebar density, page-header spacing, list toolbar and workspace navigation.
2. **Dashboard and overview** — actionable KPI hierarchy, compact analytics surfaces, clear attention states and responsive dashboard composition.
3. **CRM and commercial workspaces** — leads, contacts, doctors, representatives, campaigns, quotations, orders, customers, vendors and sales workspaces.
4. **Inventory, warehouse and procurement** — stock, movements, transfers, GRN, purchase orders/requisitions, dispatch and reconciliation.
5. **Manufacturing and GMP** — raw materials, batches, production planning, BMR/CoA, genealogy, QC and manufacturing reports; visual-only changes unless focused tests explicitly cover workflow changes.
6. **Finance and compliance** — invoices, payments, GST, returns, approvals, compliance and audit-facing reports.
7. **Administration and support** — users, roles, settings, tasks, notifications, help and remaining routes.
8. **Cross-module finish and verification** — accessibility, keyboard/focus, responsive layouts, table overflow, touch targets, performance, visual conformance and regression.

## Visual direction

- Modern enterprise SaaS: neutral slate surfaces, clear brand accent, restrained borders, consistent rounded surfaces and compact but readable spacing.
- Keep data hierarchy clear; do not hide important metrics or workflow actions merely to reduce visual density.
- Prefer one clear primary action per workspace; secondary actions remain discoverable and permission-gated.
- Use the shared theme tokens and primitives rather than per-screen palette overrides.
- Keep all user-visible content, routes, deep links, role visibility, keyboard semantics and mobile navigation intact.

## Batch completion rule

A batch is complete only when its implementation and documentation are committed, changed files are reviewed, relevant tests/typecheck/build are run where available, UI conformance does not gain deviations, and exact-head CI is checked. If execution tooling is unavailable, record that explicitly as pending rather than claiming verification.

---

# Measured UI debt — 2026-12-10

The programme above is unchanged; this section records what is actually left
and in which order to take it. Every number is reproducible from the repo.

## Current state

| Signal | Count | How to reproduce |
| --- | --- | --- |
| Screens above the 1,200-line gate | 0 | `node scripts/ui-conformance.cjs` |
| Conformance deviations (non-baselined) | 0 | same |
| Baselined `root-level-domain-screen` | 30 | same |
| Baselined `off-scale-spacing` | 1,159 | same |
| Inline style objects | 2,953 | `grep -rc "style={{" app features components` |
| Hex literals outside the theme | 93 | `grep -rE "#[0-9A-Fa-f]{6}" app features components` |
| `any` occurrences | 1,177 | `grep -rc ": any" app features utils components` |
| `ScrollView` screens / `FlatList` / `DataTable` | 68 / 4 / 18 | `grep -rl "<ScrollView"`, `<FlatList`, `DataTable` |
| Frontend ESLint config | none | `ls admin-crm/eslint.config.*` |

## Batch A — style extraction (visual change: none)

Move `createStyles(colors)` out of the six heaviest components into co-located
`*Styles.ts` modules and replace literal style objects with named entries:
`BMRReportModal` (143), `StockTraceModal` (121), `CompanySettingsTab` (83),
`PharmacopoeiaModal` (73), `ManufacturingModals` (73),
`FullManufacturingAnalyticsTab` (73). The pattern already exists in
`features/doctors/doctorStyles.ts`, `features/campaigns/campaignStyles.ts`,
`features/payments/paymentStyles.ts` and `features/profile/profileStyles.ts`.

Acceptance: identical rendered output, conformance unchanged, no new hex
literals, file under 1,000 lines.

## Batch B — colour and type discipline

Replace the 93 hex literals with `LightColors`/`DarkColors` entries (add a token
when a colour is genuinely new), and extend the `hard-coded-colour` conformance
rule to match any `#rrggbb` in a `.tsx` file so the count can only fall.

Acceptance: zero hex literals outside `constants/theme.ts`; dark mode still
passes contrast.

## Batch C — shell and route convention

Convert root-level domain screens to `app/<domain>/index.tsx` one domain per PR
(`campaigns`, `credit-notes`, `sales-workspace`, ...). Route paths do not change,
so deep links survive. Each conversion is the moment to delete the screen's own
header/padding and compose `PageHeader` + `ListToolbar` instead.

Acceptance: `root-level-domain-screen` baseline drops by the number converted;
navigation smoke test on the touched domain.

## Batch D — forms

Extract `InvoiceLineEditor` and `InvoicePartyBlock` from the sale and purchase
invoice modals (37 identical lines today, but the grids are written twice).
Then apply progressive disclosure to advanced invoice and batch fields behind a
"More options" disclosure that is open by default when validation fails.

Acceptance: sale and purchase screenshots unchanged at default state; validation
errors still visible without expanding; `tests/invoiceMath.test.cjs` untouched.

## Batch E — lists

For the 68 `ScrollView` screens, convert only those whose row count is
unbounded (server-paginated or infinite-scroll). Bounded screens stay as they
are; the doc above already argues that conversion there buys nothing.

Acceptance: no layout shift at 360/768/1280 px; scroll position preserved on
navigation back.

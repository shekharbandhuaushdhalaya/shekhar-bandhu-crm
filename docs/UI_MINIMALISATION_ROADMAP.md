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

# Measured UI debt — 2026-12-10, re-measured 2026-12-15

The programme above is unchanged; this section records what is actually left
and in which order to take it. Every number is reproducible from the repo.

## Current state

| Signal | Count | How to reproduce |
| --- | --- | --- |
| Screens above the 600-line ceiling | 0 (largest 586) | `node scripts/ui-conformance.cjs` |
| Conformance deviations (non-baselined) | 0 | same |
| Baselined `root-level-domain-screen` | 0 | same |
| Baselined `off-scale-spacing` | 0 | same |
| Inline style objects | 0 | `node scripts/ui-conformance.cjs` (`inline-style-object`) |
| Hex literals outside the theme | 0 | `node scripts/ui-conformance.cjs` (`hard-coded-colour`) |
| `any` occurrences | 0 | `node scripts/any-baseline.cjs` (annotations, casts and generic arguments) |
| `ScrollView` files / `FlatList` / `DataTable` | 73 / 8 / 20 | `grep -rl "<ScrollView"`, `<FlatList`, `DataTable` |
| Frontend ESLint errors / warnings | 0 / 0 | `npm run lint` (no suppressions file) |

## Batch A — style extraction (visual change: none)

Move style literals out of render functions and into co-located
`*Styles.ts` modules, replacing them with named entries.

Done: `BMRReportModal` — 106 of its 143 literals now live in
`bmrReportStyles.ts` as `tableWrap`, `tableHeaderRow`, `captionSecondary`,
`badgePrimary` and friends. The remaining 37 are table cells whose `flex` and
colour come from the row being rendered, so they stay inline by design.

Also done: `StockTraceModal` (rewritten against the `TraceTable` primitive),
`RawMaterialModal` (62 literals into `manufacturingStyles.ts`),
`BatchProductionsTab` (88, via a local `QcParam` for the eight QC cells),
`FullMrAnalyticsTab` (72), `FullManufacturingAnalyticsTab` (73) and
`CompanySettingsTab` (83, behind a local `Field` wrapper that also removed an
unreachable `renderSidebar`). The two
analytics tabs now share three primitives instead of three private dialects:
`MetricTile` for every number, `FilterChip` for every date or snapshot choice,
and `Panel` for every section.

The rule that keeps this from regressing is `inline-style-object`: the count
is ratcheted per file in `tests/ui-conformance-baseline.json`, so a new
literal fails the suite while the backlog shrinks file by file.

Also done since: `app/gst-returns` (65), `RawMaterialsTab` (65),
`DashboardMarketingAnalyticsTab` (109), `InventoryRow`, `CoAModal` (63, now one
`CoaSection` shell and one `CoaTestRow`), `PharmacopoeiaModal` (73, now
`WorkspaceTabs` + `FilterChip` instead of a private tab strip and chip row),
`CustomerDetailModal` (60, now one `DetailSection` and one `LedgerRow`) and the
stage advance dialog (73), which moved out of `ManufacturingModals` into
`modals/StageActionModal.tsx` so the 841-line switchboard is a switchboard
again. The manufacturing modals are at zero.

Also done: `app/ageing` (38 -> 2), `app/inventorydispatch` (36 -> 3),
`app/reports` (42 -> 4) and `features/invoices/sale/modals/InvoiceDetailModal`
(43 -> 0). That pass, plus `PaymentModals` (48 -> 4), `app/salescrm` (45 -> 5) and
`app/campaigns` (43 -> 9), `MrVisitsTab` (42 -> 5), `ProductFormulationStep`
(54 -> 5) and both `AddInvoiceModal`s (44 -> 3 sale, 42 -> 6 purchase), `BMRReportModal` (37 -> 12),
`MrAttendanceTab` (35 -> 4), `app/payments` (34 -> 3), `MRPPlanTab` (34 -> 4),
`LaunchBatchModal` (33 -> 4), `ProductDetailModal` (31 -> 1),
`ProfileFormsTab` (30 -> 6), `AddQuotationModal` (29 -> 2), `app/doctors`
(27 -> 0), `app/pack-serialisation` (27 -> 2) and `BOMModal` (27 -> 4) took the
count from 1,598 to 865, then `app/compliance` (26 -> 0), `app/credit-notes`
(25 -> 4) and `ConfirmDeleteModal` (25 -> 1) took it to 794 across 90 files.

Two mechanical notes from it (the one-off extraction script has since been deleted; the
rules stand):

- A literal is extractable when its body references nothing but theme tokens.
  Most of the "conditional by nature" leftovers were not conditional at all; an
  earlier helper misread property keys as identifiers and overstated the
  dynamic share by roughly an order of magnitude.
- A DOM element (`<select>`, `<input>`) takes `CSSProperties`, not a registered
  RN style. Its literal must stay inline, or `StyleSheet.create` will hand back
  a union type that the DOM prop rejects.
- A file with two sheets needs `--ref` so the new references point at the right
  one; `BMRReportModal` reads `bmrStyles`, not `styles`.
- `existing_names()` matches keys at any indentation. It used to demand exactly
  two spaces, so a sheet written with four re-used a name silently and
  `tsc` reported TS1117.
- `--names` keys are the literal body, whitespace-insensitive, not a line number.
  A map whose keys are off by one character matches nothing and every style
  silently falls back to a generated name, so the tool now warns when a supplied
  map matches nothing.

Closed: `inline-style-object` reads 0 in 0 files, so batch A has no work left.
The per-file baseline in `tests/ui-conformance-baseline.json` is `{}` and only a
new literal can change that.

Acceptance: identical rendered output, conformance count strictly lower, file
under 1,000 lines.

## Batch B — colour and type discipline

Done. The earlier count of 93 hex literals was mostly miscounted: 60 of them
were CSS inside the print/PDF templates (`<td style="color:#15803d">`), where
React Native tokens cannot reach, and the rest were third-party brand colours
and platform mockup chrome. What was real:

- Brand colours lived in five copies of the same platform table. They now live
  in `constants/socialBrand.ts` (`SOCIAL_PLATFORMS`, `PLATFORM_ACCENT`,
  `CONNECTED_SOCIAL_PLATFORMS`, `PLATFORM_PREVIEW`).
- White text on primary buttons used `#fff`; white card surfaces used
  `#ffffff`. Both now use `colors.onPrimary` / `colors.bg.card`, which is what
  made those cards stay white in dark mode. The report banner's `#000` is now
  `colors.text.primary`.

Remaining literals: the print templates (exempt, they are HTML/CSS) and
`app/queries.tsx`'s black image placeholder. `hard-coded-colour` reads 0.

Acceptance met: no hex literal in a themed style object; dark mode contrast
test still passes.

## Batch C — shell and route convention

Done. All 30 domain screens moved to `app/<name>/index.tsx`; `app/` now holds
only the shell (`_layout`, `index`, `login`, `more`, `+not-found`) and one
directory per domain. Route paths did not change, so deep links survive.

Two mechanical details that cost time and are worth scripting next time: every
relative specifier gains one level (`./x` -> `../x`, `../x` -> `../../x`), and
moving a file re-keys its ESLint suppressions, so each batch ends with
`eslint . --prune-suppressions && eslint . --suppress-all`. The relative-import
test catches a botched rebase immediately; the conformance `--update` then
removes the file from the baseline.

Acceptance met: `root-level-domain-screen` 0 files, `tsc` clean, 247 frontend
tests pass, web export builds.

## Batch D — forms

The `InvoiceLineEditor` extraction is cancelled. Re-measured, the two grids
share 43 non-trivial lines out of 1,369 and differ on purpose (purchase has a
GST dropdown and expense split, sale has MRP, discount and net rate). Flags per
column would cost more than the duplication.

What remains here is progressive disclosure: advanced invoice and batch fields
behind a "More options" panel that is open by default when validation fails.

Acceptance: sale and purchase screenshots unchanged at default state; validation
errors still visible without expanding; `tests/invoiceMath.test.cjs` untouched.

## Batch E — lists

For the 68 `ScrollView` screens, convert only those whose row count is
unbounded (server-paginated or infinite-scroll). Bounded screens stay as they
are; the doc above already argues that conversion there buys nothing.

Acceptance: no layout shift at 360/768/1280 px; scroll position preserved on
navigation back.

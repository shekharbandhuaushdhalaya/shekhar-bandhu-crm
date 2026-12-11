# Project Gap Analysis

Written against `main` after the role-workspaces work. Numbers are measured, not
estimated; re-run the commands in each section before acting on them.

## What is already aligned

- Design tokens (`constants/theme.ts`) cover colour, type, spacing, radius and
  motion, and light/dark are both defined.
- Shared primitives exist and are used: `AppText`, `AppTextInput`, `FormField`,
  `AppModal`, `StatusPill`, `WorkspaceTabs`, `PageHeader`, `EmptyState`,
  loading/error states, `useToast`, `useConfirm`.
- The UI-conformance gate is at **zero deviations across all 13 rules**
  (`node scripts/ui-conformance.cjs`). Any new deviation fails `npm test`.
- Route metadata, permissions, audit logging, tenant scoping (`tenantPlugin`),
  idempotency keys and value-visibility stripping are centralised.

So the remaining work is not "add a design system". It is structure, workflow
ergonomics and a few correctness gaps.

## Missing or misaligned code

### 1. Oversized modules (hardest to modernise safely)

| File | Lines |
| --- | --- |
| `admin-crm/utils/api.ts` | 2655 |
| `admin-crm/utils/api/types.ts` | 1240 |
| `admin-crm/app/medicalreps.tsx` | 1182 |
| `admin-crm/app/inventories.tsx` | 1175 |
| `admin-crm/app/invoices/purchase/modals/AddInvoiceModal.tsx` | 1169 |
| `admin-crm/app/doctors.tsx` | 1123 |
| `admin-crm/app/campaigns.tsx` | 1120 |
| `admin-crm/app/invoices/sale/modals/AddInvoiceModal.tsx` | 1088 |
| `admin-crm/app/reports.tsx` | 1075 |
| `admin-crm/app/payments.tsx` | 1066 |
| `admin-crm/app/profile.tsx` | 1038 |

The conformance rule only trips above 1200 lines, so these sit just under the
gate while still being unreviewable. Split by section: `api.ts` into
`utils/api/<domain>.ts` re-exported from one client; each 1000-line screen into
`<screen>/index.tsx` plus `sections/` and `hooks/`.

### 2. Duplicated transaction forms

`app/invoices/sale/modals/AddInvoiceModal.tsx` and
`app/invoices/purchase/modals/AddInvoiceModal.tsx` are near-copies (line-item
grid, totals, tax handling). Extract a shared `InvoiceLineEditor` and
`InvoiceTotals` pair; keep the two tax/party behaviours as props. Any change to
line-item maths currently has to be made twice.

### 3. Route layout inconsistency

41 entries in `APP_ROUTES`, 41 root-level screens and 79 nested files. Some
domains are directories (`invoices/`, `parties/`), others are single root files
(`medicalreps.tsx`, `campaigns.tsx`, `reports.tsx`). New workspaces (`app/mr/`,
`app/factory/`) are directories. Pick the directory convention for every domain
so file moves and code-splitting stay predictable.

### 4. MR workspace is a shell, not a workflow

`app/mr/` reuses `/mr-my-day` and `/doctors`. Missing, in priority order:
- visit logging with geo/photo evidence and offline queue,
- attendance check-in/out,
- sample issue/return,
- doctor detail with call history and last-order context.

These need row scoping (`mrId`) on the server before the UI can exist safely;
see `docs/ROLE_WORKSPACES.md` for why that was deferred.

### 5. Factory workspace has no write path

`app/factory/` lists batches and filters by code. Stage completion, quantity
confirmation, QC hand-off and material consumption are not wired. Those are
approval-bearing transitions: they need server-side state checks and audit
events, not just buttons.

### 6. Accounts workspace reuses office screens

Accountants get the finance routes filtered by permission, but there is no
accountant-specific cockpit (receivables ageing drilldown, party statement,
GST filing queue). `/ageing` and `/gst-returns` exist; the drilldown and
"next action" layer does not.

### 7. Cross-cutting gaps

- **Offline tolerance**: no request queue, no optimistic write buffer, no
  conflict indicator. MR and factory are explicitly field/shared-device roles.
- **Empty-state quality**: `EmptyState` exists but many list screens still show
  a bare "no records" string.
- **Table density**: list screens are hand-built per module; no shared
  `DataTable` with column priorities, sticky header and row actions.
- **Search**: `utils/globalSearch.ts` covers navigation only; record search is
  per screen with different result shapes.
- **Accessibility**: icon-only controls are labelled (conformance enforces it),
  but focus order and screen-reader grouping on long forms are unverified.

## Making the UI more modern and minimalistic

The visual language is already restrained: warm neutrals, one accent
(`#A33D2E`), Manrope type scale, 4/8/16/28/40 spacing, 10px radius. Modernise by
removing structure, not by adding decoration.

1. **One action per region.** Each screen gets a single primary action in the
   header (`PageHeader`), secondary actions in an overflow menu, destructive
   actions only inside the record. Today some screens show four equal-weight
   buttons.
2. **Progressive disclosure instead of long forms.** Collapse advanced fields
   behind "More options"; keep required fields and inline errors visible. The
   invoice and batch screens are the first candidates.
3. **Density by task, not by screen.** Office/accounts: compact rows, 40px
   controls, keyboard-first. MR/factory: 56px targets, one decision per screen,
   thumb-reachable primary button. The workspace profiles make this switchable
   without forking components.
4. **Shared `DataTable`.** Column priority (always / wide / detail), sticky
   header, skeleton rows, inline row actions, saved filter chips. Replaces the
   per-module table code and is where most visual inconsistency still lives.
5. **Status over decoration.** Keep `StatusPill` as the only status idiom;
   no coloured card borders, no badge variants. Colour carries meaning, not
   hierarchy.
6. **Calm motion.** `Motion.fast` (160ms) for state, `Motion.enter` (240ms) for
   surfaces, nothing else. No skeleton shimmer loops on long lists.
7. **Typography discipline.** One h2 per screen, body-sm for metadata,
   caption for timestamps and ids. No bold-for-emphasis inside body copy.
8. **Shell simplification.** Sidebar groups are already collapsed by default;
   next remove duplicate entries that resolve to the same route, and let the
   workspace profile decide the group order (accounts leads with finance,
   already implemented in `navigationForProfile`).

## Suggested order

1. Split `api.ts` and the two invoice modals (pure refactor, tests exist).
2. Introduce `DataTable` and migrate three low-risk lists (products,
   customers, doctors).
3. Build MR visit logging + attendance with server-side `mrId` scoping.
4. Wire factory stage completion with state guards and audit.
5. Add the offline queue for MR/factory writes.
6. Accountant cockpit last, once finance drilldown APIs exist.

## Verification

```
cd admin-crm && npx tsc --noEmit && npm test
cd server && npx jest __tests__/workspaceProfiles.test.js __tests__/valueVisibility.test.js
```

Nine server suites (`mrFootprints`, `mrAuditHistory`, `mrSamplingEnhancements`,
`mrJourneyPlanScorecard`, `challanConcurrency`, `manufacturingUnitSetup`,
`materialDispensingPersistence`, `productionPlanReservationLifecycle`,
`productionReceiptTransaction`) fail in this container on `main` as well, with
`Missing required sub-document 'driver' in the client metadata document` from
`mongodb-memory-server` replica sets. That is an environment/driver mismatch,
not a code regression.

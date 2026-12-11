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

### 1. Oversized modules — partly closed

`utils/api.ts` was 2,655 lines. It is now an 18-line barrel over
`utils/api/{core,client,registry,types}.ts` and one file per domain in
`utils/api/domains/`, so a domain can be read, typed and tested on its own.

What is still oversized:

| File | Lines |
| --- | --- |
| `admin-crm/utils/api/types.ts` | 1290 |
| `admin-crm/app/medicalreps.tsx` | 1182 |
| `admin-crm/app/inventories.tsx` | 1175 |
| `admin-crm/app/doctors.tsx` | 1123 |
| `admin-crm/app/campaigns.tsx` | 1120 |
| `admin-crm/app/reports.tsx` | 1066 |
| `admin-crm/app/payments.tsx` | 1066 |
| `admin-crm/app/profile.tsx` | 1033 |

The conformance rule only trips above 1,200 lines, so these sit just under the
gate while still being slow to review. Split by section: `types.ts` into
`utils/api/types/<domain>.ts`, each 1,000-line screen into `index.tsx` plus
`sections/` and `hooks/`. `scripts/extract-step.cjs` and
`scripts/wire-props.cjs` already do the mechanical part.

### 2. Duplicated transaction forms — maths closed, layout open

The two `AddInvoiceModal.tsx` files used to compute line amounts, GST split and
round-off independently. Both now call `utils/invoiceMath.ts` and render
`components/InvoiceTotals.tsx`; `tests/invoiceMath.test.cjs` covers the maths,
so a rate change is made once.

What is left is layout, not arithmetic. The sale (1,039 lines) and purchase
(1,119 lines) modals are separate files with roughly 220 identical lines, so the
line-item grid and address blocks can still drift. Extracting a shared
`InvoiceLineEditor` remains worthwhile; it is now a presentation refactor with a
fixed calculation layer underneath.

### 3. Route layout inconsistency

41 entries in `APP_ROUTES`, 41 root-level screens and 79 nested files. Some
domains are directories (`invoices/`, `parties/`), others are single root files
(`medicalreps.tsx`, `campaigns.tsx`, `reports.tsx`). New workspaces (`app/mr/`,
`app/factory/`) are directories. Pick the directory convention for every domain
so file moves and code-splitting stay predictable.

### 4. MR workspace is a shell, not a workflow — partly closed

`app/mr/index.tsx` was a re-export of the office `/mr-my-day` screen, so a field
user landed on a representative picker listing every colleague. It is now a
self-scoped home (`/mr-field/:mrId/my-day` and `/coverage` for `user.mrId`), and
`/mr/visits` plus `/mr/visits/new` give a one-screen visit log with thumb-sized
targets and a retry-in-place message when the write fails offline.

The reads behind that screen are now scoped: `GET /mr-field/:mrId/{my-day,coverage,
focus-products,competitors,attribution}` pass through `requireMrParamScope`, so a
field user sees only their own record, a manager only their reporting line, and
admin/owner the whole firm. Before this, any `mr:view` holder could read a
colleague's day by changing the id.

The visit log writes through `utils/offlineQueue.ts`, so a failed save on a weak
connection is kept and retried instead of being lost.

Still open: geo/photo evidence capture, attendance check-in/out, sample
issue/return, and a doctor detail view with call history.

### 5. Factory workspace has no write path — partly closed

`app/factory/batch/[id].tsx` now shows the stage list for a scanned batch and
completes the current stage through `PATCH /batch-productions/:id/stage/:index`
behind a confirmation, recording the acting user in `completedBy`. The route
accepts either `manufacturing:edit` or `manufacturing:complete` (see
`authorizeAny` in `server/middleware/authorize.js`), so the factory role can
advance a stage without gaining edit rights elsewhere.

Still open: quantity confirmation with loss capture, QC hand-off, and material
consumption from the tablet.

### 6. Accounts workspace reuses office screens

Accountants get the finance routes filtered by permission, but there is no
accountant-specific cockpit (receivables ageing drilldown, party statement,
GST filing queue). `/ageing` and `/gst-returns` exist; the drilldown and
"next action" layer does not.

### 7. Cross-cutting gaps — partly closed

- **Offline tolerance**: `utils/offlineQueue.ts` plus `utils/useOfflineWrites.ts`
  queue retryable writes and replay them on reconnect. MR visit logging and
  factory stage completion use it; stock adjustment, sales returns and the
  challan screens still fail in place. Extend by reusing `isRetryableWrite`
  rather than adding a second predicate.
- **Empty-state quality**: every list, report tab and modal picker now renders
  the shared `EmptyState` (full or `compact`), including the ageing allocation
  panel and the stock/vendor pickers.
- **Table density**: `components/DataTable.tsx` is the shared table — sticky
  header, per-column `hideOnMobile`, card layout below 768 px, infinite scroll,
  skeleton and empty state. 18 screens use it. What it does not have is a
  tablet-width column priority; add `priority` only when a screen is being
  redesigned, since hiding a column changes what an accountant can see.
- **Search**: `utils/globalSearch.ts` covers navigation only; record search is
  per screen with different result shapes.
- **Accessibility**: icon-only controls are labelled (conformance enforces it)
  and `PressableOpacity`/`AppTextInput` draw a keyboard focus ring that honours
  reduced motion. Focus order and screen-reader grouping on long forms are
  still unverified.
- **Web sessions**: access and refresh tokens are deliberately memory-only on
  web (`utils/storage.ts`) so an XSS payload cannot read them. The cost is that
  a browser refresh signs the user out. Closing that means moving the refresh
  token into an httpOnly cookie on the server, not `localStorage`.
- **Request validation**: 226 mutation routes still hand-roll body checks.
  `__tests__/routeValidationCoverage.test.js` pins the number and fails if it
  grows; see `docs/CODE_ALIGNMENT_AND_UI_REVIEW.md` for why they are converted
  per domain rather than in bulk.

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


## 2026-12-11 — Follow-up improvements

- Product catalogue tablet layout now suppresses the secondary size-variant column between 768 and 1099 px, keeping the product identity, type and action visible without horizontal density.
- Internal audit creation validates the manufacturing-unit reference and assigned auditor membership concurrently, while preserving warehouse-first validation error precedence and the existing tenant-scoped checks.

# Code alignment and UI review

Audit of where the client and server disagree with each other, and of the UI work
needed to make the product feel current. Each row says what is wrong, what was
done on branch `project/production-readiness`, and what is still open.

## Client and server alignment

| # | Finding | Status |
|---|---|---|
| 1 | `utils/api.ts` was a 2,600-line module mixing transport, cache and 300+ endpoint methods, so no domain could be tested in isolation. | Fixed: split into `utils/api/{core,client,registry,types}.ts` and `utils/api/domains/*`; the barrel keeps the old import surface. `tests/apiRegistry.test.cjs` enforces it. |
| 2 | `app/pack-serialisation.tsx` rebuilt the HTTP transport with raw `fetch`, so those calls skipped the auth refresh, timeout and error normalisation. | Fixed: three domain methods (`getPackSerialisation`, `generatePackSerialisation`, `revokePackSerial`) plus a `direct-fetch` conformance rule. |
| 3 | Sale and purchase invoice modals each computed base, GST split and round-off inline, so the two could drift. | Fixed: `utils/invoiceMath.ts` + `components/InvoiceTotals.tsx`, covered by `tests/invoiceMath.test.cjs`. |
| 4 | Factory stage completion failed outright when the tablet lost signal, which is the normal shop-floor case. | Fixed: retryable failures queue through `utils/offlineQueue.ts` and show a pending banner. |
| 5 | 231 mutation routes validate `req.body` by hand instead of `validate(schema)`. Error shapes differ, and a missing check is invisible. | Ratcheted: `server/__tests__/routeValidationCoverage.test.js` pins the count. Mass conversion is not safe because many handlers return domain-specific codes (`RECALL_INITIATION_EVIDENCE_REQUIRED`, `REQUISITION_MAKER_CHECKER_REQUIRED`) that clients and tests assert. Convert per domain when touching a file. |
| 6 | 54 endpoints have no `authorize(...)` middleware. | Open. Most are public by design (login, health, portal, verification); each remaining one needs a decision, not a blanket edit. `docs/PROJECT_GAP_ANALYSIS.md` tracks them. |
| 7 | Web tokens live in an in-memory map, so a refresh logs the user out and refresh-token rotation never runs on web. | Open. Server-side rotation already exists; this needs a storage decision (session cookie vs `localStorage`) before it can be closed. |
| 8 | ~900 explicit `any` in the client, concentrated where domain methods return `Promise<any>`. | Open. The split makes this fixable per domain: type one `domains/*.ts` return and its call sites compile clean. |

## UI: modern and minimal

The shell already has the right primitives (`PageHeader`, `WorkspacePrimitives`,
`DataTable`, tokens in `constants/theme`). The problem is inconsistent adoption,
not missing components.

| # | Finding | Status |
|---|---|---|
| 9 | "Sales & CRM" carried 16 pages, mixing transactional selling with doctor, MR and campaign work, so the workspace switcher was the hardest part of the sidebar. | Fixed: `Field` is its own workspace; `Sell` is transactional. |
| 10 | Inline icon-plus-text placeholders in reports and the units list each invented their own padding and copy. | Fixed: shared `EmptyState` (full and `compact`). |
| 11 | 85 screens render lists in `ScrollView`; only 10 use `FlatList`. On web this means every row mounts at once. | Open. Convert one list per screen when the screen is next touched; the pattern is `FlatList` with `keyExtractor` and `initialNumToRender`. |
| 12 | 113 screens do not use `PageHeader`, so title, back affordance and primary action differ screen to screen. | Open. This is the single biggest visual inconsistency; migrate top-level screens first (reports, profile, settings). |
| 13 | 18 screens use `DataTable` and each chooses its own column set and density. | Open. Add a column-priority and density prop so mobile hides low-value columns instead of scrolling sideways. |
| 14 | Spacing is mostly tokens, but 62 layout paddings are off-scale (20, 24, 32, 48, 60, 80). Several are print-template CSS or bottom spacers for a floating action, so they are not all drift. | Open, deliberately not mass-migrated. Tokenise a value when a screen is touched; only add a conformance rule once the count is close to zero, otherwise the rule just freezes noise. |

## What "minimal" means here

One primary action per screen region, one empty state, one table density, one
header anatomy. The rules that enforce that already exist in
`admin-crm/scripts/ui-conformance.cjs`; `docs/UI_STANDARDS.md` describes the
intent. Prefer deleting a control over restyling it.

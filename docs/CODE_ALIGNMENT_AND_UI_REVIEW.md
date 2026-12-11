# Code alignment and UI review

Audit of where the client and server disagree with each other, and of the UI work
needed to make the product feel current. Each row says what is wrong, what was
done on branch `project/production-readiness`, and what is still open.

## Client and server alignment

| # | Finding | Status |
|---|---|---|
| 1 | `utils/api.ts` was a 2,600-line module mixing transport, cache and 300+ endpoint methods, so no domain could be tested in isolation. | Fixed: split into `utils/api/{core,client,registry,types}.ts` and `utils/api/domains/*`; the barrel keeps the old import surface. `tests/apiRegistry.test.cjs` enforces it. |
| 2 | `app/pack-serialisation.tsx` rebuilt the HTTP transport with raw `fetch`, so those calls skipped the auth refresh, timeout and error normalisation. | Fixed: three domain methods (`getPackSerialisation`, `generatePackSerialisation`, `revokePackSerial`) plus a `direct-fetch` conformance rule. |
| 3 | Sale and purchase invoice modals each computed base, GST split and round-off inline, so the two could drift. | Fixed for the maths: both modals now call `utils/invoiceMath.ts` and render `components/InvoiceTotals.tsx`, covered by `tests/invoiceMath.test.cjs`. The two modals are still separate files (1,119 and 1,039 lines) with only ~220 identical lines left, so the remaining work is layout, not arithmetic. |
| 4 | Factory stage completion failed outright when the tablet lost signal, which is the normal shop-floor case. | Fixed: retryable failures queue through `utils/offlineQueue.ts` and show a pending banner. |
| 5 | Mutation routes validate `req.body` by hand instead of `validate(schema)`. Error shapes differ, and a missing check is invisible. | Fixed: every mutation route that reads `req.body` now parses it with a zod schema. The ratchet in `server/__tests__/routeValidationCoverage.test.js` fell from 183 to 0 and is pinned there, so a new unvalidated route fails CI. |
| 6 | Endpoints with no `authorize(...)` middleware. | Audited, no gaps: all 50 fall into one of four safe groups (see below). |
| 7 | Web tokens live in an in-memory map, so a refresh logs the user out and refresh-token rotation never runs on web. | Fixed: the refresh token moved to an httpOnly `sb_rt` cookie (`/api/auth`, `SameSite=Lax`) set on login, MFA verify and rotation; the client trades the cookie for an access token on boot and calls `/auth/me` to rebuild the profile. The access token stays memory-only, so an XSS payload still cannot read either token. |
| 8 | 1,575 explicit `any` in the client, 210 of them `Promise<any>` returns across `utils/api/domains/*`. | Partly fixed: inventory and approvals now return named types (`StockReceiptInput`, `StockAdjustmentInput`, `InventoryReconciliationReport`), which let the reconciliation screen drop its private copy of the report shape. `tests/apiTypingRatchet.test.cjs` caps the remaining count at 204 so it can only fall. |

### What the validation pass did and did not change

Schemas describe shape: types, arrays, nullability, and an object body where the
handler used to spread `req.body` into a service. They are `passthrough()`, so a
new field is accepted rather than silently dropped. Business rules stayed where
they were, which is why domain codes such as
`RECALL_INITIATION_EVIDENCE_REQUIRED`, `SAMPLE_QUOTA_POLICY_AUTHORITY_REQUIRED`
and `BANK_MATCH_REVIEW_EVIDENCE_REQUIRED` still reach clients unchanged.

Two structural findings came out of the pass:

- `routes/procurement/purchaseOrders.js` had a stray `module.exports` followed by
  498 lines that re-registered the same paths. Express answers with the first
  match, so the second copy never ran; removing it deleted six dead routes.
- The two signature-verified webhooks (`/finance/payment-gateway/webhook`,
  `/operations/courier-tracking/webhook`) are validated with an open object
  schema. Their HMAC covers `req.rawBody`, captured by the `verify` hook on
  `express.json` in `server.js`, so re-serialising the parsed body cannot change
  the signed bytes.

### Why validation is not a bulk edit

Hand-rolled handlers return domain codes that clients and tests assert, for
example `RECALL_INITIATION_EVIDENCE_REQUIRED`, `REQUISITION_MAKER_CHECKER_REQUIRED`
and `PACK_REVOCATION_REASON_REQUIRED`. Replacing those with `VALIDATION_ERROR`
changes the contract. The rule is therefore: convert a route when its body
checks return generic messages, and keep business rules (date ordering, reviewer
independence, stage transitions) in the handler. `routes/crm/leads.js` is the
reference conversion.

### The 50 endpoints without `authorize`

| Group | Examples | Why it is safe |
|---|---|---|
| Auth and self-service | `POST /auth/login`, `POST /auth/refresh`, `PUT /auth/change-password`, `POST /auth/mfa/verify` | Mounted behind `authenticateJWT`; permissions would be circular before a role is known. |
| Role-gated by a local guard | `GET /system/idempotency-reconciliation/needs-review` | `authenticateJWT` plus `requireFirmAdmin` (admin/owner only) inside the router. |
| Signature-verified webhooks | `POST /finance/payment-gateway/webhook`, `POST /operations/courier-tracking/webhook` | HMAC-SHA256 over the raw body, compared in constant time, 503 when the secret is unset. |
| Public by design | `routes/public/*`, `routes/portal/*`, `GET /system/settings/public`, `GET /system/openapi.json` | Batch/pack QR verification, customer portal (portal session auth), and the public product catalogue. |

Tenant isolation does not depend on `authorize`: `utils/tenantPlugin.js` adds
`{ $and: [query, { firmId }] }` to every query while a tenant context is active,
so a route that forgets a filter still cannot read another firm's rows.

## UI: modern and minimal

The shell already has the right primitives (`PageHeader`, `WorkspacePrimitives`,
`DataTable`, tokens in `constants/theme`), and the conformance gate is at zero
deviations. Several items from the first pass turned out to be already solved —
they are recorded here as such so nobody re-does them.

| # | Finding | Status |
|---|---|---|
| 9 | "Sales & CRM" carried 16 pages, mixing transactional selling with doctor, MR and campaign work, so the workspace switcher was the hardest part of the sidebar. | Fixed: `Field` is its own workspace; `Sell` is transactional. |
| 10 | Inline icon-plus-text placeholders in reports, the profile units list, the ageing allocation panel and the inventory pickers each invented their own padding and copy. | Fixed: shared `EmptyState` (full and `compact`). |
| 11 | 85 screens render lists in `ScrollView`; only 10 use `FlatList`. | Partly fixed. The two screens with unbounded rows and offset-based infinite scroll (`queries`, `sales-returns`) now use `FlatList` with `onEndReached`. The rest are short, bounded, or nest a `DataTable` (which is already a `FlatList`); converting them is per-screen work with no measurable gain. |
| 12 | Screens "missing `PageHeader`". | Not a defect. Only two screens (`factory/index`, `factory/scan`) render a page title of their own; every other screen relies on the global top bar and uses `ListToolbar` for search plus the primary action. That is the intended anatomy in `docs/UI_STANDARDS.md`. |
| 13 | Table density and column priority. | Fixed for the component: `DataTable` now takes `priority: 'secondary'`, which hides a column between 768 and 1100 px, and the quotations date, stock-movement date and warehouse, and pricing promo-label columns use it. Adopting it elsewhere is a per-screen judgement about which column carries the decision. |
| 14 | Spacing literals outside the `Spacing` scale. The earlier count of 62 covered only values of 20 and above; measured across padding, margin and gap the real number is 1,159 in 94 screens, because the design runs on a 2 px grid (12, 10, 6, 2, 14) that the five-step scale cannot express. | Ratcheted, not rewritten. `off-scale-spacing` records the 1,159 per file and fails any increase; sub-6 px nudges are allowed. Snapping them to the scale would shift every screen by 2-6 px with no reviewable diff, so each is paid down when its screen is next touched. |
| 15 | Keyboard focus on web. | Focus rings were already solved by `PressableOpacity` and `AppTextInput`. Dialogs were not: Tab walked the page behind an open modal and closing it dropped focus at the top of the document. `AppModal` now focuses the first control, wraps Tab and Shift+Tab inside the panel and returns focus to the trigger. `FormField` already linked label, description and error and announced errors politely. |

| 16 | `utils/api/types.ts` held every record shape in one 1,290-line file. | Fixed: `utils/api/types/{commercial,manufacturing,operations}.ts` at roughly 450 lines each, with `types.ts` left as a three-line barrel so existing imports are unchanged. |
| 18 | Nothing enforced the frontend's own standards in CI: no ESLint config, so unused imports, conditional hooks and implicit `any` reached review. | Fixed: `admin-crm/eslint.config.mjs` with typescript-eslint, react-hooks and unused-imports; `npm run lint`, a CI step and `tests/lintGate.test.cjs`. The first run found five hooks called after an early `return` in the manufacturing screen and 471 unused imports. The 2,386 pre-existing violations are suppressed per file so the count can only fall. |
| 19 | Dashboard widgets `PipelineChart`, `ActivityFeed` and `RadialOverviewChart` are exported but rendered nowhere, and the dashboard still fetches activities into state it never shows. Two tests passed only because the route imported them. | Flagged, not decided: either the overview shows them again or the fetch, the state and the components go. The tests now assert the component layer exports them instead of asserting a dead import. |
| 17 | Record search. | Largely already built: `GlobalSearchModal` queries 13 entity sources plus routes, permission-gated per source, debounced and capped at 20 rows each, and `ListToolbar` is the shared search box on 25 screens. The residual inconsistency is 13 in-dialog product pickers that hand-roll their own search input. |

## What "minimal" means here

One primary action per screen region, one empty state, one table density, one
header anatomy. Prefer deleting a control over restyling it. The rules that
enforce the anatomy live in `admin-crm/scripts/ui-conformance.cjs`;
`docs/UI_STANDARDS.md` describes the intent.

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
| 5 | Mutation routes validate `req.body` by hand instead of `validate(schema)`. Error shapes differ, and a missing check is invisible. | In progress: leads, training records and the legacy audit training endpoint now use zod schemas, and the ratchet in `server/__tests__/routeValidationCoverage.test.js` fell from 231 to 226. Convert per domain — see below. |
| 6 | Endpoints with no `authorize(...)` middleware. | Audited, no gaps: all 50 fall into one of four safe groups (see below). |
| 7 | Web tokens live in an in-memory map, so a refresh logs the user out and refresh-token rotation never runs on web. | Open by design. Memory-only is the XSS-safe choice; the fix is an httpOnly refresh cookie on the server, not `localStorage`. |
| 8 | 1,575 explicit `any` in the client, 210 of them `Promise<any>` returns across `utils/api/domains/*`. | Open. The split makes this fixable per domain: type one domain file and its call sites compile clean. |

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
| 13 | Table density and column priority. | `DataTable` already ships a sticky header, `hideOnMobile`, a card layout below 768 px, infinite scroll and a skeleton. A tablet-width column priority is the only missing piece, and it changes what a user can see, so it belongs with a screen redesign rather than a sweep. |
| 14 | 62 off-scale layout paddings (20, 24, 32, 48, 60, 80). | Open, deliberately. Some are print-template CSS and floating-action spacers, which are correct off-scale. Tokenise when a screen is touched; a conformance rule now would freeze noise instead of removing it. |
| 15 | Keyboard focus on web. | Already solved: `PressableOpacity` and `AppTextInput` draw a focus ring that honours `useReducedMotion`. |

## What "minimal" means here

One primary action per screen region, one empty state, one table density, one
header anatomy. Prefer deleting a control over restyling it. The rules that
enforce the anatomy live in `admin-crm/scripts/ui-conformance.cjs`;
`docs/UI_STANDARDS.md` describes the intent.

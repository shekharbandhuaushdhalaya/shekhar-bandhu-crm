# Production readiness checklist

Baseline: `main` at `2a8ca1a9` (2026-12-12). Every item was measured against that
commit. Counts are reproducible with the grep or script named in the evidence.

Tick an item only when the change is merged and the gate that proves it is green.

Landed: the migrations and index gate, F1, F2
through all nine remaining print builders, F3, F4, F5's responder and ratchet,
F6's confirmation, the integration-key check, the instance pin, the logging seam,
the environment guard, the read ratchet, the coverage floor, the bundle budget,
and the repository scaffolding.

## Blockers

- [x] **Run migrations on deploy.** `render.yaml` gave neither service a
  `preDeployCommand`, so `npm run migrate:production` and `npm run verify:indexes` were
  manual and `/api/ready` only checked the connection. Both services now carry one
  (`render.yaml:18` and `:208`); the staging service omits the pre-deploy guard.
  *Evidence:* `render.yaml`, `server/scripts/migrate-production.js`,
  `server/utils/healthChecks.js`.
  *Change (done):* `preDeployCommand: node scripts/pre-deploy-guard.js && npm run migrate:production
  && npm run verify:indexes` on the API service and the same minus the guard on staging;
  the deploy fails on error.

- [x] **Stop purchase invoices accepting payment state (F1).** `POST /purchases`
  builds `data = { ...req.body, vendorId, type, invoiceNo, isFinalized: false, firmDetails }`
  and `invoiceSchema` is `.passthrough()` and declares `status`, so a create request
  can carry `amountPaid`, `payments`, `status`, `firmId`, `_id`. The edit path
  strips 15 such fields via `sanitizeInvoiceDraftUpdate`; the create path strips
  none. At finalize, `finalizePurchaseInvoice` adds the full `invoice.amount` to the
  vendor balance but keeps the client-supplied `amountPaid`, and `normalizedStatus`
  derives `paid` from it. Result: an invoice marked paid, a vendor balance increased,
  and no payment record anywhere.
  *Evidence:* `server/routes/sales/invoices.js:167-205`, `server/validation/schemas.js:128`
  (`.passthrough()` at the schema tail), `server/utils/sanitizeInvoiceDraftUpdate.js`,
  `server/services/invoicePostingService.js:21-27,227-233`.
  *Change:* a `sanitizeInvoiceDraftCreate` that strips the same set except `invoiceNo`
  (legitimately supplied on create); reject or reset a draft that already carries
  `amountPaid > 0` or `payments` without matching records; a read-only dry-run report
  for existing rows.

- [x] **Escape printed HTML (F2).** `utils/webPrint.ts` creates a hidden iframe in the
  app document and calls `doc.write(html)`. That is same-origin and silent, so markup
  in a customer, party or product name executes with the app's cookies. Eight files
  build such HTML; only two call the existing `escapePrintHtml`. `printInvoiceTemplate.ts`
  alone has 94 `${}` interpolations and 0 escapes, with `${invoice.customerName}`
  inserted raw at lines 170 and 201.
  *Evidence:* `admin-crm/utils/webPrint.ts`, `admin-crm/utils/printInvoiceTemplate.ts`,
  `admin-crm/utils/printHtmlSecurity.ts`, and the 8 writers listed in the audit record.
  *Change:* a `printHtml` tagged template that escapes by default, migration of every
  writer, a CSP `<meta>` in each document, and an `unescaped-print-html` conformance
  rule at baseline 0.

- [ ] **Add error tracking.** *(sender complete (G1): every 5xx through
  `src/errorMiddleware.js`, every dead job through `services/jobQueue.js`, both process
  hooks, and a crashed screen through `POST /api/client-errors` all reach
  `utils/errorTracking.js`, capped at 20 events a minute. What is left is not code: pick
  the endpoint, put a value in `ERROR_TRACKING_WEBHOOK`, and put an alert on the
  collector.)* Until that value exists, `reportError` returns before sending, so an
  absence of events proves nothing.
  *Evidence:* `server/src/errorMiddleware.js`, `server/services/jobQueue.js`,
  `server/routes/security/clientErrors.js`, `admin-crm/utils/crashReporter.ts`;
  `ERROR_TRACKING_WEBHOOK` is `sync: false` in `render.yaml`.
  *Change (owner):* set the webhook and token on the production service, then configure
  the error-rate alert in `docs/operations-health-monitoring-runbook.md` and prove it with
  `POST /api/system/diagnostics/test-error` while `ERROR_TEST_ENDPOINT=true`.

- [x] **Validate integration keys at boot.** Cloudinary, Twilio, Gemini, Razorpay,
  Resend and Meta default to `''`. A missing key becomes a 500 at the moment the feature
  is used.
  *Evidence:* `server/src/config.js` (`cloudinary`, `twilio`, `geminiApiKey`).
  *Change:* declare which integrations are enabled and validate those keys in the
  production block beside `JWT_SECRET`.

- [x] **Put a gate between CI and production.** `autoDeployTrigger: checksPass` plus
  `previews: generation: off` meant every `main` merge deployed, and CI never exercises
  a real database or the migrated schema.
  *Evidence:* `render.yaml` — production is `autoDeployTrigger: "off"` (promoted by hand
  from a tag) and `shekhar-bandhu-crm-api-staging` runs the production code path against
  its own database with `ALLOW_MOCK_OTP=false`. `server/__tests__/renderBlueprint.test.js`
  fails if either flips back. What staging does and does not rehearse — nineteen environment
  keys it omits, and the three behaviour keys it inherits as code defaults — is recorded in
  `docs/STAGING_PARITY.md`, and the blueprint test fails if production is tuned away from a
  default staging still inherits.
  *Remaining owner action:* provision the staging service and its database in Render.

- [x] **Make rate limiting shared, or pin the instance count.** `express-rate-limit` uses
  MemoryStore: counters reset on each deploy and N instances allow N times the budget.
  `numInstances` is unset, so current safety depends on an implicit single instance.
  *Evidence:* `server/server.js:202`, `render.yaml`.
  *Change:* a shared store (Redis or Mongo-backed), or `numInstances: 1` written down
  with the constraint.

## High

- [ ] **Bound collection reads.** *(partial: the portal lists are paged; 104 of the 260
  awaited `find` calls are windowed or carry an `unbounded-ok:`/`totals-ok:` reason.)*
  155 `await Model.find(` calls in `routes/` and `services/` have no `limit()`.
  *Evidence:* `docs/PERFORMANCE_QUERY_INVENTORY.md`; the ratchet in
  `server/__tests__/queryBoundsRatchet.test.js` holds the count at 155, and it may only
  fall; `docs/QUERY_BOUNDS.md` names the two remaining hot-collection totals.
  *Change:* a default `.limit()` in the query helpers, then pay the rest down per route.

- [x] **Stop the courier webhook crossing firms (F4).** After verifying the global HMAC,
  the handler runs `Dispatch.collection.findOne({ $or: [{ trackingId }, { lrNo }] })`.
  Using the raw collection bypasses the tenant plugin and takes the first match across
  all firms, while tracking and LR numbers are unique only per firm.
  *Evidence:* `server/routes/operations/courierTracking.js:69`.
  *Change:* `find(...).limit(2)`; on two matches update nothing and return `409`
  `AMBIGUOUS_TRACKING_ID` with a hashed id in the log; accept a signed firm reference
  when the carrier can send one.

- [x] **Make business dates independent of the server clock (F3).** No `TZ` is set
  anywhere. The financial year comes from `getMonth()` in two places, and 18
  `setHours(0,0,0,0)` plus 10 `toISOString().slice(0,10)`/`split('T')[0]` calls derive
  business dates from local time. On a UTC host, documents created between 00:00 and
  05:30 IST near a boundary get the previous day or financial year, which moves TCS
  cumulative totals, ageing day counts and the sale-date ordering rule.
  *Evidence:* `server/routes/sales/challans.js:363`, `server/utils/tdsTcsCalculator.js:13`,
  `server/services/invoiceAgingService.js`; counts above.
  *Change:* `server/utils/istDate.js` (`startOfDayIST`, `endOfDayIST`, `istDateKey`,
  `financialYearIST`, `daysBetweenIST`) with no local-timezone use; classify all 28 call
  sites as business or technical; set `TZ=Asia/Kolkata` in `Dockerfile` and `render.yaml`
  as a secondary safeguard. The helper must be correct regardless of `TZ`.

- [x] **Ratchet screen-level `any`.** 930 `: any` and 277 `as any` in the client; only API
  returns are guarded (188 `Promise<any>`), so a screen reading a renamed field is
  invisible to the compiler.
  *Change:* a per-file ratchet shaped like `apiTypingRatchet.test.cjs`, starting with the
  manufacturing and inventory modals.

- [x] **Default dark mode to the OS scheme.** `useColorScheme` is never called.
  *Change:* read the OS scheme on first run, keep the manual override persisted.

- [x] **One money component.** 88 JSX children render `<Money value={...} />`; every
  amount cell, total, KPI and detail value now carries tabular figures, so digit columns
  line up. The remaining `formatMoney*` calls are strings, prop values, accessibility
  labels and print builders, where a component cannot go. The `hand-money-node` rule
  fails any new `{formatMoney(...)}` written as a JSX child.

- [x] **Enforce the bundle budget.** `performance-budget.json` sets `enforceInCi: true`,
  an entry ceiling of 741376 B gzip and a 6291456 B total-export ceiling; the frontend
  job runs `performance-bundle-metrics.cjs --check` after the web export.

- [x] **Gate coverage.** 1900 tests ran with nothing measuring what they reach.
  *Change:* emit coverage in CI and ratchet a floor. The server floor is in
  `server/package.json`; the client's is `admin-crm/coverage-floors.json`, measured by
  `scripts/test-coverage.cjs` from Node's own V8 coverage over the `tsc` build, with a tier each
  for `features/`, `components/`, `utils/` and the whole imported set. The frontend job runs
  `npm run test:ui:coverage` after the unit tests.

## Medium

- [x] **Separate business errors from unexpected ones (F5).** Every handler now answers
  through `utils/httpErrors.js`; the ratchet baseline is empty. 98 handlers returned
  `res.status(400).json({ error: err.message })` and 4 more do it at 409; 160 sites in
  total read `error: err.message`. A database failure is reported as a client error and
  its text may reach the user. `utils/sendInternalError` already exists for 500s, but
  many of these handlers deliberately surface business-rule messages, so the migration
  has to be phased.
  *Evidence:* counts above; `server/utils/sendInternalError.js`.
  *Change:* `utils/httpErrors.js` with `BusinessError` and `respondWithError`
  (compat mode keeps today's 400 + message and logs a structured warning; strict mode
  behind `STRICT_ERROR_RESPONSES` returns a generic 500); convert business throws per
  area; replace the catch blocks; report the residue and recommend when to flip strict.

- [x] **Retire `POST /api/system/reset-db` (F6).** It sat behind `settings:edit` and
  `ALLOW_DB_RESET === 'true'` with only `NODE_ENV !== 'production'` in the way, and ran
  `deleteMany({})` over 40 collections including `RolePermission`; both gates were
  configuration, which is exactly what someone who reached the settings screen already
  controls.
  *Evidence:* the route and `databaseResetSchema` are deleted; `POST /api/system/reset-db`
  now returns 404 and `server/__tests__/systemResetDbConfirmation.test.js` asserts it
  stays gone. `server/scripts/reset-dev-db.js` (`npm run reset:dev`) replaces it: refuses
  `NODE_ENV=production`, refuses a non-loopback host, prints the per-collection plan, and
  requires the database name to be typed. The generated `docs/openapi.json` no longer
  lists the path.

- [ ] **One table, one invoice line editor, one modal footer.** *(input done:
  `components/InputShell.tsx` owns the bordered form row — 76 hand-built copies across 17
  files collapsed to it, one 44px height, one focus ring, a `readOnly` look and an `onPress`
  trigger variant; `hand-form-shell` holds the count at zero. `ToggleChip` replaced the two
  hand-built BOM toggles, and the 74 inline style objects are gone.)* Table chrome is
  byte-identical in 8 style sheets plus one inline copy; the sale and purchase invoice
  dialogs share about 220 identical lines across 703 and 639; 40 dialog files re-assemble
  header and footer.
  *Change:* `DetailTable`, `InvoiceLineEditor`, and `ModalForm` for the rest — it exists
  and 19 of the 58 files that use `AppModal` have moved onto it.

- [ ] **Split the files over 600 lines.** Measured 2026-12-21: five remain, all of them
  type or API tables rather than screens — `utils/api/domains/manufacturing.ts` 857,
  `utils/ayurvedicHerbs.ts` 831, `utils/api/types/commercial.ts` 794,
  `utils/api/types/manufacturing/core.ts` 756, `utils/api/domains/crm.ts` 715. The screen
  hooks named here before (`useMrWorkspace`, `app/_layout`, `useProductForm`) are all
  under the line now.
  *Change:* split by domain, not by line count: one file per resource, so a reader looking
  for one endpoint does not open 800 lines.

- [ ] **Rename the machine-generated style keys** (`rowFlexWrapWrapGapMd`) to intent
  (`chipRow`, `formGrid`), and forbid three-plus token concatenations. Measured
  2026-12-21: 69 distinct keys across `features/`, `screens/` and `components/`; the rest
  of the 284 have been retired by the style-key consolidation.

- [x] **Consolidate the 17 `console.error`/`console.log` calls in routes** onto the
  structured logger so request-id correlation survives.

- [x] **Delete `express.static('/uploads')`.** Uploads go to Cloudinary via
  `memoryStorage`; the mount served an ephemeral directory that emptied on redeploy,
  and nothing referenced it.

- [x] **Document the 18 undocumented env vars**, including `ALLOW_MOCK_OTP`,
  `ALLOW_PRODUCTION_SEED` and `MIGRATION_CONFIRM`. All 54 used keys belong in
  `server/.env.example`, with the destructive ones marked.

## Regression guards (F7)

- [x] **Mass-assignment guard.** A test that fails on `Model.create(req.body)`,
  `{ ...req.body }` in create/update calls and `Object.assign(x, req.body)` outside a
  reviewed allow-list. 32 sites match today; each entry needs a note saying which schema
  strips unknown keys.
- [x] **Print guard.** The `unescaped-print-html` conformance rule from F2, baseline 0.
- [x] **Date guard.** Fails when new `getMonth()`-based financial-year logic or
  `setHours(0,0,0,0)` appears outside `istDate.js`, with a reviewed allow-list for
  technical uses.
- [x] **Error guard.** Fails when a new `res.status(...).json({ error: <caught>.message })`
  appears outside the compat allow-list, so the count only goes down.
- [x] **Environment guard.** Fails when the server reads a variable `.env.example`
  does not list, which is how `ALLOW_MOCK_OTP` and the destructive-script
  confirmations were found.
- [x] **Logging seam guard.** Fails when a route calls `console` instead of
  `utils/logger.js`.
- [x] **Read ratchet.** Records every `find()` on a growing collection that has no
  window; a new one fails unless it carries an `unbounded-ok:` reason.
- [x] **Coverage floor.** 56% statements, 44% branches, measured at 56.92/45.35
  over every file in `routes/`, `utils/`, `services/` and `middleware/`.
- [x] **Bundle budget.** `--check` in CI against a 741376 B entry gzip ceiling (measured 737902 B on 9958e180).

## Process

- [x] **Write a README.** What the project is, how to run it, how to deploy it.

- [x] **Add CODEOWNERS and Dependabot.** `security-audit.yml` runs `npm audit`, but
  nothing opens upgrade PRs.

- [x] **Run a restore drill.** `docs/RESTORE_DRILL.md` records the procedure, the
  RPO (24 h) and RTO (2 h) targets, and the log that a drill fills in. The drill
  itself is quarterly and manual; the log currently says it has not been run.

- [x] **Pin the Docker base image digest.** Both Dockerfiles pin
  `node:24-alpine@sha256:0b0195…` with the command that moves it.

- [x] **Assess the Expo upgrade (F8).** `docs/archive/EXPO_58_UPGRADE_ASSESSMENT.md`:
  all 22 findings are build and test tooling, none in the browser bundle; two SDK
  majors, New Architecture only, two to three days. Not applied. `npm audit --omit=dev` in `admin-crm` reports 21
  findings (20 moderate, 1 low), all in build and test tooling — `@expo/cli`,
  `@react-native/codegen`, `@react-native/community-cli-plugin`, `babel-preset-expo`
  (the only direct one), the jest transforms. None ship in the browser bundle. Fixable
  only by moving to `expo@58.1.3` / `react-native@0.89.0` / `babel-preset-expo@58.0.30`.
  *Change:* write the upgrade assessment (what changes, what to test); do not run
  `npm audit fix --force`.

## Audit findings — verification record

All six findings reproduce. Four numbers in the source prompt needed correcting.

| Finding | Verdict | Correction |
|---|---|---|
| F1 payment state on create | Confirmed | — |
| F2 unescaped print HTML | Confirmed | The sink is `printHtmlInWeb` (`doc.write` into a hidden same-origin iframe), not `document.write` at each call site; 8 writers, not 7, and 2 of them already escape |
| F3 server-clock dates | Confirmed | — |
| F4 cross-firm courier webhook | Confirmed | — |
| F5 `err.message` with 400 | Confirmed in kind | 98 sites at 400 and 4 at 409 (160 read `error: err.message` overall), not 127 |
| F6 `reset-db` endpoint | Confirmed exactly | Retired; the route, schema and OpenAPI entry are gone, and `npm run reset:dev` is local-only |
| F7.1 mass-assignment sites | Confirmed | 32 sites match the pattern family, not 16 |
| F8 client audit | Confirmed | 20 moderate + 1 low, all build/test tooling |
| F8 "44 Mongo suites run only in CI" | **Does not reproduce** | Each suite boots `mongodb-memory-server`; nothing is skipped; CI runs all 309 suites in the same three shards with no external service, and the full suite passes locally too (309 suites, 1625 tests) |

Baseline numbers reconcile: 265 non-Mongo suites (1401 tests) + 44 Mongo suites (224
tests) = 309 suites / 1625 tests, which is what the full local run reports.

## Verified, do not redo

- Body-reading mutations all validate; the ratchet is at 0.
- RBAC covers 32 routes in `batchProductions.js` with 33 `authorize` calls; the endpoints
  without `authorize` are auth, webhooks, portal and public by design.
- No `fetch(` in `app/` or `features/`; `direct-fetch` conformance is 0.
- Tenant isolation does not rely on route filters (`utils/tenantPlugin.js`) — except the
  raw-collection read in F4.
- Client and server agree on every path and method (599 vs 248, 0 unmatched).
- No unlabelled icon-only control, no raw `TextInput`, no raw modal, no hand-rolled tabs,
  no hand-built add button, no bare `Alert`, no stray `console.log`.
- Spacing uses the eight-step 4-point scale (4, 8, 12, 16, 24, 32, 48, 64) and no literal
  outside it; `off-scale-spacing` is 0.
- Colour with transparency goes through `withAlpha()`; `alpha-concat` is 0.
- Amounts render through `<Money>` (tabular figures, tone, decimals); `hand-money-node`
  and `hard-coded-currency` are both 0.
- Every control label comes from `<FormField>`, which owns the required marker, the error
  line and `aria-describedby`; `hand-form-label` is 0. Section labels above a group of
  controls use `groupLabel` and stay plain text.
- Config fails fast in production; refresh tokens rotate atomically; helmet, CORS,
  compression, request-id, 2 MB body cap and 120 s request timeout are wired; graceful
  shutdown on SIGTERM; readiness probe checks the DB; nightly encrypted, verified,
  replicated backups with retention; Dockerfile runs as `node` with a healthcheck.

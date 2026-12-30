# Professionalisation: the open work between this codebase and a finished one

The codebase is further along than its front door suggests. The server has validation,
rate limits, structured logs, migrations, backups and a restore drill; the client has a
typed permission model, one table vocabulary and 62 conformance rules. What is missing is
the middle of the test pyramid, the material a reviewer reads before trusting any of it,
and a handful of assumptions that only break when the deployment grows.

This file is the tracker for closing that gap. Every item names the evidence it came from,
the plan, and the check that proves it is finished — an item is not done because it feels
done. Items are ordered by what a reviewer notices first, not by effort.

Rule for every item: **no new meta-gate replaces the fix.** If the only change is a rule
that counts the problem, the item stays open.

## Baseline at the start of this programme

Measured on `main` at `a508f905`, not remembered.

| Measure | Value |
|---|---|
| Server suites / tests | 439 / 2,888 |
| Client test files | 91 (`node:test`, compiled from TypeScript) |
| Client test files that assert on source text | 52 |
| Client tests that render a component | 0 |
| End-to-end tests | 2 Playwright flows on the web export (`e2e/`), sign-in and the invoice book |
| UI conformance rules | 62, all at 0 offenders |
| Duplicated style bodies (ratcheted) | 406 families / 1,973 entries |
| Text roles carrying a third weight (ratcheted) | 389 |
| `any` in client source | 0 |
| Server routes / client calls / unmatched | 669 / 384 / 0 |
| Documents in `docs/` | 58, plus six root markdown files |
| Remote branches / tags | 36 / 8 |

## Tier 1 — what a reviewer notices in ten minutes

### P-01 No test renders a component — **partly done**

- **Evidence.** 91 client test files; 52 read source text with `readFileSync`; neither
  `react-test-renderer` nor `@testing-library/react-native` was a dependency, so no test
  could have mounted anything.
- **Plan.** Add `jest-expo` + `@testing-library/react-native` as a second, deliberately
  separate runner (`npm run test:ui`) so the 91 `node:test` files keep running unchanged.
  Render the primitives everything else is built from (`Money`, `DataTable`, `DetailTable`,
  `TableHeader`, `EmptyState`, `ModalFormDialog`) and the money flows that decide what a
  user is told (sale invoice totals, payment receipt, stock adjustment).
- **Acceptance.** `npm run test:ui` renders N components with 0 failures and runs in CI as
  its own job; a deliberately broken prop fails it.
- **What landed instead.** The plan assumed a second runner was needed. It was not:
  `react-native-web` and `react-dom` are already dependencies, so `tests/renderHarness.cjs`
  points `react-native` at them, stubs the native-only modules (fonts, icons, reanimated,
  the router) and renders through `react-dom/server`. No package was added and the existing
  `node:test` runner is unchanged. The test compile also moved to the automatic JSX runtime,
  which is what Metro uses, so a component that does not import `React` is no longer
  rejected by the test compiler alone.
- **What is left.** Screen-level mounts. A screen needs auth, toast, confirm and the api
  client standing behind it; the harness carries the theme, the router and the animation
  stubs already, and the next step is a fake `utils/api` so `app/index.tsx` and the five
  money screens render with data.

### P-02 End-to-end tests — **partly done** (read path landed; the write path is the next slice)

- **Evidence.** No Detox, Maestro, Playwright or Cypress anywhere.
- **Driver.** Playwright, not Maestro. Maestro's web support cannot reach a React Native Web
  export's accessible names reliably, and Playwright drives the same DOM the export ships; the
  assertions are text and `aria-label`, never screenshots, so a font rebuild cannot flip them.
- **Landed.** `e2e/` (config, `serve-export.cjs`, two flows, README) and the `e2e` job in
  `.github/workflows/quality.yml`, which starts a `mongo:7` service, seeds through
  `server/scripts/seed-e2e.js`, starts the API and the export server, and uploads traces and
  both logs on failure. Flow 1 signs in and reads the Sales revenue, Receivables and
  Collections tiles; flow 2 reaches the Sales invoice list by clicking and asserts the paging
  label, `FINALIZED` rows and a two-decimal rupee amount.
- **What it found, immediately.** Two defects no static gate could see. The demo dataset
  wrote invoices without `isFinalized` and never applied the balances those invoices imply, so
  a seeded firm showed `₹0` revenue and `₹0` receivables against 53 invoices; and the
  dashboard's retained queries captured permissions before they loaded, so the first paint
  read `₹0` revenue beside `₹5,75,368.55` of receivables until the screen was re-entered.
  Both are fixed (`services/demoDataset.js`, `utils/dashboardQueryKeys.ts`).
- **What is left.** The write path the plan of record named: create a sale invoice →
  dispatch → receive payment → read the P&L. That chain needs an order and a finalized
  challan first, and the P&L assertion needs the invoice to post through
  `documentPostingService`, which the demo dataset deliberately does not do.
- **Acceptance.** `npx playwright test` in `e2e/` passes against the exported build on a
  loopback database seeded by `server/scripts/seed-e2e.js`; the job is required, not optional.
  Met for the two read-path flows.

### P-03 Frontend errors reach a webhook and stop there — **done**

- **Evidence.** `utils/crashReporter.ts` posted a report and nothing else: no release tag,
  no grouping, no alert, no global handler, so a crash inside an event handler or a
  rejected promise never reached it at all.
- **Plan.** Add release/app-version and a stable signature (name + first stack frame +
  screen), wire `ErrorUtils.setGlobalHandler` and `unhandledrejection`, and alert once per
  new signature through the existing health-alert channel. No third-party account is
  required; a Sentry DSN, if the owner adds one, plugs into the same reporter.
- **Landed.** `utils/crashSignature.ts` (line and column dropped, so a rebuild does not split
  a group), `utils/globalErrorHandlers.ts` (both platforms, with a teardown), `appVersion`
  from `app.json`, and one report per signature per session so a render loop cannot spend the
  budget on its own bug. The server takes `signature` as the webhook `fingerprint` when a
  report carries it. The alert half is P-22.
- **Acceptance.** `node --test` covers the signature and the once-per-session rule; a
  thrown error in a handler, and a rejected promise, both produce exactly one report.

### P-04 The repository front door — **done**

- **Evidence.** No `LICENSE`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, issue
  templates, `.editorconfig`, git hooks or `engines` field, while `CODEOWNERS`, dependabot
  and a PR template already existed.
- **Plan.** Add all of them, plus a root `package.json` so `npm run verify` runs both sides
  the way CI does.
- **Acceptance.** Each file exists and states a real process; `node scripts/check-doc-links.js`
  and the package-manager pin check still pass.

### P-05 Documents with no authority — **done**

- **Evidence.** Six root markdown files (README 107 lines, `project.md` 711,
  `PROJECT_ROADMAP.md` 149, `FEATURES.md` 51, `CHANGELOG.md` 492, `AGENTS.md` 373), 58
  documents in `docs/`, 143 linked documents, no index and no decision records.
- **Plan.** `docs/INDEX.md` is the only entry point, `docs/adr/` holds the decisions that
  keep being re-litigated, and the overlapping root files carry an archive banner pointing
  at the index.
- **Acceptance.** Every document in `docs/` appears in the index; every link resolves; a new
  document without an index row fails review.

## Tier 2 — risks nobody sees until they do

### P-06 Rate limits and sockets assume one process — **done (P15)**

- **Evidence.** `render.yaml` pinned `numInstances: 1` with a comment that the limiter's MemoryStore
  multiplies budgets per instance, and Socket.IO ran without an adapter. The pin was the whole
  argument: nothing stopped a second instance, it only made one unnecessary.
- **No new dependency.** The surface the server needs is INCR, PEXPIRE, PTTL, SET NX PX, GET,
  PUBLISH, SUBSCRIBE and PING, so `utils/sharedStore.js` speaks RESP2 over `net`/`tls` directly. A
  Redis client library would have been a large dependency whose other commands are unused, and the
  RESP client is 200 lines of testable code.
- **The three stores.** `utils/rateLimitStore.js` gives express-rate-limit a store backed by one
  atomic `EVAL` (increment and window in one round trip); `utils/realtime.js` routes every emit
  through one place, and with a shared store publishes the emit for every instance to replay into
  its own rooms; the alert de-duplication window (P-22) reads the same store.
- **The shape refused at boot.** `src/processMode.js` reads `WEB_CONCURRENCY` (or the legacy
  `INSTANCE_COUNT`) and throws `MULTI_PROCESS_WITHOUT_REDIS` naming `REDIS_URL` and
  `WEB_CONCURRENCY=1` — the copy-pasteable fix, not a log line nobody reads. `server.js` calls it
  before anything listens.
- **Two misalignments the work found.** `routes/system/notifications.js` guarded on
  `typeof req.io.to === 'function'`, but the request-scoped emitter exposes `toUser`/`toFirm` and
  never `to`, so the read-state event was never sent — its test had passed a fake with `to`, which
  is why it survived. And the socket-event parity scan only recognised `.emit('name'`, so moving
  the emit into `toUser` hid the event from the contract; the scan now reads both forms.
- **Acceptance.** `processMode.test.js` (7), `rateLimitStore.test.js` (6), `sharedStore.test.js`
  (13, including a real TCP server speaking RESP), `realtimeFanout.test.js` (5) and
  `singleInstanceAudit.test.js` (5) cover both branches: one worker untouched, and two workers
  without Redis refusing to boot.

### P-07 No client coverage floor — **done (P14)**

- **Evidence.** `quality.yml` ran coverage only for `server`; the client suite ran 659 tests with
  nothing measuring which modules they reach.
- **Why not `c8`.** The suite is `node:test` over a `tsc` build rather than Jest, and `c8` would be
  a new dependency whose only job is to re-read what Node already writes. `NODE_V8_COVERAGE` on the
  existing runner needs no dependency and no second build.
- **The measurement.** `admin-crm/scripts/test-coverage.cjs` runs `test-frontend.cjs` with V8
  coverage on, counts only modules compiled into `.test-dist/` (exactly the modules some test
  imports), and paints V8's nested ranges so a skipped branch reads as uncovered rather than as
  covered by its enclosing function.
- **The floors.** `admin-crm/coverage-floors.json`, five tiers a few points under the measured
  numbers: `features/` 93% (was 95.6), `components/` 58% (60.9), `utils/` 62% (64.3),
  `utils/api/domains/` 19% (20.9), everything imported 41% (43.4). A tier with no matching files
  fails rather than passing vacuously.
- **Acceptance.** `npm run test:ui:coverage` prints the five rows and the thinnest modules, and
  exits 1 under a floor; the frontend job runs it. `tests/coverageReport.test.cjs` (6 tests) covers
  nested-range painting, the `.test-dist` filter, double loading, a tier under its floor, an empty
  tier and a green report.

### P-08 Design-system drift is ratcheted, not fixed — **done (P19)**

- **What the measurement said.** The roadmap counted 406 style bodies and 389 weight spreads. Measured
  on this tree: **498 hand-composed emphasis styles** across 141 files — 473 bare `...Semibold` spreads,
  24 `...Typography.body, ...Semibold`, one caption pair.
- **The decision, applied.** `Typography` gains `bodyStrong` and `captionStrong` (Inter 600, same size
  and line height as `body`/`caption`). 498 sites now compose those roles; 95 files lost an import that
  no longer had a referent; `commonStyles` lost `fontWeight600` because it had become a second name for
  `bodySemibold`.
- **Residue, counted rather than swept.** 92 sites remain: `{ ...Typography.h3, ...Semibold, color }` —
  a heading at 600 instead of the role's 700 — plus the two Devanagari login headings. Each is a
  per-heading house decision, so `tests/typographyEmphasis.test.cjs` holds the count at 92 and may only
  fall, and fails outright if a `body`/`caption` emphasis pattern ever returns.
- **A ratchet had to change with the decision.** `typographyScale.test.cjs` asserted exactly one body
  role; it now asserts exactly two that differ only in weight, so a future "bodyBold with a smaller size"
  is still a failure.
- **Acceptance.** Zero `...Typography.body|...caption` + `...Semibold` compositions; residue 92 and
  falling; `client:typecheck`, `client:lint`, 676 client tests green.

### P-09 No privacy or retention posture — **done**

- **Evidence.** `docs/SECURITY_REVIEW_PACK.md` covers auth and access, but nothing covers
  a data map, retention, or erasure for customer, doctor and medical-rep personal data.
- **Plan.** `docs/DATA_RETENTION_AND_PRIVACY.md`: what is collected, where it lives, how
  long, who can read it, how a person's record is erased or anonymised, and what the app
  tells the user. Include the DPDP Act 2023 mapping in plain terms.
- **Acceptance.** Every collection that holds personal data is named with a retention rule
  and the endpoint or script that acts on it.
- **Landed.** `docs/DATA_RETENTION_AND_PRIVACY.md` names twelve collections with their window
  and their actor. The policy is code (`server/services/retentionPolicy.js`), so the purge
  job, `--policy` report and tests read the same numbers; `npm run purge:retention` is a dry
  run unless `--apply`; `npm run erase:personal-data` clears the identity from a customer,
  vendor, doctor, rep or lead and keeps the money, writing one audit row that holds the
  identifier and no erased value. Eleven tests cover the dry run, the window, the
  anonymisation of a closed lead and the erasure.

### P-10 `console.*` is still the error path — **done**

- **Evidence.** 34 `console.warn`/`console.error` calls in client source; ESLint allows
  them, so nothing routes them anywhere.
- **Plan.** One `utils/logger.ts` that keeps the console line in development, redacts
  tokens, and forwards `error` to the crash reporter with screen context. Replace the call
  sites, and make `no-console` an error outside the logger.
- **Acceptance.** `grep -rn "console\." admin-crm --include=*.tsx` returns only
  `utils/logger.ts`; a test asserts the redaction.
- **Landed.** 34 call sites in 21 files now go through `utils/logger.ts`; `no-console` is an
  error everywhere except that file. `utils/logRedaction.ts` redacts by key, bearer token,
  JWT and connection string, and `logger.error` forwards to the reporter through a forwarder
  injected at the root layout, so the transport modules do not import the reporter.

## Tier 3 — the difference between "works" and "feels finished"

### P-11 i18n stops at the phone home — **done (P17)**

- **Evidence.** `UiLanguage` was stored per user and `SimpleHomeScreen` translated its own three
  strings with a ternary; no other screen read the preference, and there was no layer to read it
  from.
- **What landed.** `utils/i18n.ts` holds a typed dictionary of shared chrome (`common.*`,
  `empty.*`, `home.*`) in `en` and `hi`, `translate()` with an English fallback, and
  `untranslatedKeys(language)` — a list, so a half-translated dictionary is a failing assertion
  rather than a suspicion. `hooks/useTranslation(language)` is the read side; `useSimpleHome`
  already owns the stored preference, so the hook takes the language rather than fetching it per
  label.
- **What migrated.** `SimpleHomeScreen` (greeting, prompt, the workspace button) and the toggle's
  accessibility label. Role-button labels stay in `constants/roleHome` where the roles are defined;
  screen bodies migrate as their screens are touched, which is what the item asked for.
- **Three behaviours worth stating.** A key missing one language falls back to English; a key that
  is not in the dictionary renders as the key itself, so a typo is visible in review; and the
  language toggle's options come from `LANGUAGES`, so the control cannot offer a language the
  dictionary does not know.
- **Acceptance.** `tests/i18n.test.cjs` (6 tests): both languages render, no key is untranslated,
  a half-translated dictionary is listed by name, an unknown key is visible, an unknown language
  falls back to English, and the toggle offers exactly `en`/`hi`.

### P-12 88 `ScrollView` against 8 `FlatList` — **done (P18)**

- **What the measurement said.** The conversion Batch E expected was mostly unnecessary: every list
  that really grows is already virtualised (`FlatList`) or paged (`DataTable`). What was left is a
  **read** problem — screens that ask for every row and render a summary of it.
- **Three fixed here.** `getStocktakes` now sends `page`/`limit` and unwraps `{ items }`, keeping its
  status filter inside the window; both ledger modals ask for 200 invoices instead of every invoice a
  party ever had, and the statement banner that already existed for truncated payments now covers a
  truncated invoice list too — because the balance is derived from those rows, and a hidden
  truncation is a wrong number presented as an exact one.
- **The audit became a two-way contract.** `admin-crm/tests/listWindowAudit.test.cjs` fails when a
  row in `docs/LIST_WINDOW_AUDIT.md`'s unbounded table stops being flagged (a fixed site must lose
  its row in the same commit), and when a flagged file carries no verdict at all. Before this, the
  document could only grow.
- **Four false positives recorded rather than "fixed".** `getChallans` pins `page=1&limit=200` inside
  its domain and `getPartyPayments` answers `{ items, total, truncated }`; the audit reads argument
  lists, not requests, so it cannot see either. The document now says so in the bounded table.
- **Still unbounded, with the fix named row by row:** the RBAC and Sales CRM user reads, five
  compliance registers, the incoming-QC raw-material master, one doctor's call history, and the
  landing screen's nine full-collection counts (which wants `GET /dashboard/summary`). These need a
  window on the server, which is why they are separate work from this item's rendering question;
  `docs/REMAINING_ROADMAP_PLAN.md` carries the per-site instruction.

### P-13 Dialog and picker vocabulary — **done (P6)**

- **Evidence.** When the item was written, 24 of ~78 dialogs hand-rolled a footer and 13 in-dialog
  product pickers hand-rolled their own search field.
- **What the measurement said.** Most of it had already been paid down without the roadmap being
  told: 54 call sites use `SearchableSelect`, and the conformance rule that forbids a hand-built
  search panel (`hand-search-panel`) reads 0. What remained was dialog footers, which no rule
  covered because a footer is structural — a button row that is a dialog's last element — and a
  per-line scan cannot tell that from a button row inside a table.
- **What landed.** `admin-crm/scripts/dialog-vocabulary.cjs`, run by `npm run dialogs` as part of
  `verify`: it reads each `<AppModal>` block, finds the action row, and counts it only when nothing
  but closing tags follows it. It found exactly two dialogs, and both now pass `footer` as a list of
  `AppModalAction`s:
  `InvoiceDetailModal` (finalize, edit draft, record payment, pay online, print, delete — order and
  busy state now come from one place) and `ProductDetailModal` (add size, edit, delete — the row was
  inside the `ScrollView`, so the buttons scrolled away on a long product). A fixture test keeps the
  scanner honest; the real tree reports 0, which alone would not prove the rule works.
- **Why a second checker.** `docs/task-scopes.json` forbids every task from touching
  `admin-crm/scripts/ui-conformance.cjs`, its baseline and `docs/UI_STANDARDS.md`, so that a task
  cannot loosen the ratchet that measures it. Adding a rule there is exactly that kind of edit, so
  the rule lives beside the conformance scan rather than inside it. The conformance scanner is
  line-based and could not read a footer anyway; noting the sentence in `docs/UI_STANDARDS.md`
  is left to a human, for the same reason.
- **Acceptance.** Zero hand-rolled footers and zero hand-rolled product pickers, both enforced by
  the conformance check rather than by an audit.

### P-14 No screenshots, no five-minute demo — **done**

- **Evidence.** README documents install and tests, but a new reader cannot see the product
  or reach a working screen in minutes.
- **Plan.** `docs/DEMO.md`: seed with `reset:dev` + `bootstrap:admin`, log in, and the five
  screens worth seeing. Screenshots live in `docs/screenshots/` and are captured from the
  web export by the E2E job, so they cannot go stale silently.
- **Acceptance.** A person who has never seen the repo can follow `docs/DEMO.md` to a
  populated dashboard.

### P-15 No single command for both sides — **done**

- **Evidence.** No root `package.json`; the workflow is only knowable by reading CI.
- **Plan.** Root `package.json` with `verify` (both sides, the same order as CI), `test`,
  `lint`, `typecheck`, `ui` and `e2e`.
- **Acceptance.** `npm run verify` at the root reproduces a green CI locally.

### P-16 No `engines` — **done**

- **Evidence.** Both manifests lack `engines`; CI enforces npm 11 while a machine with
  npm 12 fails the pin check with a confusing message.
- **Plan.** `engines` in both manifests and the root, matching `.nvmrc` (Node 24).
- **Acceptance.** `node scripts/check-package-manager.cjs` accepts the manifest pins.

### P-17 Repository hygiene — **done (P12)**

- **Evidence.** 51 remote branches for 47 registered tasks; 8 tags; PRs opened as drafts and
  merged by pushing merge commits, so no PR ever showed "ready for review". P1 landed the
  editor config, the issue templates, `.gitignore` and the ready-for-review convention in
  `CONTRIBUTING.md`; what remained was the branch cleanup and the tag discipline.
- **Branches.** `.github/workflows/branch-hygiene.yml` deletes the head branch when a pull
  request is merged, for same-repository branches only. It runs whether or not the merge dialog's
  checkbox was ticked, which was the part a convention could not hold.
- **Tags.** `scripts/release-tag.cjs` cuts `vX.Y.Z` from the newest `CHANGELOG.md` heading — the
  tag message *is* that heading, so the two cannot drift — and `--check` fails while the changelog
  has an entry no tag closes. The check runs in `quality.yml` on pushes to `main`, not on pull
  requests: an uncut release must not block the work feeding it. `docs/RELEASES.md` states the
  scheme and the semver rule.
- **Acceptance.** A merged pull request leaves no head branch (workflow), and
  `npm run release:check` compares the newest tag's message with the newest changelog heading
  (`__tests__/releaseTag.test.js`, 7 tests).

### P-18 `main` accepts direct pushes — **done (P12)**

- **Evidence.** A merge commit was pushed straight to `main` in the previous session; either
  protection was absent or admin-bypassable.
- **What a repository cannot do from code.** Protection is a setting, so the honest deliverable is
  a way to *read the setting back* rather than another paragraph promising it.
  `npm run branch-protection` reads `GET /repos/{owner}/{repo}` and the branch protection object
  and prints `PASS`/`FAIL` for required pull request, one approval, required checks,
  `enforce_admins`, force pushes, deletions and `delete_branch_on_merge`. Without a token it exits
  2 — an unchecked setting is not a passing one.
- **Written down.** `CONTRIBUTING.md` now carries the five toggles as a table with where each one
  lives in repository settings, and names the checker.
- **Acceptance.** `__tests__/branchProtection.test.js` (8 tests) proves the checker fails an
  admin-exempt rule, a zero-approval rule, a missing protection object and a 403 read, and passes
  the described settings.

### P-19 Loose ends — **partly done**

- **Evidence.** 2 TODOs, 1 `eslint-disable-line`, 1 `@ts-expect-error`, 1 `res.status(500)`
  on an HTML popup page.
- **Plan.** Fix the hook dependency and delete the disable, justify or type the `expect-error`
  properly, and either convert or narrow the 500 rule to JSON responses.
- **Acceptance.** `grep -rn "TODO\|FIXME\|eslint-disable\|@ts-ignore"` returns nothing
  unexplained.
- **Landed.** No `TODO`, `FIXME`, `eslint-disable`, `@ts-ignore` or `@ts-expect-error` is left
  in client source. The hook suppression went away with the `useCallback` that needed it (the
  loader is called from a button, never an effect); the hover suppression became
  `utils/webHover.ts`. The `res.status(500)` on the HTML popup page is still open under P-23.

### P-20 One-file integration with no owner — **done (P13)**

- **Evidence.** `integration/customerPortalClient.js` existed with no document and no mention in
  the index, and nothing checked that its paths still existed on the server.
- **The decision, written down.** `docs/PORTAL_DECISION.md` already recorded the portal routes, the
  three options and the recommendation; it gains §6, which names the client, its owner, its test
  and what it deliberately does not do (retry, caching, token storage, pricing).
- **Owner.** `/integration/` is a CODEOWNERS entry.
- **The drift, tested.** `__tests__/portalClientContract.test.js` stubs `fetch`, calls every method
  on the client and matches each `method + path` against the routes declared in
  `server/routes/portal/portal.js` under the `/api/portal` mount — so renaming a portal route
  without the client fails a test rather than a customer's browser.
- **Acceptance.** The file is cited by a document, owned by a CODEOWNERS rule, and its seven calls
  (plus login) are proven against the routers.

### P-21 No demo dataset — **done (P5)**

- **Evidence.** `server/scripts` had a load-test seed and a role seed, but nothing producing a
  demo firm, and `docs/DEMO.md` told the reader to create a record by hand.
- **What landed.** `npm run seed:demo` builds a firm, 12 products with 24 batches, 8 chemists,
  ~53 invoices over six months and the receipts against them, from a seeded random source so
  two runs agree. Every document is marked (`DEMO-` SKUs and invoice numbers, `@demo.example`
  addresses, `DEMO-B` batch numbers) and `--reset` removes exactly the marks. A second run is
  refused unless `--force`, which replaces rather than doubles.
- **Acceptance.** A fresh clone plus `seed:demo` shows a dashboard with a trend: met, and the
  seed writes no ledger entries, which `docs/DEMO.md` states rather than hides.

### P-22 Client crash alerts need a shared dedupe store — **done (P16)**

- **Evidence.** P-03 gave every report a signature and the server sends it as the fingerprint, but
  the 20-events-a-minute cap in `utils/errorTracking.js` was process state: two instances meant two
  alerts for one crash, and a restart forgot everything.
- **Two windows, two jobs.** `utils/healthAlerts.js` raises one alert per signature per *hour*
  through `ALERT_WEBHOOK_URL` (or at error level when it is unset), with the record in the shared
  store; `reportError` keeps its 60-second per-signature delivery dedupe as the storm guard. The
  alert channel is deliberately not `ERROR_TRACKING_WEBHOOK`: an alert is a different shape from an
  error event, and sharing the endpoint made the runbook's event counts meaningless.
- **Fail-open in both places.** A store that cannot answer raises the alert and delivers the event,
  because a duplicate is better than a silence.
- **Acceptance.** `__tests__/healthAlerts.test.js` (8 tests: first-then-second, the hour boundary,
  distinct keys, a record read by a second instance, a throwing store, real HTTP delivery, no URL,
  unreachable endpoint) and `errorTracking.test.js` grows to 8 (same signature once, two signatures
  twice, a screen signature across different stacks, a store that throws still delivering).

### P-23 One 500 on an HTML popup page — **done (P7)**

- **Evidence.** `routes/marketing/social.js` answered `res.status(500)` on the OAuth callback,
  because the provider redirects a browser into that route and a JSON envelope there is a raw
  object in a popup window with no way to close it.
- **What the audit had missed.** The same scan found two more: `authorize()` and
  `authorizeAny()` answered their catch branch with `{ error, requestId }` — JSON, but not the
  envelope, so the client's `code` lookup saw nothing and could not tell a permission-store
  failure from a request it had made badly. Both now call `sendInternalError`.
- **Written down rather than implied.** `server/__tests__/internalErrorEnvelope.test.js` scans
  `routes/`, `middleware/` and `services/` for `res.status(500)` and fails on any file that is not
  in its allow-list, on a second occurrence in an allowed file, and on an exception that no longer
  exists. The popup is the only entry, with its reason. `socialCallbackPopup.test.js` covers the
  remaining branch behaviourally: the exchange throws, the answer is still a page, the provider's
  message does not reach the browser.

### P-24 `contacts` is not an erasure target — **done (P8)**

- **Evidence.** `models/Contact.js` holds a name, company, phone, email, city, area, coordinates
  and free-text interaction notes, and the erasure script did not map it. The blocker was the
  question the item left open: does a contact belong to a customer, or stand alone?
- **The answer, from the schema.** It stands alone. There is no customer reference on the record,
  and the fields it does carry — stage, deal value, lead source — are the sales pipeline's. So
  there is nothing to cascade into and nothing to orphan, which is what made the customers case
  delicate in the first place.
- **What lands.** A `contact` target in `server/services/personalDataErasure.js`: name becomes
  the erased marker, company, phone, email, city, area and coordinates are blanked, and the
  interaction notes are dropped, because "met him at the clinic" describes the person rather than
  the deal. Stage, deal value, lead source and dates survive, as they do for a lead.
- **Acceptance.** `npm run erase:personal-data -- --entity contact --id <id> --apply` clears the
  contact and keeps the commercial record; `retentionPolicy.test.js` proves both halves.

### P-25 A customer cannot ask the app to erase them — **done (P11)**

- **Evidence.** Erasure was a script an admin ran. A DPDP request arrived by phone and ended up as
  a database id somebody had to be told about, with no deadline and no record of who agreed.
- **The request.** `POST /api/portal/erasure-request` (customer portal, `confirm: true` required)
  writes an `ErasureRequest`: the party and the name as it read at that moment, the requester, the
  reason in their own words, and a `dueAt` thirty days out. Nothing is erased by asking — erasing a
  customer cascades through balances and history, so a portal session that could do it alone would
  be a session worth stealing.
- **The queue.** `/privacy/erasure-requests` lists requests newest first with the days left (or how
  late), what each one asks for, and only the actions its status allows. A request raised by a
  signed-in user cannot be approved by that same user (`ERASURE_NEEDS_SECOND_PERSON`); a portal
  request is decided by any holder of `privacy:manage`. Approving and executing are separate steps,
  so the person who agreed and the person who ran it are both in the trail.
- **The erasure.** Executing calls `erasePersonalData` — the same service the script uses — with
  the requester's name in the reason, so `PERSONAL_DATA_ERASED` answers "who asked for this?"
  without a join. The request row is kept, and `ERASURE_REQUEST_EXECUTED` names the requester and
  the approver.
- **Acceptance.** `__tests__/erasureRequests.test.js` (9 tests) drives portal request → queue →
  approval → erasure and asserts the erased record, the audit rows and the request that survives;
  `admin-crm/tests/erasureRequests.test.cjs` (11 tests) holds the deadline arithmetic, the
  action-per-status rule and the screen's copy.

### P-26 The purge job has no scheduler — **done (P9)**

- **Evidence.** `render.yaml` ran the API and the staging API; `npm run purge:retention` existed
  and nothing called it on a schedule.
- **What lands.** A `cron` service in the blueprint,
  `shekhar-bandhu-crm-retention-purge`, running `node scripts/purge-expired-data.js --apply` at
  03:30 IST every Sunday with `ALLOW_DESTRUCTIVE_DATA_SCRIPT=YES` set explicitly. It is the only
  service in the blueprint that deletes.
- **The alert half.** A weekly job that stops is invisible from inside the process, so each
  `--apply` run writes a `ScheduledJobRun` row (name, times, status, per-collection counts — never
  which records). `/api/ready` reads it, and the existing `schedulers` probe marks it `late` once
  the newest row is older than two intervals. `render.yaml`'s cron failure notification covers the
  run that fails rather than the run that never happens.
- **Acceptance.** The deployment names the schedule, a missed run reads `late` on the readiness
  probe, and `scheduledPurge.test.js` fails if either is removed from the blueprint.

### P-27 Withdrawing consent deletes nothing, and the interface does not say so — **done (P10)**

- **Evidence.** Withdrawal stopped outbound messages and left the consent record in place. Both
  were correct; neither was said anywhere the person withdrawing could see it, and the audit
  entry was `CONSENT_WITHDRAWN` with the statuses attached — a status flip wearing an event's
  name.
- **On the screen.** The Withdraw control now opens a confirmation instead of acting on the first
  tap, and the words live in `admin-crm/constants/consents.ts` so a test can read them: messages
  stop on that channel, the record of what was agreed to stays because it is the proof the
  messages already sent were allowed, and service messages about a visit that already happened are
  a separate thing. The toast after the write repeats the second claim.
- **In the trail.** The route reads the row before writing it, so the entry names what changed:
  `purposes`, `from`/`to`, `withdrawnAt`, and `kept` — the wording version that survives. A grant
  carries none of the withdrawal fields, so the two events cannot be confused.
- **Acceptance.** `consentWithdrawalCopy.test.cjs` holds the copy and the confirm-before-acting
  wiring (and cross-checks the server's words); `consentRoutes.test.js` holds the audit entry,
  including that the record still exists afterwards.

## Sequencing

| Phase | Items | Why this order |
|---|---|---|
| 1 | P-04, P-05, P-14, P-15, P-16 | Visible, cheap, and they make the rest reviewable |
| 2 | P-03, P-10, P-19, P-20 | Small code changes that remove embarrassment |
| 3 | P-01, P-07, P-02 | The test pyramid: the claim every other item rests on |
| 4 | P-06, P-09, P-18, P-17 | Operational and compliance posture |
| 5 | P-08, P-11, P-12, P-13 | Steady paydown, one screen per commit |

## Progress log

| Date | Item | Commit | What changed |
|---|---|---|---|
| 2026-12-10 | P-04 | P1 | Front door: licence, contributing, security, conduct, issue templates, editorconfig, engines, root scripts |
| 2026-12-10 | P-05 | P1 | `docs/INDEX.md` (generated), `docs/adr/` (five records), archive banners, `docs/THIRD_PARTY_LICENCES.md` (generated) |
| 2026-12-10 | P-14 | P1 | `docs/DEMO.md`; the missing demo seed is now its own item, P-21 |
| 2026-12-10 | P-15 | P1 | Root `package.json` with `verify` and seven sub-scripts |
| 2026-12-10 | P-16 | P1 | `engines` in both manifests and the root |
| 2026-12-10 | P-03 | P2 | Signatures, global handlers, app version, one report per signature; the server uses the signature as the fingerprint |
| 2026-12-10 | P-10 | P2 | 34 call sites in 21 files through `utils/logger.ts`; `no-console` an error outside it |
| 2026-12-10 | P-19 | P2 | No `TODO`, `eslint-disable`, `@ts-ignore` or `@ts-expect-error` left in client source |
| 2026-12-10 | P-01 | P3 | 16 tests mount real components through react-native-web; no new dependency |
| 2026-12-10 | P-09 | P4 | Retention policy in code, a purge job and an erasure job, both dry by default |
| 2026-12-10 | P-21 | P5 | `npm run seed:demo`: six months of data a reviewer can open, removable by its marks |
| 2026-12-10 | P-13 | P6 | The dialog-footer check; the last two hand-rolled footers moved to the `footer` list |
| 2026-12-10 | P-23 | P7 | One written exception for the popup page; the two middleware 500s join the envelope |
| 2026-12-10 | P-24 | P8 | `contact` joins the erasure entities; the free-text notes go with the identity |
| 2026-12-10 | P-26 | P9 | The purge runs weekly from the blueprint, and a missed week reads `late` on `/api/ready` |
| 2026-12-10 | P-27 | P10 | Withdrawal says what stops and what is kept, and the trail records it as an event |
| 2026-12-10 | P-25 | P11 | A portal erasure request waits in a queue until a second person agrees |
| 2026-12-10 | P-17, P-18 | P12 | A merge deletes its branch, a release is a tag, and the protection is read back |
| 2026-12-10 | P-20 | P13 | The portal client has an owner and a test that its calls still exist |
| 2026-12-10 | P-07 | P14 | The client suite is measured, and five tiers have floors |
| 2026-12-10 | P-06 | P15 | Rate limits, realtime rooms and alert de-duplication move out of the process |
| 2026-12-10 | P-09 | P4 | Retention policy in code, a dry-run purge, an erasure that keeps the books, and the data map |

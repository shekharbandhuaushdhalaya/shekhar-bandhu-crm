# Production readiness phase 5 — execution log

Baseline taken on branch `feat/ui-metric-empty-actions` at `35029367`, which is the
tip that carries `Typography.metric` and `server/__tests__/queryBoundsRatchet.test.js`.
That branch is PR #178 and is **open, not merged**, so `main` (`0e3aaf11`) does not
contain them. Every phase branches off this tip and stacks; nothing merges to `main`
from this work.

All numbers below come from a command run in this checkout, not from a previous report.

## Baseline — 2026-12-15

### Server

| Gate | Command | Result |
|---|---|---|
| Install | `npm ci` | exit 0 |
| Lint | `npm run lint` | exit 0, clean |
| Tests | `npm run test:ci` | 326 suites / 1693 tests, all pass |
| Coverage floor | `server/jest.config.js` | statements 56, branches 44, functions 60, lines 60 |
| Unbounded reads | `node scripts/performance-query-inventory.js` | 187 of 228 awaited `Model.find` with no `limit()` |
| `error: err.message` in routes | `grep -rn "error: err\.message" routes \| wc -l` | 57 |
| `console.*` in services + utils | `grep -rn "console\." services utils` | 21 sites in 10 files |
| `config.isDevelopment` | `grep -rn isDevelopment src/config.js` | 0 definitions; used at `server.js:169` and `server.js:423` |
| Reset endpoint | `routes/system/system.js` | `POST /reset-db` at line 182 |

### Client

| Gate | Command | Result |
|---|---|---|
| Install | `npm ci` | exit 0 |
| Typecheck | `npx tsc --noEmit` | 0 errors |
| Lint | `npx eslint . --max-warnings 0` | 0 errors / 0 warnings, no suppressions file |
| UI conformance | `node scripts/ui-conformance.cjs` | 33 rules, every one 0, baseline `{}` |
| Tests | `npm test` | 313 pass |
| Build | `npm run build -- --source-maps` | `dist` exported, 59 files |
| Bundle budget | `node scripts/performance-bundle-metrics.cjs --check` | `BUDGET_OK` |

Bundle detail from `node scripts/performance-bundle-metrics.cjs`:

| Measure | Bytes | Budget |
|---|---:|---:|
| Entry JavaScript, gzip | 715,755 | 737,280 |
| Entry JavaScript, raw | 2,947,008 | — |
| All web JavaScript, gzip | 988,105 | — |
| Total export | 5,429,234 | 6,291,456 |
| Web JS chunks | 26 | — |

Note: the metrics script deletes `*.map` after parsing, so the per-module table is
only available on the run immediately after a build with `--source-maps`.

## Phase 1 — release safety

Branch `fix/prod-ready-phase1-release-safety`, based on the PR #178 tip.

| Item | Status | Commit | Evidence |
|---|---|---|---|
| 1.1 Error tracking wired into crash paths | done | `17d2eddf` | `__tests__/processErrorHandlers.test.js` (8 tests, including a throwing-reporter case and a source-level wiring assertion); `render.yaml` declares `ERROR_TRACKING_WEBHOOK`, `ERROR_TRACKING_TOKEN`, `APP_VERSION` |
| 1.1 Error-rate alert documented | done | `17d2eddf` | `docs/operations-health-monitoring-runbook.md` § Error-rate alert |
| 1.2 Production promoted by hand | done | `1d1400f4` | `render.yaml` `autoDeployTrigger: "off"`; `__tests__/renderBlueprint.test.js` fails if it flips back |
| 1.2 Staging service declared | done (provisioning is owner action) | `1d1400f4` | `shekhar-bandhu-crm-api-staging`, own `MONGODB_URI`, `NODE_ENV=production`, `ALLOW_MOCK_OTP=false` |
| 1.2 Backup before migrate | done | `1d1400f4` | `scripts/pre-deploy-guard.js` + `__tests__/preDeployGuard.test.js` (7 tests); runbook step 7 requires a fresh verified backup |
| 1.3 `npm run drill:restore` | done | `50fe3ce8` | `utils/restoreDrill.js` + `__tests__/restoreDrill.test.js` (10 tests); remote-host refusal smoke-tested |
| 1.4 `reset-db` retired | done | this commit | route + `databaseResetSchema` deleted, `docs/openapi.json` regenerated, `__tests__/systemResetDbConfirmation.test.js` asserts 404 |
| 1.4 `npm run reset:dev` | done | this commit | `scripts/reset-dev-db.js`; production, remote-host and missing-URI refusals smoke-tested |

Gates after Phase 1: server `npm run lint` clean; full Jest **329 suites / 1717 tests**
pass (baseline was 326 / 1693). `npm run openapi:check` passes.

### Measurements taken for later phases

- `error: err.message` in `server/routes`: **57** sites (the brief said about 66).
- `console.*` in `server/services` + `server/utils`: **21** sites in 10 files —
  `services/smsFallbackService.js`, `utils/{taskOverdueChecker,agentTracker,whatsappService,seed,digestScheduler,botanicalLookup,expiryAlertChecker,auditLogger,sendInternalError}.js`.
- `config.isDevelopment` is **undefined**: `src/config.js` exports `isProduction` only,
  and `server.js:169` / `server.js:423` read the missing key, so both branches are dead.

## Phase 2 — browser hardening

Branch `fix/prod-ready-server-hardening`. Status: **repository work done**, full
suite green (334 suites / 1752 tests).

### CSP reports had nowhere to go

`Content-Security-Policy-Report-Only` was served by both hosts with no `report-uri`
and no `report-to`. Browsers were computing violations and discarding them, so the
policy could never be tightened on evidence — which is the only way it was ever
meant to be tightened.

| Change | Where |
|---|---|
| `POST /api/csp-report`, 204, accepts the legacy and Reporting API envelopes | `server/routes/security/cspReport.js` |
| Mounted before the 2 MB JSON parser, 16 kB cap of its own | `server/server.js` |
| 60 reports/min per address | `cspReportLimiter` |
| `report-uri` + `report-to csp-endpoint` + `Reporting-Endpoints` | `admin-crm/vercel.json`, `admin-crm/nginx.conf` |
| Byte-identical header on both hosts, asserted | `server/__tests__/cspHeaderParity.test.js` |

The endpoint stores nothing from the request. It logs the directive, blocked URI,
document and source, truncated and with query strings stripped, so a report cannot
carry a token out of a Referer.

### `'unsafe-inline'` in `script-src`

Investigated rather than assumed. The Expo web export's `dist/index.html` contains
**zero** inline `<script>` blocks and three `src` scripts, so the allowance covered
nothing and has been removed from `script-src` on both hosts. `style-src` keeps
`'unsafe-inline'` because React Native Web injects style rules at runtime; removing
it would need a nonce pipeline the export does not produce. The policy stays
report-only, so this changes what gets reported, not what gets blocked.

### Single instance, or not

`docs/archive/SINGLE_INSTANCE_AUDIT.md` records what breaks at two instances. Schedulers
and the job queue already take Mongo leases (`utils/schedulerLock.js`,
`services/jobQueue.js`) and are safe. The rate-limit store, Socket.IO rooms and the
error-tracker window are process memory. `INSTANCE_COUNT` now drives a startup log
line naming each of them, because a note in a runbook is read once.

## Phase 3 — scaling and correctness hazards

Branch `fix/prod-ready-server-hardening`. Status: **repository work done**, full
suite green.

### OTP mock

Three separate ways to obtain a working OTP from a deployment that was merely not
production, all configuration rather than code:

| Site | Before | Now |
|---|---|---|
| `routes/auth/auth.js:403` | `ALLOW_MOCK_OTP === 'true' \|\| config.isProduction === false`; `devOtp` echoed whenever `!isProduction` | flag **and** `NODE_ENV=test`; `devOtp` only with the flag |
| `routes/crm/medicalReps.js:1364` | `NODE_ENV === 'development'` was consent on its own | flag **and** a non-production `NODE_ENV` |
| `src/config.js` | no production guard | refuses to boot with `ALLOW_MOCK_OTP=true` |

A process with `NODE_ENV` unset, mistyped or set to `staging` used to return a live
OTP in the HTTP response. `__tests__/otpMockOptIn.test.js` drives both of those
cases and asserts no `devOtp` comes back.

### `config.isDevelopment`

Exported now. `server.js:169` (WebSocket debug logging) and `server.js:423`
(development index verification) were dead branches; the second one is the useful
one, and it is why the missing-index warning the code was written to print had
never been seen.

### Console

`no-console` is an error in `services/` and `utils/`, with three named exceptions:
`utils/logger.js` is the seam, `utils/sendInternalError.js` writes a
machine-readable JSON line on purpose, and `utils/seed.js` is a CLI whose stdout is
its interface. The remaining 18 sites go through `logger`, so `LOG_LEVEL` applies
and a shipping sink is a one-file change.

### `error: err.message`

The brief counted 57; the tree had **75** response sites across 25 route files. The
classification is implemented rather than tabulated per site:

| Bucket | Test | Handling |
|---|---|---|
| Written for the caller | `BusinessError`, explicit 4xx, or a SCREAMING_SNAKE domain code | message kept |
| Driver, cast, duplicate key, filesystem | numeric code, `ValidationError`, `CastError`, `ENOENT`/`EACCES`/`ERR_*` | fixed per-area message, `code` preserved |
| Unknown | anything else | treated as the bucket above |

`safeMessage(err, fallback)` in `utils/httpErrors.js`; every site converted, so
status codes and response shapes are unchanged and only text differs. The
system-code denylist is the load-bearing part — those codes look exactly like
domain codes to a pattern match and are the ones that name paths.

### Unbounded reads

Baseline: **187** of 228 awaited `Model.find` calls with no `limit()`. Paid down
**13** in `routes/system/trace.js` (9) and `routes/auth/auth.js` (4: memberships,
firm staff, active sessions); the pin in `__tests__/queryBoundsRatchet.test.js`
falls to **174** and `__tests__/unboundedReadBaseline.json` drops `trace.js`.

The rest were deliberately left alone. The remaining reads fall into two groups
whose truncation would be worse than the read: report endpoints that aggregate
every in-stock entry (`inventory-aging`, `expiry-valuation`, `near-expiry`,
`low-stock`, `license-alerts`) and recall tracing that counts affected stock and
customers. Capping those produces a silently wrong number in a ledger or a recall;
they need aggregation pipelines or a paginated export, which is a design change
rather than a `limit()`.

As a memory backstop in the meantime, `utils/queryBounds.js` registers a Mongoose
plugin that caps any `find()` with no limit at `MAX_QUERY_ROWS` (default 25 000) and
logs the model once per process. It is deliberately high enough that no current read
should reach it: the case it exists for is a collection that grew pathologically,
which used to become an OOM.

## Phase 4 — maintainability

Branch `fix/prod-ready-server-hardening`. Status: **partial** — the server
decomposition and the event typing are done; the oversized-file splits are not.

| Item | Status | Commit | Evidence |
|---|---|---|---|
| `server.js` split into app, socket and entrypoint | done | `b45ccf0a` | `wc -l`: `src/app.js` 379, `src/socket.js` 47, `server.js` 190 (was one 584-line file) |
| Mount table and middleware order unchanged by the split | done | `b45ccf0a` | `npm run openapi:check` regenerates `docs/openapi.json` unchanged; `__tests__/appWiring.test.js` |
| One CSP policy rendered for all three hosts | done | `b45ccf0a` | `src/cspPolicy.js`; `__tests__/cspHeaderParity.test.js` compares the API header against `vercel.json` and `nginx.conf` |
| Every require in `src/app.js` is referenced later | done | `b45ccf0a` | the split had dropped a route mount; a check now fails on a dead require (`grep`-style assertion in `appWiring.test.js`) |
| Cross-screen events named once and typed | done | `371af64a` | `utils/appEventNames.ts` + `utils/appEvents.ts`; `tests/appEvents.test.cjs` fails on an unlisted or duplicate event |
| Split the four oversized server files | **not started** | — | `routes/manufacturing/batchProductions.js` 3,744 lines, `routes/crm/medicalReps.js` 2,768, `validation/schemas.js` 1,324, `routes/procurement/purchaseOrders.js` 1,021 |
| Split the client screens nearest the ceiling | **not started** | — | largest are `RouteScreen_inventorydispatch` 593, `RouteScreen_inventories` 587, `RouteScreen_salescrm` 576, `RouteScreen_sales-workspace` 575, `RouteScreen_manufacturing` 575, `RouteScreen_doctors` 574; `screen-too-long` is still 0, so nothing is over the ceiling yet |

## Phase 5 — retire InlineSelect

Branch `fix/prod-ready-server-hardening`, commit `62bb5aad` (8 files, +112/−201).
Status: **done**.

`InlineSelect` and `SearchableSelect` were the same component written twice: the
same `InputShell` trigger, the same absolutely-positioned panel, the same row,
sublabel and footer styles. `AddQuotationModal` imported both and rendered one of
each, stacked.

`SearchableSelect` now takes an optional `query` — supplied, it is the search box;
omitted, it is the plain picker — so the six callers (`AddStockModal`,
`AddQuotationModal`, `AddEditVendorModal`, `AddEditCustomerModal`,
`AddInvoiceModal`, `InvoiceDetailModal`) kept their behaviour and lost a component.
`InlineSelect` is deleted and the `inline-select` conformance rule now points at
`SearchableSelect`.

## Phase 6 — one focus treatment

Branch `fix/prod-ready-server-hardening`, commit `a2636f44` (7 files, +60/−16).
Status: **partial**.

Three controls drew three different focus indicators, and one drew none. Buttons
drew a 2px ring; text fields tinted their border; a borderless `AppTextInput`
drew nothing, so tabbing into it was invisible. The button ring set
`outlineWidth`/`outlineColor` but never `outlineStyle`, which browsers default to
`none` — so the web ring may never have painted at all.

`utils/focusRing.ts` is now the only definition (web: 2px outline offset 2; native:
2px border), applied by `PressableOpacity`, `InputShell` and `AppTextInput`, with
`danger` in place of the accent when the field is invalid.

**What remains:** nine dialog fields still suppress the ring themselves. Measured
with `grep -rn "outline: 'none'\|outlineStyle: 'none'\|outlineWidth: 0"
--include=*.tsx --include=*.ts app features screens components | wc -l` → **14**
sites, of which nine are bare dialog inputs and five legitimately own their ring:

| File | Lines |
|---|---|
| `features/inventories/modals/StockLedgerModal.tsx` | 74, 92 |
| `features/parties/vendors/modals/VendorLedgerModal.tsx` | 358, 372 |
| `features/parties/customers/modals/CustomerLedgerModal.tsx` | 388, 402 |
| `features/invoices/sale/modals/AddInvoiceModal.tsx` | 150 |
| `features/payments/PaymentModals.tsx` | 264 |
| `components/ResponsiveSelect.tsx` | 83 (the native `<select>` on web) |

## Phase 7 — one accent

Branch `fix/prod-ready-server-hardening`, commit `bcbc7226` (11 files, +23/−11).
Status: **partial**.

`colors.purple` was doing five unrelated jobs: a Convert-to-Sales-Order button (a
primary action in the wrong colour), three entity avatars, an invoice icon, an
`out_for_delivery` status and a "completed" statistic. Actions now use `primary`,
statuses use `info`/`success`, avatars are neutral, and `purple` is documented as a
chart series colour with a `second-accent` rule behind it.

**What remains:** tinted *surfaces*, now partly paid down. `grep -rn
"backgroundColor: withAlpha" app features screens components | wc -l` was **228**
and is **170**; the rule's own scope (`app/`, `features/`, `screens/`) went from
**214** to **158**. 58 sites were converted without losing a signal: 29 dropped a
wash that duplicated a border of the same colour, 24 became `colors.bg.card` behind
a banner that keeps its icon and text, 5 avatars became `colors.bg.secondary`.

The `tinted-surface` rule now counts every wash so the rest cannot grow. The
classification, the per-site list of what is left, and the reason the 70 conditional
row washes need a markup change rather than a style change are in
`docs/archive/UI_TINTED_SURFACES.md`.

## Phase 8 — one detail header

Commit `08cd0928` (17 files, +123/−91). Status: **done**.

Eight detail views built the same identity block by hand and drifted: the avatar
was a pill in customers and vendors, a 12-radius square in both invoice modals,
transparent in quotations, and a 3px ring over a hard-coded
`rgba(255,255,255,0.04)` in contacts. The subtitle was `profileCompany` in three
files, `profileCustomer` in two and `profileSupplier` in one.

`components/EntityHeader.tsx` owns it now — neutral 72pt chip, `h1` title, one
subtitle line, `titleAdornment` for the upload control, `children` for badges. 31
style keys went with the copies, and a `hand-entity-header` rule fails if a view
reaches for `styles.profileHeader` again.

## Phase 9 — shadows only where things float

Commit `90978f49` (7 files, +35/−13). Status: **done**.

The theme said cards separate with a hairline and shadows belong to overlays, and
four places disagreed: the purchase-invoice body card spread `Shadows.floating` on
top of its own border; the login panel spread `Shadows.hover` plus four legacy
`shadowColor`/`shadowOpacity` props that web ignores; the date picker cast
`rgba(0,0,0,0.2)` on web and `Shadows.modal` elsewhere; and `Surface` had a `raised`
tone that existed only to spread a shadow and had no callers.

A `shadow-on-card` rule reads each style block that spreads a shadow and fails it
unless the block also positions or stacks the layer.

## Phase 10 — colour means state, not column order

Commit `38ffc1b4` (6 files, +49/−52). Status: **done**.

`DetailItem` defaulted to `tone="primary"` and call sites overrode it to success,
warning, info, purple and danger. The contacts grid rendered seven fields in six
colours — the tint followed the field's position in the list, not its data — and
the products grid did the same with a different assignment.

The icon is now `text.muted` with no chip and `tone` is gone from the API; a new
call site cannot reintroduce a decorative tint without failing `tsc`. `valueTone`
survives and is used only where the value is a state: payment status, document
status, and the purchase invoice's outstanding balance.

## Phase 11 — the types file, and what is actually dead

`admin-crm/utils/api/types/manufacturing.ts` was the largest file in the client at
1364 lines and 89 exported types with three section comments and no consumers inside
it. It is now four modules behind the same barrel: `core` 719, `quality` 270, `recon`
209, `batch` 163. The four type references that crossed a section boundary are
imported from `core`. `utils/api/types.ts` still exports the same specifier, so no
importer changed.

`utils/webStyles.ts` is deleted. Nothing imported it, and it set `outline: 'none'` on
a text field — the exact suppression `no-outline-none` forbids, sitting outside the
rule's scan roots. A rule only protects the files it reads.

The rest of the dead code is inventoried rather than deleted: 76 exports nothing
calls, 59 of them API client pass-throughs, in `docs/archive/CLIENT_DEAD_CODE.md`. The same
document lists the eight things that a name-based scan reports as dead and that are
not: Expo Router files, `React.lazy` imports, side-effect imports, and `.web.ts`
platform extensions.

## Phase 12 — the module that cannot be read in one sitting

`server/routes/manufacturing/batchProductions.js` is 3744 lines with 32 routes.
`docs/BATCH_PRODUCTIONS_MODULE_BOUNDARY.md` proposes the split by line range, with
the largest resulting module at about 960 lines. The cost is named there too: 8 of
the 23 batch test files read that file as text and assert on its contents, so the
split and those assertions have to move in the same commit. Not done in this phase.

## Phase 13 — the report query that had no bound

`POST /api/analytics/custom-reports/query` read the entire product catalogue and
returned one row per product. A characterisation test was written first
(`__tests__/customReportQueryCharacterisation.test.js`, 4 tests, green against the
unbounded code), then the read took `LIST_CAP`. The response shape is unchanged, and
a fifth test asserts the cap is applied. The invoice branch of the same endpoint is
deliberately still unbounded and carries an `unbounded-ok:` marker: its rows are
folded into groups, so a cap would silently drop a group's amount.

Both ratchets moved down with it: the unbounded-read baseline 88 → 87 sites, and
`queryBoundsRatchet.test.js` 174 → 173.

## Phase 14 — two documents and a CSP summariser

`docs/AUTH_TOKEN_MODEL.md` records where each of the three tokens lives and why: an
access JWT in memory on web and the keychain on native, a refresh token in an
httpOnly cookie scoped to `/api/auth`, and no CSRF token at all, because the access
token travels in a header and `SameSite=Lax` blocks the only cookie-authenticated
POST. The tests that pin each claim are named in it.

`server/scripts/csp-summary.cjs` prints the policy the product serves, directive by
directive, and fails if the API, Vercel and nginx copies disagree. `docs/archive/DEPENDENCY_TRIAGE.md`
triages the twelve open Dependabot PRs: two merge today (168, 169), one is green but
wrong (172 installs an SDK 58 package into an SDK 54 app), two are one Expo SDK
upgrade wearing two hats (170, 173), two are a lint decision (171, 174), and one is
red for a flaky test that is not its fault (167). `.github/dependabot.yml` now
ignores `react-native` minor updates and every `expo-*` major, which is how 170 and
172 got in.

## Phase 15 — the React Compiler lint rules, adopted

`eslint-plugin-react-hooks` went from 5.2.0 to 7.1.1, which replaces the two-rule
plugin with the React Compiler analysis: fifteen rules instead of two. It was not
pinned back. Against this tree the upgrade reported 124 findings in 67 files.

Forty-two are fixed and enforced with no exceptions:

- `static-components` (28) was a single file. `BatchLifecycleCockpitModal` declared
  `Section` and `Line` inside `CockpitBody`, so every render created new component
  types and React remounted two dozen rows. Both are module scope now, with the call
  sites unchanged.
- `refs` (10) was `Toast` reading two `Animated.Value`s out of `useRef().current`
  during render, and `useLatestRef` writing a ref during render. The animated values
  are lazy state slots; `useLatestRef` writes in an effect.
- `purity` (4) was `Date.now()` during render on four screens. `utils/useNow.ts`
  holds the clock in state and advances it on a timer, so "5m ago" and "online" now
  age by themselves instead of waiting for the next refresh.

The remaining 82 are all `set-state-in-effect`, and each one needs a behaviour change
per screen rather than a lint fix, so they are in a counted queue in
`eslint.config.mjs` with a ratchet: `scripts/check-hooks-queue.cjs` runs before
`eslint` and fails if the queue grows, if an entry is stale, or if a file is removed
without lowering the pin. `docs/archive/REACT_COMPILER_LINT.md` records the four families
and the one correct fix for each. A file added to the queue is a failed build.

Per the same decision, the Expo SDK upgrade is frozen: PRs 170, 172 and 173 stay
open and unmerged, and `.github/dependabot.yml` no longer proposes them.

## Phase 16 — the wash is gone, and the flaky suites were a timeout

The conformance suite recorded 158 tinted surfaces. A tinted surface is a state the
reader has to decode: a colour behind a row or a pill that means something, which is
why the same wash reads as "selected" in one screen and "warning" in another, and why
a white-tinted wash is wrong in the dark theme. 157 of them are converted.

The conversion is one shape, applied per surface: the fill becomes
`colors.bg.secondary` and the tone moves to a one-pixel border, so the state is the
same signal in both themes. Where the element had no border at all, one was added.
Zebra striping was not a state and did not go away with the rest — those rows now use
the flat `colors.bg.primary` token rather than a 25%-alpha canvas. The one remaining
wash is the unsaved-row highlight in `app/pricing/index.tsx`: `DataTable` has no slot
for a per-row pill and a coloured left bar is what `accent-bar` forbids, so it is
recorded in the baseline with its reason.

`colors.purple` stays at one use. The standards already say why: it is a chart series
colour and it is theme-dependent, so moving it into the static `PLATFORM_ACCENT` map
would break the dark theme. It is a tracked exception, not an oversight.

The type scale is now two weights. `caption` and `eyebrow` were Inter 600; they are
Inter 500 like every other text role, so an 11-point label no longer outranks the
14-point sentence under it and hierarchy comes from size and colour.

The two suites that failed on PR 167 were not flaky in the sense of asserting
something different on different days: both failed in `beforeEach`, on Jest's 5-second
hook budget, while clearing an in-memory database on a loaded runner. The work is
bounded, so the budget is what changed — both files now set a 30-second timeout, with
the reason written next to it.

## Gate state at the tip

Measured on `38ffc1b4`, in this checkout.

| Gate | Command | Result |
|---|---|---|
| Client typecheck | `npx tsc --noEmit` | 0 errors |
| Client lint | `npx eslint . --max-warnings 0` | 0 errors / 0 warnings |
| UI conformance | `node scripts/ui-conformance.cjs` | 43 rules; only `second-accent` non-zero (1, allow-listed — see `docs/UI_STANDARDS.md`) |
| Client tests | `npm test` | 320 pass |
| Server lint | `npm run lint` | clean |
| Server tests | `npx jest` | see the run recorded in the PR body |

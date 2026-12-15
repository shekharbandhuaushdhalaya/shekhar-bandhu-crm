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

`docs/SINGLE_INSTANCE_AUDIT.md` records what breaks at two instances. Schedulers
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

_Not started._

## Phase 5 — retire InlineSelect

_Not started._

## Phase 6 — one focus treatment

_Not started._

## Phase 7 — one accent

_Not started._

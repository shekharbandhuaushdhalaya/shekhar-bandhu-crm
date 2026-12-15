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

_Not started._

## Phase 3 — scaling and correctness hazards

_Not started._

## Phase 4 — maintainability

_Not started._

## Phase 5 — retire InlineSelect

_Not started._

## Phase 6 — one focus treatment

_Not started._

## Phase 7 — one accent

_Not started._

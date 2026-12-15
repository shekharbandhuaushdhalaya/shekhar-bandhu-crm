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

_Filled in as items land._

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

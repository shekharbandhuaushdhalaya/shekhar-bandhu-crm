# Enhancement log

What each phase changed, and only what a command proved. Numbers below were measured on
`origin/main` at `10db3656` before any phase work started.

## Baseline (measured 2026-12-16, before Phase 1)

| Measure | Value | Command |
| --- | --- | --- |
| Free-text unit fields on models | 14 fields in 12 model files | `grep -rnE "^\s*(unit\|uom\|formulationBasisUnit\|baseUnit)[A-Za-z]*: *\{ *type: *String" server/models \| wc -l` |
| Models with their own approval fields | 16 | `grep -lE "approvalStatus\|pending_approval\|approvedBy" server/models/*.js \| wc -l` |
| References to `models/Account` | 0 | `grep -rl "models/Account'" server \| wc -l` |
| COGS arithmetic outside the ledger | 5 mentions, no posting | `grep -rniE "cogs\|costOfGoods" server/services server/routes` |
| API mounts in `server/src/app.js` | 103 | `grep -oE "app\.use\('/api[^']*'" server/src/app.js \| sort -u \| wc -l` |
| Mounts with no client reference | 38 | see note below |
| Unbounded reads ratchet | 173 | `grep -nE "UNBOUNDED_READS *=" server/__tests__/queryBoundsRatchet.test.js` |
| `ui-conformance`: tinted-surface | 1 in 1 file | `node admin-crm/scripts/ui-conformance.cjs` |
| `ui-conformance`: second-accent | 1 in 1 file | same |
| `ui-conformance`: every other rule | 0 | same |

Note on the 38 unreferenced mounts: a mount counts as unreferenced when its path segment
does not appear anywhere in `admin-crm/utils/api`. Several are server-only by design —
`/api/portal`, `/api/portal/auth`, `/api/public/*`, `/api/csp-report`, `/api/docs`,
`/api/notifications`, `/api/system/idempotency-reconciliation`. The rest are Phase 5 work.

`AGENTS.md` states the unbounded-read ratchet is 187 and that the client test runner is
`node --test` over `tests/*.test.cjs`; the ratchet file itself says 173, and
`npm test` in `admin-crm` runs 337 tests. The AGENTS.md numbers are stale; the measured
ones are above.

## Phase 1 — ledger correctness: cost of goods sold and inventory relief

Branch `ws/phase1-ledger-costing`. Design and the decisions the accountant must confirm:
`docs/LEDGER_COSTING_DESIGN.md`.

Status of each item, with the evidence:

| Item | Status | Evidence |
| --- | --- | --- |
| 1.1 costing design doc | done | `docs/LEDGER_COSTING_DESIGN.md` |
| 1.2 COGS behind `LEDGER_COGS_ENABLED` | done, default off | `server/services/cogsService.js`; hooks in `services/challanInventoryService.js`, `services/salesReturnService.js`, `routes/inventory/compliance.js`; accounts 5040/5050 in `migrations/chartOfAccounts.js` |
| 1.3 shadow report, no journals | done | `GET /api/accounting/cogs/shadow-report`, `GET /api/accounting/cogs/status`; `__tests__/cogsShadowReport.test.js` (7 tests) |
| 1.4 one profit figure | done at document level; order margin stays an estimate by construction | `routes/sales/salesIntelligence.js#/margin-report` now costs through `cogsService.productCostIndex` and reports `uncostedLines`; `GET /api/accounting/cogs/summary` reads the ledger when the flag is on and the projection when it is off |
| 1.5 property tests | done, DB suite runs here | `__tests__/cogsPosting.test.js` (14 tests, mongodb-memory-server) |
| 1.6 money alignment, `toMinor` | done | `__tests__/ledgerMoneyAlignment.test.js` (8 tests) |

Costing method: **lot cost** — the rate recorded on the lot that was actually issued,
copied onto the Challan item at posting. No average, no FIFO, and a lot whose
`purchaseRateBasis` is `unknown` is never guessed: it is excluded from the journal and
counted in `uncosted`.

Journals added, all flag-gated, idempotent on `(sourceType, sourceId)`, period-lock
respected, reversals only:

| Event | Debit | Credit | Source type |
| --- | --- | --- | --- |
| Sale Challan posted | 5040 Cost of goods sold | 1230 Finished goods stock | `challan_cogs` |
| Sales return posted | 1230 Finished goods stock | 5040 Cost of goods sold | `sales_return_cogs` |
| Stock write-off | 5050 Stock written off | 1230 Finished goods stock | `write_off_cogs` |

Transfers post nothing. No GRN posting is implemented: the codebase has no GRN document,
so the double-count risk the brief anticipated does not exist yet. The design doc records
what a future GRN would need (a GRNI clearing account).

What 1.4 does **not** claim: an `Order` does not reference the lots that will serve it, so
order-level margin cannot equal the ledger by construction. What is proven is that the
ledger cost of sales for a window equals the shadow projection for the same documents
(`__tests__/cogsShadowReport.test.js`), and that inventory relief in the ledger equals the
sum of issued lot costs over a randomised sequence (`__tests__/cogsPosting.test.js`).

Ratchets: unbounded reads 173 → 172 (the margin report's `InventoryEntry.find` gained a
limit in the same commit).

Gates run on this branch:

| Gate | Result |
| --- | --- |
| `cd server && npm run lint` | clean |
| `cd server && npx jest --forceExit` | 357 suites, 2031 tests, exit 0 |
| `cd server && npm run openapi` | regenerated, 502 operations |
| `cd admin-crm && npx tsc --noEmit` | clean |
| `cd admin-crm && npx eslint . --max-warnings 0` | clean |
| `cd admin-crm && node scripts/ui-conformance.cjs` | unchanged: tinted-surface 1, second-accent 1, everything else 0 |
| `cd admin-crm && npm test` | 337 tests, 337 pass |

Nothing in `admin-crm` changed in this phase; its gates are recorded because the brief
requires them before a commit.

## Phase B — bounded reads, one set of documents, and a test list that cannot go stale

Branch `ws/phaseB-production-readiness`. Measured on `origin/main` at `39ade392` before any
change: 45 living documents in `docs/` with no archive and no link check, hot-collection
unbounded reads 84 across 30 files, 357 server suites / 2031 tests, 59 client test files of
which only the 56 named in `scripts/test-frontend.cjs` were executed, and README test counts
maintained by hand.

| Item | Status | Evidence |
| --- | --- | --- |
| B1 unbounded reads capped on the hot collections | done | caps live in one place, `server/utils/queryLimits.js` (`LIST_CAP` 500, `MASTER_LIMIT` 5000), beside the existing `utils/pagination.js` and the `queryBounds` mongoose plugin; limits applied in `routes/finance/financialReports.js`, `routes/portal/portal.js`, `routes/sales/invoices.js`, `routes/sales/orders.js`; ratchet 84 → 80 sites, still 30 files |
| B2 regression test for the cap | done | `server/__tests__/queryBoundsPhaseB.test.js`, 33 tests; `server/__tests__/helpers/mockQuery.js` gives a chainable, thenable query mock so `.limit()` can be asserted instead of assumed |
| B3 stale documents archived, living ones corrected | done | 26 documents moved to `docs/archive/`, 45 → 19 living; `docs/OPERATION_COVERAGE.md` gains a per-item status table naming the model, route and test that prove each row |
| B4 link and count checks in CI | done | `scripts/check-doc-links.js` (cited paths and `.md` links), `scripts/update-readme-counts.js --check`, both run by the `docs` job in `.github/workflows/quality.yml` |
| B5 raw error text no longer reaches a 400 | done | route-level `res.status(400).json({ error: err.message })` sites: 0. The two remaining matches are inside `utils/httpErrors.js`, where a `ValidationError` or a coded domain error is the message the caller must act on, and the file says so |
| B6 client test runner cannot skip a file | done | `admin-crm/scripts/test-frontend.cjs` discovers `tests/*.test.cjs` instead of naming 56 of them; `admin-crm/tests/docConsistency.test.cjs` fails when README counts and the tree disagree |
| B7 three client test files that never ran | done | `screenReliability.test.cjs` revived (9 tests, rewritten against `useRetainedQuery`/`useRetainedList`), `dashboardManufacturingDateRange.test.cjs` converted to `node:test` and pointed at `features/dashboard` (4 tests), `receivableAgeingDateRange.test.cjs` deleted because `accountsCockpit.test.cjs` already asserts the same request shape |
| B8 one-off refactor scripts removed | done | 10 scripts under `admin-crm/scripts/` (`add-imports`, `extract-*`, `prune-imports`, `wire-props`, `replace_shadows`, `inline-audit`) plus `admin-crm/scratch_features.md` deleted; nothing in the tree referenced them, and `grep` over `*.md`, `*.json`, `*.cjs`, `*.yml` finds no citation |

Gates run on this branch:

| Gate | Result |
| --- | --- |
| `cd server && npm run lint` | clean |
| `cd server && NODE_OPTIONS=--max-old-space-size=8192 npx jest` | 358 suites, 2064 tests, exit 0 |
| `cd server && npm run openapi:check` | `docs/openapi.json is current` |
| `cd server && node scripts/measure-unbounded-reads.js` | 80 sites across 30 files, matches the ratchet file |
| `cd admin-crm && npx tsc --noEmit` | clean |
| `cd admin-crm && npx eslint . --max-warnings 0` | clean |
| `cd admin-crm && node scripts/ui-conformance.cjs` | every rule 0; `second-accent` is now 0, so its baseline entry is empty |
| `cd admin-crm && npm test` | 360 tests, 360 pass, from 59 discovered files |
| `node scripts/update-readme-counts.js --check` | current: 358 server suites, 59 client test files |
| `node scripts/check-doc-links.js` | 6 documents' cited paths exist, 78 documents' `.md` links resolve |

Merge order: this branch is cut from `origin/main` and describes production posting as absent,
because that code lives on `ws/phaseA-production-ledger`. If Phase A merges first, change that row
in `docs/OPERATION_COVERAGE.md` back to "partial — behind `LEDGER_PRODUCTION_POSTING_ENABLED`" and
cite `server/__tests__/productionPosting.test.js`; it is the only intentional overlap between the
two branches.

What this phase does **not** claim: the remaining 80 unbounded reads are not fixed. They are
counted, ratcheted, and named in `server/__tests__/unboundedReadBaseline.json` so a later
change cannot add to them silently. `routes/analytics/analytics.js` (6) and
`routes/sales/salesFlex.js` (7) hold the largest shares and need a page-shape decision, not a
one-line limit.

The client runner change is the reason the test counts moved by more than the new tests: on
`main`, three files on disk were never executed, and two of them could not run at all
(`describe`/`expect` globals under `node:test`). Their assertions are now either rewritten
against the current screens or removed where another test already covers the same behaviour.

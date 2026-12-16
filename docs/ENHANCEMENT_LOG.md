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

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
| 1.1 costing design doc | | |
| 1.2 COGS behind `LEDGER_COGS_ENABLED` | | |
| 1.3 shadow report, no journals | | |
| 1.4 one profit figure | | |
| 1.5 property tests | | |
| 1.6 money alignment, `toMinor` | | |

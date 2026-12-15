# A module boundary for `routes/manufacturing/batchProductions.js`

`server/routes/manufacturing/batchProductions.js` is 3744 lines and declares 32
routes. It is the largest server module and the only one where a reader cannot hold
the shape of the file in their head. This is a proposal; no code changed for it.

## What the split must preserve

1. `module.exports` stays an Express `Router` mounted at the same base, because
   `src/app.js` mounts it and 15 test files `require('../routes/manufacturing/batchProductions')`
   and mount the returned router.
2. Every route keeps its own `authorize`/`authorizeAny`, its `idempotency` and its
   `validate(...)` in the same order. Permission drift inside this file would be a
   security change, not a refactor.
3. Route paths do not change, so `/api/manufacturing/batches/...` keeps resolving.

## The boundary

`batchProductions.js` becomes the composition file: it requires the six modules
below, mounts each at `/`, and exports the router. Everything else moves verbatim,
by line range, into `routes/manufacturing/batch/`.

| New module | Routes it owns | Lines moved |
|---|---|---:|
| `batch/creation.js` | `POST /`, `GET /`, `GET /preview`, `POST /planning/aggregate-sufficiency`, `GET /reconciliation/material-consumption` | 376-602 |
| `batch/stages.js` | `POST /:id/line-clearance`, `PATCH /:id/line-clearance/:clearanceId/verify`, `PATCH /:id/approve-bmr`, `PATCH /:id/stage/:stageIndex`, `PATCH /:id/stage/:stageIndex/verify` | 974-1445 |
| `batch/completion.js` | `PATCH /:id/complete`, `PATCH /:id/qc-tests`, `PATCH /:id/qc-approval`, `PATCH /:id/release` | 1446-2407 |
| `batch/correction.js` | `PATCH /:id/correct`, `PATCH /:id/cancel` | 2408-2533 |
| `batch/insight.js` | `GET /genealogy/search`, `GET /:id/cockpit`, `GET /:id/genealogy`, `GET /:id/bmr-report`, `GET /:id/coa`, `GET /analytics/yield-variance`, `GET /job-work-summary` | 2534-3283, 3464-3507 |
| `batch/documents.js` | `PATCH /:id/documents`, `DELETE /:id/documents`, `POST /:id/label-reconciliation`, `PATCH /:id/label-reconciliation/:itemId/verify`, `GET /:id/label-reconciliation-report` | 3203-3463 |
| `batch/jobWork.js` | `POST /:id/job-work/dispatch`, `POST /:id/job-work/receive` | 3508-3636 |
| `batch/esign.js` | `POST /:id/stages/:stageIndex/dual-esign`, `PATCH /:id/batch-qr/revoke` | 3637-3743 |

Largest module after the split: `batch/completion.js` at about 960 lines, and the
composition file at about 80. That is a file a reviewer can read in one sitting.

## The real cost, which is the tests

8 of the 23 batch test files do not mount the router — they read the source as text
and assert on it:

- `batchCancellationReadParallelism.test.js`
- `batchRecallReleaseRace.test.js`
- `batchReleaseReadParallelism.test.js`
- `bmrDualSignatureConcurrency.test.js`
- `bmrTraceabilityReadParallelism.test.js`
- and 3 more that name `batchProductions.js` in a `read(...)` path

Each of those assertions ("the release route awaits both reads with `Promise.all`",
"the dual signature runs inside one transaction") would have to point at the module
that now owns the route. That is 8 files to edit in the same commit, and it is the
reason the split is a planned change rather than a quick one: the tests pin
implementation detail *by file path*.

Doing the split without touching them would leave 8 tests reading a file that no
longer contains what they assert, so the commit has to move the assertions and the
code together.

## Order of work

1. Create `batch/` and move `creation.js` first: 5 routes, no text-reading test
   asserts on them. `npm test` must stay green with no test edits.
2. Move `insight.js` and `documents.js`: read-only or additive routes.
3. Move `completion.js` and `correction.js` together with the 8 text-reading test
   paths, in one commit.
4. Move `stages.js`, `jobWork.js`, `esign.js`, and reduce `batchProductions.js` to
   the composition file.

Each step ends with the full server suite green (335 suites, 1761 tests at the time
of writing).

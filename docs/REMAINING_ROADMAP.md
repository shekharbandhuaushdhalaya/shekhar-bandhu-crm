# Remaining roadmap: what is left after this programme

Two tables. The first is what changed, with the evidence. The second is what is still open, with
the work that closes it and who can do it. Nothing here is aspirational: a row marked delivered has
a check in the gates, and a row marked open does not.

## 1. Before and after

| Area | Before | After | Evidence |
|---|---|---|---|
| Deployment blueprint | env entries with no value; a key missing from one service | every entry carries a value; staging carries no production-only key; a test keeps it that way | D0, `server/__tests__/renderBlueprint.test.js` |
| Money paths | campaign spend changed a number on a campaign and posted nothing | spend is a document; it posts only behind `LEDGER_CAMPAIGN_SPEND_POSTING_ENABLED`; every posting path is classified by a parity test | D1, `server/__tests__/ledgerFlagSafety.test.js` |
| One-off writes | unknown — nobody had listed them | 11 stock writes, each with the record it leaves; money has one writer (`server/services/ledgerService.js`); the set is ratcheted | D2a, D2b, `docs/ONE_OFF_WRITES.md`, `node scripts/one-off-writes.cjs --check` |
| Ledger flags | six, undocumented in one place | six, each with a default, an owner question and an account mapping | `docs/CHARTERED_ACCOUNTS.md` |
| Access | roles known in code only | every permission and every role default in one table, generated from the catalogue | `docs/ACCESS_MATRIX.md`, `node scripts/generate-access-matrix.cjs --check` |
| Screens | known by walking the app | 55 top-level routes with what each moves and who it is for | `docs/FEATURE_MATRIX.md` |
| Documents | scattered | the documents in this folder and a generated index | `docs/INDEX.md` |

## 2. Still open

| # | Item | Closes it | Owner |
|---|---|---|---|
| 1 | Entry bundle is 735,601 B gzip against a 600 KiB target (the 737,280 B ceiling is met) | code-splitting the shell further; `npm run bundle` prints the size and `npm run budget` is the gate | engineering |
| 2 | Production or COGS, not both | the accountant picks one (`docs/IMPLEMENTATION_PLAN.md` section 3) | accountant |
| 3 | Stocktake variance account | 5050, or a dedicated account | accountant |
| 4 | MR incentive timing | expense on record, or on payment | accountant |
| 5 | End-to-end tests cover the read path only: sign-in → dashboard money, and the invoice book (`e2e/`, 2 flows). The write path (invoice → dispatch → payment → P&L) is still unbuilt | the write flow, on the same harness (`docs/REMAINING_ROADMAP_PLAN.md`, P-02) | engineering |
| 6 | Screen-level render tests are thin — primitives mount, screens do not | mount one money screen per surface with a fake API (`docs/PROFESSIONALISATION.md`, P-01) | engineering |
| 7 | 156 of 260 `find` calls are unbounded on collections that grow with every transaction (`node server/scripts/measure-unbounded-reads.js`; 2 on hot collections, both totals reads) and six screens still ask the server for every row (`docs/LIST_WINDOW_AUDIT.md`; the dashboard now asks `/dashboard/summary` for its counts, balances and low-stock rows) | move each grow-only read to an aggregate; the party-ledger pipeline is the worked example | engineering |
| 8 | 269 of 650 server routes have no caller in the client (`docs/API_ROUTE_COVERAGE.md`); most are mobile-only, portal or admin, but the list has never been triaged row by row | triage each route and record why it has no screen, or wire it | engineering |
| 9 | The 44 × 44 touch-target rule is a document, not a gate (`docs/TOUCH_TARGETS.md`); nothing fails when a new control is smaller | a conformance rule over pressable styles with a measured hit area, at baseline 0 | engineering |
| 10 | Support matrix is placeholders | the owner fills the names and numbers (`docs/SUPPORT_MATRIX.md`) | owner |
| 11 | Customer portal exists on the server and nowhere else | a decision: ship the app, or unmount the routes (`docs/PORTAL_DECISION.md`) | owner |
| 12 | Realtime events are emitted and never heard; DLT templates are not enforced on send; automation rules are seeded off; eleven mounts have no client reference | one connectivity slice per finding (`docs/CONNECTIVITY_AUDIT.md`, F1–F4) | engineering |
| 13 | 48 typed API functions have no caller | delete, or wire the screen that needs them (`docs/UNUSED_API_FUNCTIONS.md`) | engineering |
| 14 | Client error reporting has no sink configured | set the endpoint, or accept that the phone's crashes go nowhere | ops |
| 15 | Pilots D6 (feedback) and D7 (doctor/MR/accountant) have not run | run them and move the Status line (`docs/pilots/d6.md`, `docs/pilots/d7.md`) | owner |
| 16 | Per-warehouse stock accounts | a decision, then a migration | accountant |

## 3. The order that costs least

1. Items 2, 3 and 4 — decisions, not work; they unblock every ledger flag.
2. Item 14 — one environment variable, and it turns a silent failure into a diagnosable one.
3. Item 7 — the dashboard aggregate first, because it removes ten reads rather than paging them.
4. Item 5 — one end-to-end flow, because it is the only thing that would catch a broken
   sign-in-to-ledger path.
5. Items 1, 6, 8, 9, 12, 13 — engineering, in the order each surface is next touched.
6. Items 10, 11, 15, 16 — owner work, whenever the owner is ready.

## 4. What this programme did not do

It did not turn a single ledger flag on. That is deliberate: the flags exist so the accountant can
choose, and a programme that turns them on has made the choice for them.

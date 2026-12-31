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
| Sibling navigation | two rows asked the same question: the shell's `WorkspaceSwitcher` and `SectionNav` inside `Screen` both rendered the current group's pages, so every office page showed its thirteen siblings twice | `WorkspaceSwitcher` is the only row; `SectionNav`, its four `sectionNav={false}` opt-outs and the lookup only it used are gone | D4, `tests/workspaceRoutePills.test.cjs` |
| Touch targets | a 44-point rule written in `docs/TOUCH_TARGETS.md` and enforced by a grep a person had to remember to run; six controls had drifted under it | `touch-target-small` in `scripts/ui-conformance.cjs` reads zero, and it fails on a pressable whose own height is below 44 unless the tag declares `hitSlop` | D4, `docs/TOUCH_TARGETS.md` |

| Write contracts | a closed Zod schema silently drops every key it does not name, so a handler reads `undefined` and answers 400 or stores a blank. Three features were dead: a manual stock receipt could never name its source (`INVENTORY_RECEIPT_SOURCE_REQUIRED` on every call), a contact's stage change through `PUT /contacts/:id` changed nothing, and an MR expense note was stripped before it reached the model. A campaign could not set its platform, audience or dates either | every `validate(schemas.X)` site now names the keys its handler reads, the enum sets are read off the model, and `__tests__/schemaModelContract.test.js` fails on a new key a closed schema strips or an enum the two disagree on | `server/__tests__/schemaModelContract.test.js`, `server/__tests__/inventoryEntryManualContract.test.js` |
| Transaction prologue | a transaction whose first two commands were `Promise.all`-ed session-bound reads sent `startTransaction` twice, and mongod answered the loser with `117 ConflictingOperationInProgress` — so a manual stock receipt and an expired-stock write-off failed on every call, not intermittently | the prologue of both handlers is sequenced; `__tests__/transactionPrologue.test.js` posts both through the real routers on a replica set and scans `routes/ services/ utils/ middleware/ src/` for the shape returning | `server/__tests__/transactionPrologue.test.js` |

## 2. Still open

| # | Item | Closes it | Owner |
|---|---|---|---|
| 1 | Entry bundle is 735,601 B gzip against a 600 KiB target (the 737,280 B ceiling is met) | code-splitting the shell further; `npm run bundle` prints the size and `npm run budget` is the gate | engineering |
| 2 | Production or COGS, not both | the accountant picks one (`docs/IMPLEMENTATION_PLAN.md` section 3) | accountant |
| 3 | Stocktake variance account | 5050, or a dedicated account | accountant |
| 4 | MR incentive timing | expense on record, or on payment | accountant |
| 5 | End-to-end tests cover the read path (sign-in → dashboard money, the invoice book), the whole sales write path — quick sale → draft challan → finalize → invoice → finalize invoice → revenue on the P&L — the settlement half, where a receipt moves the Payments total, both dashboard tiles and the trial balance by exactly its amount, and the purchase half, where a bill recorded from the Purchasing screen finalizes and raises the trial balance by its gross (`e2e/`, 5 flows). Payment runs, credit notes and the factory write path are unbuilt | the same harness on the payment-run and note paths (`docs/REMAINING_ROADMAP_PLAN.md`, P-02) | engineering |
| 6 | Screen-level render tests are thin — primitives mount, screens do not | mount one money screen per surface with a fake API (`docs/PROFESSIONALISATION.md`, P-01) | engineering |
| 7 | 151 of 261 `find` calls have no `limit()` (`node server/scripts/measure-unbounded-reads.js`; 2 on hot collections, both totals reads: the party-balance reconciliation and the MR commission ledger) and no screen asks the server for every row any more (`docs/LIST_WINDOW_AUDIT.md` reads zero unbounded; `getUsers()` is capped at 1,000 seats server-side and is recorded as bounded). The dashboard's invoice books and campaign book, both expiry registers, the sample-conversion list, the incoming-QC raw-material picker, one doctor's call history and the five compliance registers are done | the two totals reads already stream the register through `eachPage` in pages of 1,000 and carry `totals-ok` markers, so neither holds it in memory; what is left is moving the reduction itself (the balance reconciler, the slab-rate commission) into an aggregation. `GET /api/dashboard/financials`, the party-ledger pipeline and `GET /api/doctors/:id/calls` are the worked examples | engineering |
| 8 | 269 of 650 server routes have no caller in the client (`docs/API_ROUTE_COVERAGE.md`); most are mobile-only, portal or admin, but the list has never been triaged row by row | triage each route and record why it has no screen, or wire it | engineering |
| 9 | Support matrix is placeholders | the owner fills the names and numbers (`docs/SUPPORT_MATRIX.md`) | owner |
| 10 | Customer portal exists on the server and nowhere else | a decision: ship the app, or unmount the routes (`docs/PORTAL_DECISION.md`) | owner |
| 11 | Realtime events are emitted and never heard; DLT templates are not enforced on send; automation rules are seeded off; eleven mounts have no client reference | one connectivity slice per finding (`docs/CONNECTIVITY_AUDIT.md`, F1–F4) | engineering |
| 12 | 48 typed API functions have no caller | delete, or wire the screen that needs them (`docs/UNUSED_API_FUNCTIONS.md`) | engineering |
| 13 | Client error reporting has no sink configured | set the endpoint, or accept that the phone's crashes go nowhere | ops |
| 14 | Pilots D6 (feedback) and D7 (doctor/MR/accountant) have not run | run them and move the Status line (`docs/pilots/d6.md`, `docs/pilots/d7.md`) | owner |
| 15 | Per-warehouse stock accounts | a decision, then a migration | accountant |

## 3. The order that costs least

1. Items 2, 3 and 4 — decisions, not work; they unblock every ledger flag.
2. Item 13 — one environment variable, and it turns a silent failure into a diagnosable one.
3. Item 7 — every screen read is bounded now: the dashboard aggregate, the paged registers, both
   expiry registers and the marketing tab (`GET /api/dashboard/financials`,
   `GET /api/doctors/:id/calls`, the four manufacturing registers,
   `GET /inventory-entries/expiry-alerts`, `GET /raw-materials/expiry-alerts`, and the campaign page
   with its totals envelope). What is left is the two totals reads, which want a `$group` over the
   period rather than a cap.
4. Item 5 — one end-to-end flow, because it is the only thing that would catch a broken
   sign-in-to-ledger path.
5. Items 1, 6, 8, 11, 12 — engineering, in the order each surface is next touched.
6. Items 9, 10, 14, 15 — owner work, whenever the owner is ready.

## 4. What this programme did not do

It did not turn a single ledger flag on. That is deliberate: the flags exist so the accountant can
choose, and a programme that turns them on has made the choice for them.

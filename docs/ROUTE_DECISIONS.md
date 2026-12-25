# Route decisions

`docs/API_ROUTE_COVERAGE.md` counts the routes the admin app never calls: 275 of 650
when this review was written, 276 of 653 after the D-series merged.
That is a fact, not a verdict. This document is the verdict — what happens to each of
them, and why.

## The rule

A route is unreached for one of four reasons, and each has one answer:

| Question | If yes | If no |
| --- | --- | --- |
| Does another route already do this for the same document? | merge or delete the duplicate | next question |
| Does a screen need it? | build the screen | next question |
| Is it called by something that is not the typed client? | move it to the off-app surface in the report | next question |
| Does nothing need it? | delete it | — |

The order matters. Asking "does a screen need it?" first produces a plan to build 275
screens; asking "is it a duplicate?" first produces deletions, which are cheaper and
make the remaining list honest.

## Decisions already settled

### Off-app, not a gap — 2 routes to reclassify

`/api/client-errors` and `/api/csp-report` are posted by the browser, not by the typed
client. They belong beside the webhooks and the portal in the report's off-app table.
Leaving them in the gap list overstates the gap by two and invites someone to "build a
screen" for a crash reporter.

### A duplicate document — `debit-notes`, 7 routes

Two representations of the same document exist:

| | `CreditNote` with `type: 'debit_note'` | `DebitNote` |
| --- | --- | --- |
| Read by the ledger | yes — `partyLedgerPipeline.js` queries `CreditNote` | no |
| Read by GST table 9B | yes — `gstReturnService.js` line 83 filters `CreditNote.type` | no |
| Read by the dashboard COGS | yes — `dashboardFinancialSummary` sums both note types | no |
| Shown in the app | yes — `RouteScreen_credit-notes` totals credit and debit separately | no |
| Written by anything | yes, from the notes screen | **no caller writes it** |
| Routes | `/api/credit-notes` — reached | `/api/debit-notes` — 7 routes, none reached |

`DebitNote` has a model, a full CRUD router, a finalize and a cancel, and a test
(`backlogPhaseA.test.js`) that creates one directly. Nothing in the server creates one,
nothing reads one, and the two places that report debit notes read the other model. The
only live reference is `partyReferenceCounts.js`, which counts them to block deleting a
party — a guard against a document that cannot exist.

Two answers are defensible and they are not compatible:

1. **Delete** `models/DebitNote.js`, `routes/finance/debitNotes.js`, its mount, the two
   counter lines and the Phase A test. Seven routes, one model, one false reference
   count. The document stays where the money already reads it.
2. **Adopt** it: move the notes screen onto `/api/debit-notes`, and teach the ledger, GST
   table 9B and the COGS summary to read it. That is a second source of truth for a
   document that already has one, and it costs three reports.

The evidence favours the first, but it removes work someone did on purpose, so it needs a
decision from the owner rather than a cleanup commit.

## Group 1 — delete or merge, once decided

| Module | Routes | Evidence |
| --- | --- | --- |
| `debit-notes` | 7 | Duplicate of `CreditNote.type`; nothing writes it (above) |
| `tally` | 1 | An export stub. Nothing in the app exports to Tally, and no screen offers it |
| `eway-bills` | 1 | One route, no client call, no screen. GST e-way bill generation is otherwise absent |
| `logistics` | 1 | One route, no client call. Dispatch tracking lives in `dispatches`, which is fully reached |
| `whatsapp-campaigns` | 1 | One route. `campaigns` (12 routes, 10 reached) is the campaign surface that exists |

The last four are single-route stubs: either they are the first line of an integration
that is coming, or they are the remains of one that was dropped. They should be answered
together, not one at a time.

## Group 2 — build, because a screen is missing

These are whole features with no UI. They are ordered by what they would change for a
user, not by size.

| Module | Routes | What a screen would show | Why it matters |
| --- | --- | --- | --- |
| `sales-workflow` | 21 | Schemes, commission rules, commissions, quick sale, returns posting, split payment, availability, policy | The routes include the write paths for scheme and commission money. They exist and no one can reach them |
| `sales-intelligence` | 9 | Customer 360, collections, payment promises, lost sales, action centre, margin report | Collections and promises are the daily work of a distributor's accounts desk |
| `mr-field` | 7 | My day, coverage, focus products, competitors, attribution | Field-force routes with no field-force screen |
| `retention-samples` | 4 | Sample register for stability and retention | Quality and compliance evidence |
| `notifications` | 4 | Notification list and read state | The server raises notifications; the app has no inbox |
| `production-plans` | 3 | Planning board | Manufacturing runs off plans that cannot be created |
| `drip-campaigns` | 3 | Campaign sequences | `campaigns` is reached; sequences are not |
| `loyalty-schemes` | 2 | Scheme list and edit | Pairs with `sales-workflow` schemes |

`sales-workflow` is the largest single decision in this document: 21 routes, all write
paths for money that is not currently reachable. It should be one task with its own
design, not 21 small ones.

## Group 3 — extend a screen that exists

Partial coverage means the screen exists and the route behind a control does not. These
are not new features; they are unfinished ones.

| Module | Reached | Unreached | What is missing |
| --- | --- | --- | --- |
| `medical-reps` | 30 | 35 | DCR, tour plans, leaves, sample bag, scorecard, leaderboard, OTP |
| `manufacturing` | 23 | 18 | CoA create and approve, deviations, line clearance, calibration, training records |
| `batch-productions` | 26 | 12 | Genealogy search, rework, batch close |
| `auth` | 16 | 9 | Password reset, refresh, session list, preferences, WhatsApp OTP |
| `analytics` | 4 | 8 | Saved views and exports behind the analytics screen |
| `inventories` | 1 | 8 | Expiry and reorder alerts, consignment dispatch and settle, ageing |
| `orders` | 4 | 8 | Repeat order, cancellation, partial fulfilment |
| `system` | 3 | 8 | Backup, restore, index verification, job status |
| `mr-incentives` | 4 | 7 | Incentive statements and disputes |
| `recalls` | 1 | 7 | Recall execution, not just the register |
| `stock-movements` | 2 | 7 | Movement corrections and re-post |
| `raw-materials` | 9 | 6 | Material issue and receipt detail |
| `accounting` | 16 | 5 | Unposted documents, journal reversal |
| `invoices` | 6 | 5 | Split payment, credit note from invoice |
| `purchase-orders` | 11 | 5 | Amendment history, supplier acknowledgement |

The pattern: the list is built, the actions on a row are not. `auth` is the exception
worth doing first — password reset and session revocation are the two things a locked-out
user needs.

## Group 4 — the report's own defects

Two reporting changes fall out of this review:

1. `client-errors` and `csp-report` move to the off-app table (above), taking the gap from
   275 to 273.
2. `admin-crm/scripts/list-unused-api-functions.js` printed invented paths —
   `GET /leads:id`, `GET /accounting/unposted:id` — for every function whose request URL
   ends in a query helper rather than a path segment. Fixed here, and the document is
   regenerated. A route list that invents routes is worse than no route list.

## Order of work

1. **Answer the `debit-notes` question.** It is seven routes and one model, and the
   answer decides whether the ledger and GST get a second source of truth.
2. **`auth`, 9 routes.** Smallest group with the highest cost of being absent.
3. **`sales-workflow`, 21 routes.** The largest group and the only one where unreachable
   write paths touch money.
4. **`notifications`, 4 routes.** The server already raises them; a user cannot see them.
5. **Everything in Group 3, as screens are touched anyway** — a control that calls a
   route no one can reach is a bug report waiting to happen.

Group 2's remaining modules are product decisions, not engineering ones. They should be
argued against a customer's request, not against a coverage number.

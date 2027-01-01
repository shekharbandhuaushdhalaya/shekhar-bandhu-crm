# Programme log

One page per workstream: what it covered, what changed, what is switched off, what a person
must do to accept it. Numbers here come from commands, not from memory; each row names the
command that produces it.

## Baseline (2026-12-10, `origin/main` @ `39ade392`)

| Measure | Value | Command |
|---|---|---|
| Mongoose models | 116 | `ls server/models/*.js \| wc -l` |
| Route files over 800 lines | 4 | `wc -l server/routes/**/*.js` |
| Unbounded reads on hot collections | 84 across 30 files | `node server/scripts/measure-unbounded-reads.js` |
| Models that keep their own approval fields | 16 | `grep -rln "approvedBy\|approvalStatus\|approvedAt" server/models \| wc -l` |
| Free-text `unit` fields on models | 12 | `grep -rn "unit: { type: String" server/models \| wc -l` |
| UI conformance, non-zero rules | `second-accent` 1 in 1 file | `node admin-crm/scripts/ui-conformance.cjs` |
| Client tests | 339 pass | `npm test` in `admin-crm` |
| Server tests | 2031 pass in 357 suites | `npx jest` in `server` |

Not measured, because no command measures it honestly: which server mounts have no client
screen. The client builds request paths as suffixes of a base URL, so matching mount strings
to client strings reports every mount as unbuilt. The reliable version is a reading of
`api.requestJson` call sites, which is work for the workstream that adds those screens.

---

## W1 — credit control at dispatch

**Goal.** A party over its limit, past its terms, on hold, or with an expired drug licence
cannot receive goods, and a person who needs an exception can ask for one without leaving
the app.

**What changed.**

| File | Change |
|---|---|
| `server/services/creditControlService.js` | New. Reads the party's position in one aggregation, returns every reason a dispatch is held, finds an existing release, raises one |
| `server/utils/featureFlags.js` | `creditControlMode()` — `off`, `warn`, `block`; off unless the environment says exactly otherwise |
| `server/routes/sales/challans.js` | Gate on challan creation and again on finalize, where stock moves |
| `server/routes/sales/orders.js` | `POST /:id/credit-release` raises a decision; validated body, idempotent |
| `server/services/salesOrderService.js` | Same gate on the Sales Workspace fulfil path, which is the path the screen uses |
| `server/models/SystemSettings.js` | `salesPolicy.blockOverdueDays` |
| `admin-crm/constants/creditControl.ts` | English and Hindi labels for the release flow |
| `admin-crm/utils/creditBlock.ts` | Turns `CREDIT_BLOCKED` into one plain sentence a person can act on |
| `admin-crm/screens/integrated/RouteScreen_orders.tsx` | **Ask to release this order** on the order screen |
| `admin-crm/features/orders/OrderDetailDrawer.tsx` | The button itself |
| `admin-crm/screens/integrated/RouteScreen_sales-workspace.tsx` | A held dispatch reads as a hold, not as "Request failed" |

**Switched off.** `CREDIT_CONTROL_MODE` defaults to `off`. Nothing is checked until the
owner sets `warn`, then `block`. The questions that decide the default are in
`docs/CREDIT_CONTROL_DESIGN.md`.

**Tests.** `server/__tests__/creditControl.test.js` — 29 tests: limit, overdue, hold,
expired licence, warn mode records without blocking, block mode refuses, a release lets the
dispatch through, the same party cannot approve their own release, and all three dispatch
paths (challan create, workspace fulfil, finalize) are covered. Client:
`admin-crm/tests/creditBlock.test.cjs` — 5 tests.

**To accept it.** Work through `docs/pilots/w1.md` with the accountant in the room. The
acceptance that matters: a party over its limit is refused at the gate with a sentence the
counter staff can read, and the owner can release that one order from their phone.

**Known limits.**

- The limit counts open sale invoices only; credit notes and undelivered orders are not
  netted off (see the questions in the design note).
- The party list does not yet warn before a licence expires.
- `Customer.creditLimit = 0` means "no limit set", which is the wrong default for a
  cash-only party; that is question 5 for the accountant.

---

## W2 — the licence register

**Goal.** The firm's own licences — the manufacturing licence, GMP certificate, wholesale and
retail forms — live somewhere a person can see what expires next, instead of in a file. This
is the other half of W1: the credit gate blocks a party with an expired drug licence, and
until now nothing in the product told the firm its *own* licence had lapsed.

**What changed.**

| File | Change |
|---|---|
| `server/utils/licenceStatus.js` | New. One rule for standing: expired on the expiry instant, `expiring_soon` inside 60 days. The stored `status` is a cache of this, never a second opinion |
| `server/routes/manufacturing/drugLicenses.js` | The rule replaces two copies of the same if/else in list and create; new `PATCH /:id` records a renewal (later expiry) or a correction, with an audit entry that says which |
| `admin-crm/constants/licences.ts` | New. Type labels, the standing sentence ("Expired 3 days ago"), and the ordering a person renews in |
| `admin-crm/features/licences/LicenceModal.tsx` | New. Register a licence, or renew/correct one; same dialog, because a renewal *is* a later date |
| `admin-crm/screens/integrated/RouteScreen_licences.tsx` | New. The register: expired first, then soonest expiry, with the sentence under each |
| `admin-crm/constants/routes.ts` | `/licences` under Inventory, `manufacturing:view` to read, `manufacturing:create` to change |

**Why the server recomputes standing.** The list previously trusted the stored `status`
field, which only changed when something wrote it — so a licence that expired overnight read
as "valid" until someone touched the record. The list now derives standing from the expiry
date on every read, and the field is refreshed on write.

**Tests.** `server/__tests__/drugLicenceRegister.test.js` — 8 tests: the boundary at the
expiry instant, the 60-day window at both edges, an unparseable date, the list reporting
standing over a stale stored field, a renewal flipping expired to valid, a correction being
logged as an update rather than a renewal, an unknown licence type, and a missing record.
Client: `admin-crm/tests/licences.test.cjs` — 6 tests on the vocabulary and ordering.

**Known limits.** No document upload in the screen (the model has a `documents` array and the
route does not accept it), and no reminder is sent before a licence expires — the list shows
it, nobody is told.

---

## W3 — the decision engine can be trusted with the approvals

**Why this came before the migration.** `docs/DECISION_COVERAGE.md` step 1 is "migrate the
twelve existing approval fields onto the engine". Doing that first would have moved
correct, race-safe approval paths (purchase requisitions use a conditional update) onto an
engine that had three defects:

1. **`decide()` was read-then-save.** Two approvers pressing Approve at the same moment both
   passed the `status !== 'pending'` check, both saved, and both wrote a `step_approved` log
   line — two signatures for one step. Four eyes became one pair of eyes with two names on
   it.
2. **A policy that could not be resolved turned four eyes off.** `canAct` read
   `policy && policy.fourEyes !== false`, so a decision whose `policyId` pointed at a
   deleted policy, or at another firm's policy under the tenant filter, fell through to
   "any admin, no self-approval check".
3. **The inbox API reported every outcome as 500.** `sendInternalError` ignores
   `err.status`, so "someone else already decided this" reached the approver as
   `500 INTERNAL_ERROR` — the one case where the UI most needs to say "reload, it moved".

**What changed.**

| File | Change |
|---|---|
| `server/services/decisionService.js` | `decide()` is one `findOneAndUpdate` guarded on `{status, currentStep, steps.<n>.status}`; a null result is a 409. Four eyes fails closed when the policy is missing |
| `server/routes/system/decisions.js` | `sendInternalError` → `respondWithError`, so 403/404/409 arrive as themselves |
| `server/__tests__/decisionConcurrency.test.js` | New. Real Mongo (memory server), so the race is real rather than mocked |

**What the tests prove.** Two simultaneous approvals: one fulfilled, one rejected with 409,
one `step_approved` log entry, decision approved once. A second decision after the fact:
refused. Self-approval with no policy: 403. Two-step `mode: 'all'` policy: first approval
leaves it pending at step 2, second approves both. Over HTTP: 409 with
`DECISION_NOT_PENDING`, 404 with `DECISION_NOT_FOUND`, 403 with `DECISION_NOT_YOURS`.

**Left alone deliberately.** An actor whose role is `admin` still bypasses every band. For
an owner-operated firm that is the right default, but it means "the owner can approve
anything" is a policy statement, not a bug — if the owner should be bound by their own
bands, that is a policy field (`adminsBoundByBands`), not a code change.

**Tests.** Server suite **2076 pass in 360 suites** (W2: 2068 in 359; the extra suite is
this one).

---

## W4 — the first flow moves onto the decision engine

**Why purchase requisitions first.** They already had the right behaviour — maker-checker,
a conditional update on approve, a conflict code — which makes them the cheapest flow to
move without regressing anything, and the best proof that the engine can carry a real
approval rather than only the credit-release path it was written for.

**What moved.**

| Where | Before | After |
|---|---|---|
| `PATCH /purchase-requisitions/:id/submit` | flipped status to `pending_approval` | raises a `purchase_requisition` decision with the estimated total, then flips status |
| `PATCH /purchase-requisitions/:id/approve` | maker-checker + conditional update | decides through the engine, then mirrors the outcome |
| `PATCH /purchase-requisitions/:id/reject` | same, with a reason | same, with the reason carried as the decision comment |
| `POST /decisions/:id/decide` | updated the decision only | also mirrors onto the subject record |
| approval queue | requisition listed as a requisition | listed once, as its decision |

The last two rows are the ones that decide whether a migration is real. Approving from the
inbox without a mirror would leave the requisition `pending_approval` forever, so the
requisition screen and the inbox would tell different stories — worse than not migrating.
`services/decisionSubjectSync.js` is the registry that makes the inbox write through to the
record; each flow that adopts the engine adds one line to it.

**New files.** `server/services/requisitionApproval.js` (estimate, raise, mirror),
`server/services/decisionSubjectSync.js` (subject registry), `decisionService.getById`,
`PurchaseRequisition.decisionId`.

**Two defects found while writing the tests, both in the test harness rather than the code
— and both worth recording because they would have hidden the third.**

1. A decision created inside a supertest request came out with `firmId: null`. The cause was
   the test app not doing what `authenticateJWT` does: wrap the rest of the chain in
   `runWithTenant`. Without it, whether a request saw a tenant depended on the async chain it
   happened to inherit. The test now establishes the tenant per request, as production does.
2. The approve route answered self-approval with the legacy
   `REQUISITION_MAKER_CHECKER_REQUIRED` before the engine ever ran, because the maker check
   sat above the decision branch. The engine now answers first when a decision exists — one
   authority, one code.

**What the tests prove** (`__tests__/requisitionDecisionMigration.test.js`, real Mongo):
submitting raises one decision with the right subject, amount (₹25,000) and requester, and
submitting twice does not raise a second; approving approves both records and records the
approver's name; the requester cannot approve their own (`DECISION_NOT_YOURS`, 403);
two simultaneous approvals give one 200 and one 409 with the decision signed once; rejecting
carries the reason to both records; a band naming only `owner` refuses the purchase head and
admits the owner; deciding in the inbox approves/rejects the requisition, and "send back"
leaves it waiting; the queue lists it once.

**Tests.** Server suite **2087 pass in 361 suites** (W3: 2076 in 360). `openapi` regenerated
and current — the approve endpoint gained an optional `comment`, which is now validated
rather than trusted.

**Left for the next flow.** Eleven more approval fields. The next cheapest are supplier
returns and purchase orders: both already answer `PATCH .../approve` with a decision body, so
they need the same four-line treatment plus their own `describe`/`mirror` entry.

---

## W5 — supplier returns move onto the engine

**Why this flow next.** A return is created already waiting (`pending_approval`), so it has
the state the engine needs and nothing had to be invented. It also carries the strongest
existing review rule in the procurement area — a substantive note of at least ten characters,
and a separate substantive reason when rejecting — which is exactly the kind of rule that
should be written once.

**What changed.**

| File | Change |
|---|---|
| `services/decisionService.js` | `createRequest` and `log` accept a `session`, so a request can join the caller's transaction |
| `services/supplierReturnApproval.js` | New: raise, mirror, policy lookup. `valueOf` returns 0 by design — see below |
| `services/decisionSubjectSync.js` | `SupplierReturn` registered, so an inbox decision reaches the return |
| `models/SupplierReturn.js` | `decisionId` |
| `routes/procurement/purchaseOrders.js` | creation raises the decision inside the same transaction; review decides through the engine; legacy maker check kept for records without a decision |
| `services/approvalQueueService.js` | return source excludes rows that carry a decision |

**Two judgement calls, both recorded rather than assumed.**

1. **A return has no value.** It carries `qty` and `unit` but no price, because the debit note
   is raised later. `valueOf()` therefore returns 0 and the bands for `supplier_return` are
   role-based only. Inventing a price from the PO would put a number in the audit trail that
   nobody quoted.
2. **The decision joins the return's transaction.** If the engine cannot record the request,
   the return is not created at all and the operator retries. That is the opposite of the
   choice made for requisitions (where the draft survives and the failure is the approval
   path), and it is right here because a return is created from a GRN rejection that has
   already reserved quantity — a half-created return is harder to clean up than a retry.

**A behaviour kept on purpose.** Records created before this change have no `decisionId`, so
they keep the original maker check, answered *before* the body is judged. That ordering is why
`supplierReturnWorkflow.test.js` still passes untouched on that assertion: a maker who sends
too-short notes gets 403, not 400. The engine answers first only when a decision exists.

**What the tests prove** (`__tests__/supplierReturnDecisionMigration.test.js`, real Mongo):
the decision carries the return, the vendor and the requester; approving records the reviewer
and the notes on both records; rejecting keeps the reason in both places; the requester cannot
review their own (`DECISION_NOT_YOURS`); a band naming only `owner` refuses the purchase head
and admits the owner; two simultaneous reviews give one 200 and one 409; an inbox approval
reaches the return; the queue lists it once.

**Tests.** Server suite **2095 pass in 362 suites** (W4: 2087 in 361). Two unit suites that
mock every model (`supplierReturnWorkflow`, `grnVerification`) now mock the engine service as
well — they test the route's guards, not the engine.

**Purchase orders are deliberately not in this PR.** Their approval is a single step from
`draft` to `approved` with no waiting state, so there is nowhere to hang a decision without
first giving a draft PO a submitted state — which means a status, a screen action, and a queue
entry of its own. Doing it halfway (a band check bolted onto the existing route while the
maker check stays in the route) would leave two authorities for one rule, which is the defect
W3 was written to remove. It gets its own PR.

---

## W6 — purchase orders move onto the engine

**The blocker I named in W5, and how it dissolved.** I said a purchase order had no waiting
state to hang a decision on. That was half right: there is no *submit* step, but the approval
queue has always listed a `draft` order as waiting for approval. A draft PO *is* the waiting
state — the operator's mental model already had it. So creation raises the request, and no
status, screen action or queue entry had to be invented.

**A defect this flow exposed in W3, and the fix.**

Migrating a PO would have taken approvals away from the purchase head. `pickBand` falls back
to `DEFAULT_BAND`, whose only approver role is `admin` — so any flow that adopts the engine
without a configured policy would suddenly answer "waiting on admin" to the very people who
approve it today. Requisitions and supplier returns shipped with that hole in W4 and W5; this
PR closes it for all three.

The rule now: **a decision raised without a policy carries a step that names no role.** The
caller's route permission stays the gate — exactly what it was before the migration — while
four eyes still applies, because that check runs before the role check. `role` is no longer
`required` on a step, and the queue shows a role-free step to anyone holding the permission.

**What changed.**

| File | Change |
|---|---|
| `services/decisionService.js` | role-free step when no policy; `canAct` honours it |
| `models/Decision.js` | step `role` defaults to empty rather than being required |
| `services/purchaseOrderApproval.js` | New: raise on creation, mirror the outcome |
| `models/PurchaseOrder.js` | `decisionId` |
| `routes/procurement/purchaseOrders.js` | both creation paths raise the request; approve decides through the engine; qualification extracted to `assertVendorQualified` and run on both paths |
| `services/decisionSubjectSync.js`, `approvalQueueService.js` | PO registered; draft rows carrying a decision are not listed twice |

**A rejection cancels the order.** The PO workflow has no rejection state and the queue never
offered a reject action. The engine does allow one, so the inbox would have been able to leave
an order stranded in draft with a rejected decision beside it. A rejected order is cancelled,
and the reason lives on the decision — the record of why.

**Tests.** `__tests__/purchaseOrderDecisionMigration.test.js`, 10 on real Mongo: the decision
carries the order and its total (₹26,250); approving records the approver on both records; the
buyer cannot approve their own; **without a policy the purchase role still approves**; a
configured band naming only `owner` refuses the purchase head and admits the owner; two
simultaneous approvals give one 200 and one 409; an unqualified vendor is still refused on the
engine path (`VENDOR_MATERIAL_NOT_QUALIFIED`, order stays draft); an inbox approval settles the
order; an inbox rejection cancels it; the queue lists the order once.

`__tests__/decisionConcurrency.test.js` gained the engine-level case: a request raised without
a policy admits a `finance` actor, and still refuses the person who raised it.

Two existing unit suites needed their mocks brought up to the route's new read
(`PurchaseOrder.findById` now supports `.lean()`), and the approve route gained
`validate(poSchemas.purchaseOrderApprove)` because it now reads an optional `comment` — the
coverage gate caught the missing validation before I did.

**Tests.** Server suite **2106 pass in 363 suites** (W5: 2095 in 362). `eslint` clean,
`openapi` current.

**Where this leaves the programme.** Three of the twelve approval fields now run on the engine:
requisitions, supplier returns, purchase orders. The next flow is a choice rather than a
sequence — the remaining nine are listed in `DECISION_COVERAGE.md` — and the policy console
(phase 2) can now be built against three real subjects instead of a hypothetical one, which is
the point at which its screens can be judged.

---

## W7 — the policy console's server contract

The screen already existed and could edit bands, auto-approve and escalation. What it could
not do was tell the truth about what it was writing, so this phase is about the contract
underneath it rather than the screen.

**Four ways a saved policy could be wrong, silently.**

1. **Bands that overlap.** `pickBand` takes the first band whose range contains the amount, so
   `0–10,000 owner` and `5,000–∞ finance` routed ₹7,000 by array order. Nothing said so.
2. **A top band with a ceiling.** Amounts above it fell into the last band — the one written
   for small money. A ₹1 crore order could be approved by whoever signs ₹5,000.
3. **A misspelled role.** `onwer` is a band nobody holds, which is a decision nobody can make.
   The request simply sits there looking like an unanswered approval.
4. **Two active policies for one subject.** `activePolicy()` takes the newest, so editing a
   policy silently made it win.

All four are now refused at save with a code the console can show: `POLICY_BAND_GAP`,
`POLICY_BAND_OPEN_TOP_REQUIRED`, `POLICY_BAND_RANGE_INVALID`, `POLICY_BAND_ROLE_UNKNOWN`,
`POLICY_ALREADY_ACTIVE`. Bands stored out of order are sorted rather than rejected — order
carries no meaning, so refusing it would be pedantry.

**Delegation was a field that did nothing.** `DecisionPolicy.delegations` existed and was never
read. `canAct` now admits a stand-in whose delegator holds the step's role, inside the
delegation window, and the decision log records `onBehalfOf`. Four eyes still runs first: a
delegation cannot let the person who raised a request sign it, and there is a test for exactly
that.

**`GET /policies/effective?subjectType=&amount=`** answers what the policy would do with a
number: the band, whether it auto-approves, and how many users hold each role — with a warning
naming any role nobody holds. This is the endpoint that lets the console explain itself instead
of asking an owner to infer routing from a list of ranges.

**On the screen.** The band rule is now mirrored in `draftProblem`, so a gap is caught while
typing rather than after a round trip. The preview endpoint is not wired into the UI yet, and
delegations have no editor — both need a user picker, which is a screen of its own.

**Tests.** `__tests__/decisionPolicyConsole.test.js`, 14 on real Mongo: overlap, gap, capped
top, unknown role, out-of-order bands sorted, second active policy refused by name, inactive
sibling allowed, self-edit not colliding, preview resolving both bands with holder counts and
a warning, preview with no policy, delegation admitted with `onBehalfOf` logged, expired
delegation refused, delegation that would let a requester self-approve refused, bad delegation
window refused.

Three existing tests had encoded the old shapes and were changed deliberately:
`decisionsRoutes.test.js` created a single capped band (now a valid two-band policy),
the query-bounds ratchet caught two unbounded reads I added, and `openapi.json` was regenerated.

**Tests.** Server suite **2120 pass in 364 suites** (W6: 2106 in 363). Client `tsc --noEmit`
and `eslint` clean.

**Next.** Rules automation (phase 3): FEFO, dunning, payment run, reorder, auto-approve bands.
The engine now has three real subjects and a policy contract that can be trusted, which is what
those rules need before they can be scheduled.

---

## W8 — rules automation, starting with the expiry watch

**What was already there.** `utils/expiryAlertChecker.js` runs every six hours and writes
`Notification` rows for expiring raw materials, low-stock products and MR sample bags. It has
worked for a long time and it is not wrong. What it cannot do is give anyone a job: a
notification is read once and dismissed, and a batch that expires next month looks exactly like
a batch that expired last month.

**The rule.** `expiry_watch` scans finished-goods lots (`InventoryEntry`) that fall inside a
configurable warning window, and raises one `stock_disposal` request per lot, carrying the
batch, the expiry, the days left, the quantity and the three ways out — discount and sell
first, return to supplier, destroy with a witness. The request lands in the inbox under
whatever policy the firm has set for `stock_disposal`, so it has an owner, an escalation path
and a record of what was decided.

**Value is only claimed when it is known.** `InventoryEntry.purchaseRate` carries a
`purchaseRateBasis`, and when the basis is `unknown` the rate is not a price. Those lots raise
a decision worth ₹0 rather than a number nobody can defend. A decision that says ₹40,000 when
nobody knows is worse than one that says nothing.

**Idempotence is per lot, not per run.** A lot with a pending decision is skipped, so the daily
pass does not pile up duplicates. A lot whose decision was rejected or approved is not skipped
— the lot is still expiring, and a fresh decision is the honest thing to ask for.

**Runs.** `AutomationRule` holds one row per rule per firm, created on first read so a new rule
reaches existing firms without a migration. A daily cron at 02:30 enqueues `automation.run` per
enabled rule per firm; the queue retries failures and keeps a slow rule off the scheduler.
`POST /api/automation/rules/:type/run` runs one by hand — which is how an owner checks the
effect before turning it on.

**The screen.** `/automation` lists each rule with a switch, the warning window, the last run
and what it did, and a Run now button. `decision:view` reads, `decision:manage` writes.

**What this does not do.** Approving a disposal decision does not dispose of anything: there is
no disposal workflow, and inventing one inside a rules PR would be worse than saying so. The
decision records the call; the stock leaves through a supplier return or a stock adjustment
that already exist. FEFO itself is untouched — ordering lots by expiry at issue already exists
(`sortStockLotsFEFO`); what was missing was somebody owning the consequence of a lot not being
sold in time.

**Tests.** `__tests__/automationExpiryWatch.test.js`, 14 on real Mongo: a lot inside the window
raises and one beyond it does not; value claimed only for a known rate basis; a second run
raises nothing; a settled decision does not block a new one; zero stock and rejected stock are
outside the default window; the configured window decides; the active disposal policy supplies
the step role; the run is recorded; and on the routes, rules appear disabled with defaults, can
be turned on and reconfigured, reject a 4,000-day window, 404 an unknown rule, and a manual run
reports what it did.

**Tests.** Server suite **2134 pass in 365 suites** (W7: 2120 in 364). Client 350 pass,
`tsc --noEmit` and `eslint` clean.

**Next.** Dunning and the payment run are the same shape — a scheduled rule raising decisions
under a policy — and the registry is now the place to add them.

---

## W9 — dunning, and rules that can be added without touching each other

**The rule.** `dunning` scans finalised sale invoices whose due date is older than a
configured grace period and whose balance is above a configured floor, and raises one
`dunning` decision per invoice carrying the balance, the days overdue, the ageing band and the
action that band suggests — reminder call, written reminder, hold new orders, hold credit and
start recovery.

**The bands are the report's bands.** `b0_30`, `b31_60`, `b61_90`, `b90_plus`, the same four
the ageing report uses, so a conversation about a customer and a report about a customer
describe the same thing.

**Idempotence is per band, not per invoice.** An invoice already waiting on a decision for its
current band is skipped. An invoice that drifts from `b0_30` into `b61_90` is asked about
again, because the suggested action changed and the earlier decision answered a different
question. That is the one place this differs from the expiry watch, and it is deliberate.

**Purchase invoices are out.** Collecting from a supplier is a different conversation with a
different owner; `type: 'sale'` is the filter.

**Rules now carry their own config schema.** `expiry_watch` accepted `warningDays` because a
shared zod object said so, and adding `dunning` to that object would have quietly let every
rule accept every other rule's fields. Each rule module exports a strict `configSchema` and a
`configFields` list; the route validates the body's shape, the registry validates against that
rule's schema, and the screen renders whatever fields the rule declares instead of a
hard-coded "warning window". A field from another rule is now a 400 rather than a silent no-op.

**Tests.** `__tests__/automationDunning.test.js`, 11 on real Mongo: an overdue invoice raises
with its band and suggested action; an invoice inside the grace period does not; only the
unpaid balance is asked about (₹25,000 invoiced, ₹20,000 paid, ₹5,000 raised); a paid invoice
is not examined at all; a balance below the floor is skipped; a second run raises nothing; an
invoice that moves into a worse band is asked about again; the band boundaries match the
report; the configured collection policy supplies the approver; purchase invoices are outside
the rule; and a config field belonging to another rule is refused.

The route-validation gate caught my first attempt at per-rule validation, because it was
hidden inside a middleware the gate could not see. The body shape is now validated at the
route and the rule's own schema in the service — both are real checks, and the gate can read
one of them.

**Tests.** Server suite **2145 pass in 366 suites** (W8: 2134 in 365). Client 350 pass,
`tsc --noEmit` and `eslint` clean.

**Next.** The payment run and reorder follow the same shape. Reorder is the more interesting
of the two: `RawMaterial.minReorder` and `Product.minReorderLevel` are already checked by the
notification job, so the question there is the same one the expiry watch answered — who owns
the consequence.

---

## W10 — reorder, and two alerts that had been reading a field that does not exist

**What the rule does.** `reorder` examines every raw material and product with a reorder point
set, reads how much is actually on hand, and raises one `reorder` decision per item at or under
its point, carrying the stock, the minimum, the shortfall and a suggested order quantity
(`max(target - stock, minimum - stock, 0)` where the target is the minimum times a configurable
multiple). The decision lists the three answers a buyer actually has: raise a requisition, order
less and accept the risk, or leave it because demand has fallen.

**Two bugs the rule surfaced, both older than this phase.**

`Product` has `minReorder`. It does not have `minReorderLevel` — that field exists nowhere on
the schema, yet `Product.find({ minReorderLevel: { $gt: 0 } })` was used by both
`utils/expiryAlertChecker.js` and `GET /api/inventories/alerts/reorder`. Mongoose drops unknown
paths from a query filter, so that find returned **every product**, and the follow-up comparison
`stockLevel <= minReorderLevel` read an undefined threshold, i.e. `<= 0`. The low-stock product
alert has therefore only ever fired for products at exactly zero stock, whatever their reorder
point said.

`RawMaterial` has no `stockLevel` at all — stock lives in `RawMaterialEntry.qty` — so
`(rm.stockLevel || 0) <= rm.minReorder` was `0 <= minReorder`, true for every material with a
reorder point set. The raw-material alert fired for everything, every day, which is the same as
firing for nothing.

Neither alert was wrong in intent and neither had a failing test, because nothing compared them
to the stock the lots actually hold.

**One place now computes stock.** `services/rules/reorder.js` exports `rawMaterialStock` and
`productStock`; the rule, the alert job and the endpoint all call them. Raw material stock is
the sum of approved lots' remaining quantity. Product stock is the sum of approved,
market-released `InventoryEntry` rows in pieces, through `baseQtyOf` — the same conversion the
reconciliation and FEFO paths use, so boxes never get compared to pieces.

**Idempotence is per item, not per band.** A reorder decision stays the right answer until
somebody acts on it, unlike dunning where the suggested action changes with age. An item whose
decision was approved and which is still short is raised again on the next pass, because a
reorder that did not arrive is a fact worth repeating.

**Tests.** `__tests__/automationReorder.test.js`, 11 on real Mongo: a material under its point
raises with the right shortfall and suggested quantity; stock above the point raises nothing;
a product is measured in pieces from its packing rather than from the legacy `stockLevel`
(a product with `stockLevel: 999` and 5 boxes of 10 raises on 50 pcs); unapproved stock is not
counted; an item with no reorder point is not examined; a second run does not repeat; an item
still short after its decision was approved is raised again; the suggested order follows the
configured multiple; the policy supplies the approver; and the endpoint's helpers return the
same figures as the rule.

**Tests.** Server suite **2156 pass in 367 suites** (W9: 2145 in 366). Client 350 pass,
`tsc --noEmit` and `eslint` clean. No route shape changed, so `openapi.json` is untouched.

**Next.** The payment run is the last rule in this group and the simplest: a scheduled batch
of approved payments is a policy question, not a stock question.

---

## W11 — payment run, and what approval does not mean

**The rule.** `payment_run` looks ahead a configurable horizon (seven days by default), collects
finalised purchase invoices falling due in that window, and batches them **by vendor**. Each
vendor with a balance above the configured floor raises one `payment_run` decision carrying the
total, the number of bills, the overdue part of it, and the bills themselves — newest due date
last, capped at twenty with a `truncated` flag.

**One decision per vendor, not per bill.** A payment run is a single instruction to the bank.
The owner answers "pay Herb Traders ₹2,40,000", not twenty separate questions about twenty
bills from the same supplier.

**The bands price the approval.** The decision's amount is the vendor's total, so the policy
that says a ₹5 lakh run needs the owner and a ₹5,000 run needs the accountant applies here
without any new machinery. That is the whole reason the engine takes an amount.

**Approval is not payment, and the rule says so.** Approving a payment run records the
instruction; it does not mark the bills paid and it does not move money. The bills stay unpaid,
so the next pass asks again for the same vendor — including the bills that were already
approved. A test asserts exactly that (`₹1,000` approved, a new `₹2,000` bill lands, the next
run asks for `₹3,000`), because the alternative — silently assuming an approved run was executed
— would be the more dangerous mistake.

**Tests.** `__tests__/automationPaymentRun.test.js`, 12 on real Mongo: two bills from one vendor
raise one decision for the total; two vendors raise two; a bill beyond the horizon is excluded;
an overdue bill is included and its overdue part reported; only the unpaid balance counts; a
paid bill and a sale invoice are outside the run; a run below the floor is skipped; a second run
does not repeat; an approved run is asked about again while its bills are unpaid; the policy
band follows the total; and a long list is capped at twenty with `truncated: true`.

One test I wrote failed for the right reason: I expected the re-run to total `₹2,000` and got
`₹3,000`. The code was right and my expectation was the naive one — the earlier bill had not
been paid, only approved. I changed the expectation and the test name rather than the code.

**Tests.** Server suite **2168 pass in 368 suites** (W10: 2156 in 367). Client 350 pass,
`tsc --noEmit` and `eslint` clean.

---

## Where phase 3 stands

Four rules now sit on one registry — expiry watch, dunning, reorder, payment run — each with
its own strict config schema, its own idempotence rule, and one daily pass per firm through the
job queue. Adding a fifth means writing a module that exports `configSchema`, `configFields`
and `run`, and registering it; the route, the screen and the scheduler need no changes.

What is still missing from phase 3, in the order I would take it:

1. **The reconciliation queue.** `stockQuantityService.reconcile` can find drift between stock
   slots and the ledger, and nothing calls it on a schedule. Drift that nobody looks at is how a
   unit migration goes wrong quietly. This is the largest of the remaining pieces and the one I
   would do next.
2. **Auto-approve bands.** `DecisionPolicy.autoApprove` exists and is validated, but a band that
   auto-approves is still a decision a human never sees. That needs an audit trail that says so
   in as many words, not just a status field.
3. **A disposal workflow.** `stock_disposal` decisions are recorded and nothing consumes them;
   the stock leaves through a supplier return or an adjustment, which is honest but incomplete.

---

## W12 — the reconciliation report now runs without anybody opening it

**What was already there.** `utils/inventoryReconciliation.js` compares every stock slot against
the append-only ledger, checks raw-material lots against their own ledger, and finds challans
posted to stock with no ledger row behind them. It is a good report: read-only, it refuses to
guess, and it flags its own truncation rather than pretending the sample is the whole.

Its only problem was that it ran when a human opened the screen. Drift found in March and drift
found today were the same page.

**The pass.** `services/reconciliationJob.js` runs the report, writes a `ReconciliationRun` row,
and raises one `reconciliation` decision when the counts are non-zero, carrying the counts, how
much was checked, and a ten-row sample. The job is registered as `inventory.reconcile`, a cron
enqueues it per firm at 03:15, and `POST /api/inventory/reconciliation/run` runs it on demand.

**A run is recorded even when it finds nothing.** "Checked at 03:15, clean, 4,812 slots and
9,204 ledger rows" is the sentence that makes the next clean night worth anything. A pass that
failed is recorded with its error rather than thrown away, so a job that has been broken for a
week is visible as a week of failed rows rather than as silence.

**Nothing is repaired.** The decision offers three answers — correct the ledger, correct the
lots, leave it and record why — because a number that moved on its own needs somebody to say
which side was right. Automatic repair of an accounting figure is not a feature.

**One decision at a time.** Drift is a standing condition, not an event, so an open
`reconciliation` decision suppresses new ones. When it is settled and the drift is still there,
the next pass raises a fresh decision, which is the correct reading: somebody looked and it is
still wrong.

**The screen** gained a "Scheduled checks" panel: the last five passes with their date, counts
and status, and a Run now button for `inventory:edit`.

**A test I had to write honestly.** The first version of the failure-path test spied on the
report function, which cannot work because the job destructures it at load time — and a mock
would have tested the mock. The report function is now an injectable parameter of
`runReconciliation`, and the test passes a function that throws, exercising the real catch
block that writes the failed run.

**Tests.** `__tests__/reconciliationJob.test.js`, 9 on real Mongo: a clean firm records a run and
no decision; drift raises exactly one decision and a second pass raises none; the decision names
the counts and shows `storedQty 5` against `ledgerQty 0` for the drifted slot; drift that clears
lets a fresh decision be raised; a failing pass is recorded with its error; the summary caps the
sample at ten; and on the routes, history answers with what happened, a manual run reports its
findings, and the history limit is bounded.

**Tests.** Server suite **2177 pass in 369 suites** (W11: 2168 in 368). Client 350 pass,
`tsc --noEmit` and `eslint` clean.

**Honest limits.** The report caps at 2,000 slots per pass and says so with `truncated`; a firm
larger than that is checked in part, and the decision carries the flag rather than hiding it.
Raw-material and finished-goods drift are separate counts because they are separate ledgers, and
merging them would hide which one moved.

**Next.** Auto-approve bands, and the audit trail they need before they can be trusted.

---

## W13 — an approval nobody saw now leaves a signature worth checking

**Three defects, all in the same place.** Auto-approve has been there since the engine was
built and it worked, in the sense that the decision came back `auto_approved` with no steps and
no due date. What it left behind was thinner than it looked.

**The signature hashed a placeholder.** The auto-approve hash was computed *before* the insert,
over `_id: 'auto'`, so two identical requests — same type, same subject, same amount — produced
the **same hash**. A signature that cannot tell two decisions apart proves nothing about either.
The hash is now computed after the insert over the real decision, and a test creates two
identical ₹1,000 requests and asserts the hashes differ.

**The log did not say a machine decided.** The entry said `auto_approved` and nothing else, so
in an audit "approved" and "approved by a machine under a ceiling" read the same. The log entry
now carries `auto: true`, the policy id and name, the ceiling, and `approversSkipped` — the band
that would have been asked had the ceiling not applied — plus a note in words: *Approved by
policy "Small spends" under its 5000 ceiling. No approver saw this request.*

**They were invisible.** `listForUser` applied the "is this step mine" filter to every status,
and an auto-approved decision has no steps, so the filter matched nothing: the firm's own record
of what its ceilings approved could not be listed by anyone but an admin who thought to ask for
that status. The step filter is an inbox rule and now applies only to `pending`. History is
gated by `decision:view` on the route, which is the honest gate for a firm-level approval
record.

**The counterweight.** `autoApprovedSummary` and `GET /api/decisions/auto-approved/summary`
answer "what did the machine approve in the last N days": count, total, by decision type, by
policy, and the recent rows. The policy console shows it as a panel, because a ceiling is only
safe if somebody can read back what crossed it.

**Tests.** `__tests__/decisionAutoApproveAudit.test.js`, 9 on real Mongo: two identical requests
get different signatures; the stored hash matches what was returned; the auto-approved log entry
names the policy, the ceiling and the skipped approvers and says so in words; a queued request is
logged as `created` with no auto note; a storekeeper can list auto-approved decisions; the
pending inbox is still role-filtered (an accountant sees nothing in a ₹40,000 request that sits
in the owner band); the summary counts and totals only what crossed the ceiling; nothing outside
the window is counted; and the route answers while refusing a 999-day window.

Two test expectations I got wrong first: I expected an accountant to see a ₹40,000 request that
sits in the owner band, and I tried to age a decision with `updateOne({ createdAt })`, which
Mongoose timestamps overwrite. Both were my errors, not the code's, and I fixed the tests.

**Tests.** Server suite **2186 pass in 370 suites** (W12: 2177 in 369). Client 350 pass,
`tsc --noEmit` and `eslint` clean; `openapi.json` regenerated.

**Next.** The disposal workflow: `stock_disposal` decisions are recorded and nothing consumes
them.

---

## W14 — approval said the stock may go; nothing took it off the shelf

**The gap.** Expiry watch has raised `stock_disposal` decisions since W8. Somebody approves
one. Then what? Nothing. The lot sat in `InventoryEntry` with its boxes and its value, and the
only way to move it was a manual stock adjustment that knew nothing about the decision — no
link, no quantity check, no record on the decision that its approval had been used.

So a firm could approve twenty write-offs, execute none, and see a clean approval log. Approval
is permission, not movement. This phase adds the movement.

**`services/stockDisposal.js`.** One transaction writes the lot's new quantity, the `OUT` ledger
row and the decision's `execution` block. The ledger row carries `reference: DISPOSAL:<id>` and
the decision carries `movementReference` back — so from the ledger you can reach the approval and
from the approval you can reach the movement. `movementKey` is derived from the decision id, so
a retried request cannot post twice even if two callers race.

**What it refuses.** Each refusal is a code, not a shrug:

- `DISPOSAL_NOT_APPROVED` — including `auto_approved`. A policy ceiling that waves through a
  ₹4,000 purchase has not agreed that a batch of medicine should be destroyed. Write-offs need
  a person.
- `DISPOSAL_ALREADY_EXECUTED` — an approval is used once.
- `NOT_A_DISPOSAL`, `DISPOSAL_SUBJECT_UNSUPPORTED` — the endpoint carries out disposals, not
  whatever decision id you have to hand.
- `DISPOSAL_LOT_MISSING`, `DISPOSAL_LOT_EMPTY` — the lot moved on since the decision was raised.
- `DISPOSAL_EXCEEDS_LOT` — the lot holds four boxes, you asked for nine. The message says four.

**Partial disposals are allowed** and are the honest case: two of four boxes destroyed, two
returned to the supplier. The rest of the lot stays with its own balance.

**One inherited oddity, left alone.** The legacy `Product.stockLevel` aggregate moves in boxes
here, matching the manual adjustment route, which has always done that. It looks wrong against
`baseQtyOf`, and it may well be, but fixing the unit is a migration with its own reconciliation
pass, not something to change quietly inside a write-off. The comment in the code says so.

**The screen.** `app/approval-centre/write-offs.tsx`, under Approvals. Two lists, and the
distinction is the whole point: *Awaiting a decision* (nothing moves), and *Approved, not yet
carried out* (still on the books — this is the list that was previously invisible). Approve and
reject need `decision:approve`; recording the disposal needs `inventory:edit`, so the person who
signs it off and the person who carries it out can be different people. The disposal dialog
defaults to the lot's full quantity and asks for a witness name, because destruction of medicine
is witnessed in practice and the record should say who watched.

**Server list filter.** `GET /api/decisions?type=stock_disposal` now filters by type (a single
`[a-z_]{3,40}` value, otherwise 400). The screen needed it; it is generally useful.

**Tests.** `__tests__/stockDisposal.test.js`, 11 on a replica set: the whole lot goes and the
ledger says why; the decision records who did it and when; a partial disposal leaves the balance;
more than the lot holds is refused and nothing is written; pending and auto-approved are both
refused; a second execution is refused and the ledger still holds one row; another decision type
is refused; a deleted lot leaves no ledger row; and the route carries one out over HTTP and
answers 409 with the code for a bad quantity.

The first run of that test file failed for a reason worth remembering: `MongoMemoryServer` is a
standalone instance and refuses transactions. It needs `MongoMemoryReplSet`. That is now in
AGENTS.md.

**Tests.** Server suite **2197 pass in 371 suites** (W13: 2186 in 370). Client 350 pass,
`tsc --noEmit` and `eslint` clean; `openapi.json` regenerated. The client's UI-conformance test
caught my hand-built field labels and pushed me to `FormField`, which is exactly what it is for.

**Where phase 3 stands.** Every decision type the engine can raise now has a path from request
to consequence, and each consequence is recorded. The next honest step is not another feature:
it is to read the whole of phase 3 back against the code and say what is still thin.

---

## W15 — reading phase 3 back

Ten phases of features, then a pass with no new features in it: read the code and say what is
thin. Three things came out of it, and one of them was a hole big enough to matter.

**Nothing ended.** `expired` and `cancelled` had been in the status enum since the first week and
nothing ever wrote them. An unanswered request escalated one more step every window, forever, and
a request whose subject had been dealt with elsewhere stayed in the inbox permanently. A queue
that only grows is a queue nobody reads. Now: `cancel()` withdraws a pending request with a
reason in the log (a decided one keeps its signature — withdrawing is not deciding), and
`expireExhausted()` ends one nobody answered after `maxEscalations` chases. `escalateOverdue`
stops at the same ceiling so the two halves agree.

**Five of nine decision types had no screen.** `reorder`, `dunning`, `payment_run`,
`credit_release` and stock `reconciliation` were reachable only by calling the API — a storekeeper
whose reorder request was waiting had nowhere to look. The approval centre lists module queues,
not engine decisions. So: a decision inbox, generic over type, with approve, reject and withdraw.
A type added tomorrow appears in it without a new screen.

**The write-offs screen now shows the loop**, not just the two open ends: waiting, approved but
still on the books, and written off. The third list is what tells you the second is shrinking.

**Two things named and left alone.** `Product.stockLevel` moves in boxes while `baseQtyOf`
computes pieces — fixing that means choosing what the field means, migrating history and re-running
reconciliation, which is a phase, not a patch. And a lot rejected for disposal is raised again on
the next expiry run, because a rejection is not a disposal; that may be right, but it is now a
recorded decision rather than an accident. Both are in `docs/PHASE3_REVIEW.md` with the rest.

**Tests.** `__tests__/decisionLifecycle.test.js`, 9: withdrawal records its reason; a decided and
an auto-approved request both refuse withdrawal; the route insists on a reason; escalation stops
at its ceiling; an unanswered request expires with a log line; one inside its budget is left
alone; a policy with no escalation role expires nothing; an expired request leaves the pending
inbox and appears in history.

**Tests.** Server suite **2206 pass in 372 suites** (W14: 2197 in 371). Client 350 pass,
`tsc --noEmit` and `eslint` clean; `openapi.json` regenerated.

**Next.** Phase 4 should start with `Product.stockLevel`: one field, two units, and every
inventory number downstream of it.

---

## W16 — one field, two units, and the audit before the flip

The plan for phase 4 was to migrate `Product.stockLevel`. I started with the audit I said I would
do first, and the audit changed the plan.

**What the field actually is.** Eight writers, and all eight move it in boxes: stock receipts,
manual adjustments, write-offs, GRN receipts, challan transfers, sale reversals, production
receipts, and the disposal added in W14. The field is not random. It is boxes, everywhere.

**What the readers think it is.** Three of them — the compliance dashboard, analytics, and the
nightly low-stock notification — compare it against `minReorder` as though it were pieces. Two
others, the reorder rule and the inventory alerts, do not read the field at all: they sum the lots
in pieces, which is the correct thing. So the firm has two low-stock answers that disagree by a
factor of `packing`. For a product packed ten to a box, the dashboard says 3 and the reorder rule
says 30.

**Why boxes cannot win.** A product's lots can carry different packing sizes. Two boxes of ten and
three boxes of four is five boxes and thirty-two pieces; five boxes is not a stock figure, it is a
count of unlike containers. Pieces are the only unit that adds up, which is why `baseQtyOf` exists.

**So I built the measurement, not the migration.** `services/productStockService.js` audits every
product — cache, lots in boxes, lots in pieces, and a verdict — and repairs the cache from the
lots in pieces, dry run by default, skipping any product whose lot has unknown packing rather than
counting it as zero. `GET /api/inventory/stock-level-audit`,
`POST /api/inventory/stock-level-audit/repair`, and `npm run audit:stock-level [-- --apply]`.

**Why not flip the writers now.** If the eight writers change unit in the same commit as the audit,
the audit's findings stop being verifiable: after the flip there is no way to separate drift the
flip caused from drift that was already there. The honest order is measure, repair, then flip one
writer at a time with the slot-versus-ledger reconciliation run after each. That order is written
down in `docs/STOCK_LEVEL_AUDIT.md` with the evidence behind it.

**Tests.** `__tests__/productStockAudit.test.js`, 12: a figure matching boxes is called boxes and
one matching pieces is called pieces; a figure matching neither is called neither rather than
rounded into one; lots with different packing sizes are reported in both units so the box count
cannot be mistaken for a total; an unconvertible lot makes the product ambiguous, not zero; only
approved and market-released stock counts as sellable; the repair is a dry run unless asked, is
idempotent, and never zeroes an unconvertible product; and the routes answer and validate.

**Tests.** Server suite **2218 pass in 373 suites** (W15: 2206 in 372). `openapi.json` regenerated.
The route-validation gate caught the repair route shipping without a body schema — added.

**Next.** Run the audit against real data and read the verdict summary. If the `neither` count is
large, there is a writer this audit has not found, and that is worth knowing before anything is
rewritten.

---

## W17 — pieces, and one answer instead of two

`minReorder` is in pieces. That settled the question the audit had left open, and it settled it
against the cache: the reorder rule was right, and the compliance dashboard, analytics, the nightly
notification and the digest were all wrong by a factor of `packing`.

**The readers went first, and they stopped reading the cache.** All four now go through
`lowStockProducts()`, which sums approved and market-released lots in pieces — the same definition
the reorder rule uses. That makes the two answers one answer, and it makes the fix independent of
the cache's state: even a cache that is still wrong cannot produce a wrong low-stock list.

**Then the writers.** All eight now move the cache through one function,
`applyProductStockDelta({ boxes, packing })`, which converts to pieces and refuses to write when it
cannot: a GRN slot carries `packing: 0`, and a product may carry no packing, so those writes are
skipped rather than guessed at. A cache that cannot be computed must not be written — that is how
this field got its reputation. The negative guard now compares pieces with pieces.

**The order matters and it is in the doc.** Repair the cache to pieces as a migration step, then
deploy: the old writers only `$inc` and guard on `>= -qty`, so a pieces cache does not upset them
for the few minutes before the new code takes traffic. Repairing after the deploy instead would
leave a window where box deltas land on a pieces cache.

**Two guards in the repo caught this work.** The query-bounds ratchet noticed that an unbounded
`Product.find` had become bounded and demanded the number be lowered — the gain is now kept. And
the analytics parallelism test caught that the inventory read still has to start inside the same
`Promise.all`; it now asserts on `lowStockProducts()` rather than on `Product.find`.

**Tests.** `__tests__/productStockUnits.test.js`, 8: two boxes of ten add twenty; a dispatch of one
box removes ten; a dispatch larger than the cache holds is a conflict and leaves the figure alone;
a lot with no packing size writes nothing; a zero delta writes nothing; one box of ten against a
minimum of five is not low stock, though one box is; a stale cache does not decide the list, the
lots do; and stock not yet released to market does not count. The compliance tests were rewritten
to assert the same thing from the route: a cache claiming 999 with one box of two in the lots is
low stock at 2.

**Tests.** Server suite **2226 pass in 374 suites** (W16: 2218 in 373). `openapi.json` regenerated.

**Next.** Retire `stockLevel`. Every reader that matters already computes from the lots; the field
survives for display, and pointing those screens at the canonical query is the last step.

---

## W18 — the interface the standard already described

The UI standards doc has said "neutral, low-contrast slate canvas with white content surfaces" for a
while. The tokens said warm paper: `#FAF9F7` canvas, `#E7E3DD` borders, brown-black ink. On screen
that reads as beige next to a white card, and it makes the brick accent the second warmest thing in
the view. The refresh brings the tokens onto the standard the doc already set.

**Everything changed lives in shared tokens and primitives**, which is the only kind of visual change
this codebase can absorb: 47 conformance rules are at zero, and a per-screen restyle would have
traded that for a baseline with entries in it. So the palette, the radius scale, the type tracking,
`MetricTile`, `Panel`, `StatusPill`, `WorkspaceButton`, the sidebar active state and the table header
moved — and every screen inherited the result without being touched.

**Two decisions worth naming.** An active navigation item is now a raised card with a hairline, not
an accent wash that also shifted the label three pixels sideways: the shift made the column twitch as
the cursor moved down it, and a wash made the reader decode a tint to learn something a border says
plainly. And table column titles are uppercase caption labels in muted ink, so the header stops
competing with the data under it.

**The contrast test earned its place.** `text.muted` at `#71717A` fails WCAG AA on `#F6F6F7` by a
hair; the test caught it on the first run and the token is `#6B6B73`. That is exactly the kind of
thing a human eye approves and an auditor rejects.

**Verified in the browser, not just in tests.** Expo web against a memory Mongo and a seeded admin,
dashboard and inventory list, light and dark. The first inventory render crashed — that turned out to
be the Metro dev server dying mid-session (`eventsQueue is not iterable` inside the Expo CLI), not the
change; the same screen renders cleanly after a restart. Worth recording because the symptom looked
like a regression.

**Tests.** 350 client tests pass, `tsc --noEmit` and `npm run lint` clean, and
`tests/ui-conformance-baseline.json` is untouched: the `radius-literal` allow-list moved with the
tokens (6/12 → 8/14) so the rule and the scale still agree.

**Next.** The per-screen work that a token refresh cannot reach: dashboards that still print a wall of
equal-weight figures, and the three raw-`Modal` page sheets.

---

## W19 — the dashboard ranks its own numbers

W18 fixed the surface. The dashboard still gave six figures identical cards and identical 34-point
numbers, which is a list pretending to be a hierarchy. It now has two tiers: sales revenue,
collections and receivables at 34 points in tall tiles; vendor payments, payables and active web
orders at 20 points in short ones, in the same columns so the difference reads as rank rather than as
two components.

`MetricTile` gained `quiet` rather than a screen growing its own smaller card — the same reason the
refresh went into tokens. Three lead figures is the ceiling; a fourth starts the wall again, and the
standard now says so.

Two smaller things came with it. The period chips were a loose row floating above the tiles with the
label "Financial period (sales & payments):" — a sentence fragment doing a heading's job. They are
now a section header, "Sales & payments this period", with the chips on the right. And the panel
called "Business pulse" with the subtitle "Secondary signals kept compact so the dashboard stays easy
to scan" became "Website & margin": the subtitle described the layout to the designer, which is not
what a subtitle is for.

**Tests.** 350 pass. `dashboardDrilldowns.test.cjs` asserted the old period label as a proxy for "the
selector exists"; it now asserts the new heading. The permission-gating assertions are untouched,
which is the part of that test that matters.

**Verified in both themes** against a seeded admin: three lead tiles, three quiet tiles, one
section header.

**Found while verifying:** the login brand panel is `colors.primary` full-bleed, so in dark mode it is
a wall of coral with near-black text. The panel's ink is the inverted `bg.primary` token, which only
works while the panel is dark. That is a dark-mode brand surface problem, not a dashboard one, and it
is the next PR.

---

## W20 — the brand panel gets its own field

W18 and W19 moved the surfaces onto neutral slate and left the accent as the only warm thing. That
exposed a mistake the old warm palette had been hiding: the login art panel is a full-bleed
`colors.primary`, and in the dark theme the accent is a light coral, so the panel became the
brightest object in the product with near-black text on it.

`brandSurface` and `onBrand` are now tokens — a deeper field in both themes, with one ink that goes on
it. The gold tagline on that panel was 1.8:1 against the old brick, so it moved to `onBrand` too; the
leaf icon keeps the gold. Two tests hold it: AA contrast for the pair in both themes, and a guard that
fails if the panel goes back to the accent.

---

## W21 — the analytics tabs stop printing figure walls

W19 fixed the dashboard's six equal cards. The other three tabs had the same defect and more of it:
seventeen equal `MetricTile`s in the manufacturing tab, six in marketing, five in MR.

They are now ranked the same way the dashboard is — three lead figures, the rest quiet — and the
in-panel figures dropped their borders, because a bordered tile inside a bordered panel is a card in a
card. `MetricTile` carries the whole system in one component with `quiet` and `flat`; the third
component that rendered "label, figure, helper", `DashboardPulseMetric`, is deleted and the dashboard's
website-and-margin panel uses the flat tile instead.

The two chip rows that announced themselves with a sentence fragment ("Performance Window:", "Batch
start window:") are section headers now, with the chips on the right. The manufacturing heading lost
its shouting ("MANUFACTURING FACILITY FINANCIAL & ASSET VALUATION" became "Facility valuation & batch
activity").

Verified in the browser in dark mode: dashboard, MR and manufacturing. Marketing shows its empty state
on the seeded database, and its tiered row is the same code path as MR's.

---

## W22 — the sign-in form stops appearing inside the workspace

The layout renders the sign-in form itself when the session is missing, and `/login` is also a route.
A signed-in user who reached `/login` got the form inside the sidebar shell — a login card with a
navigation bar around it. The layout now sends a signed-in user to their workspace home from that
route, before the shell is built.

Found by accident, while verifying W19: the shell was visible around the form in every screenshot.

---

## W23 — the API stops warning on every write

Mongoose 9 deprecated the `new` option for `findOneAndUpdate` and friends: 141 call sites were still
passing it, so every write in the product printed `[MONGOOSE] Warning: the 'new' option ... is
deprecated` into the API log. A log that warns on every request is a log nobody reads, and a real
error in it would have been invisible.

All 141 are `returnDocument: 'after'` now (and the one `new: false` is `'before'`), tests included, so
the mocks assert the options the code actually passes. Behaviour is unchanged — `'after'` is what
`new: true` meant.

`Document.prototype.validateSync()` is deprecated for Mongoose 10 and still appears in the log. That
one changes behaviour when it changes, so it is not part of this sweep.

---

## W24 — the log and the conformance report are both empty

Two small things that make the two instruments worth reading.

The marketing channel palette borrowed `colors.purple` for email because email has no brand colour.
That was the last live conformance deviation, and it was the wrong tool: `constants/socialBrand.ts`
already holds the canonical colour for every channel, so `PLATFORM_ACCENT` now covers `email`, `sms`
and `other` and the tab has no special case. The conformance report is now silent.

The two `validateSync()` calls left in the server tests were the last deprecation warnings in the API
log. They assert that a document validates, which is what `validate()` does, so they await it now.

---

## W25 — one tab shelf, one toolbar row

Two screens (Sales Workspace, Inventories) wrapped `WorkspaceTabs` in a full-bleed white shelf with a
bottom border. The other fourteen screens, the dashboard included, put the same component straight on
the page background. On a wide screen the shelf ran to the window edge while the panels below it
stopped at the 1440px content column, so the two screens read as a different product.

`WorkspaceTabBar` now owns that geometry: the content-column inset and the top rhythm, nothing else.
The tabs sit on the page background with the underline marking the active tab, the way every other
workspace presents them, and the three duplicate `sectionNavigation` style keys are gone.

The same two screens also put a `Search` button in `ListToolbar`'s `primaryAction` slot. That slot is
the create action everywhere else — `New Customer`, `Add Contact`, `New return` — and search submits
on Enter in the other twenty-two callers. In Sales Workspace the misplacement had pushed `New sale`
onto a row of its own above the search box, so the page opened with three stacked rows. Search is
Enter-only there now and `New sale` sits where a create action belongs, in the toolbar, next to the
result count. The audit log had the same redundant button and no create action to replace it, so it
just loses the button.

An empty embedded `DataTable` reserved a fixed 420px and, on the audit log, collapsed instead: the
empty state was in the DOM but clipped to a sliver, so a fresh install showed a blank page where the
"No audit log entries found" panel belonged. Empty embedded tables size to their content now; tables
with rows keep the fixed height that gives them their own scroll.

---

## W26 — one vocabulary, one create action

The app wrote its labels two ways. Twelve toolbars said `New Customer`, `New Bill`, `Add Contact`
and two said `New return`, `New sale`; field labels, column headers and dialog titles were Title Case
throughout, while every sentence of prose was sentence case. Half the interface was shouting the first
letter of every word and the other half was not, and the split ran through the same screens: the
Customers toolbar said `New Customer` while the empty state under it said `Clear Search`.

Every label, column header, metric, dialog title, page title and line of inline text is sentence
case now — 751 strings across 147 files. Capitals survive where the trade uses them: GST, MR, HSN, BMR, CoA, UPI, AYUSH, QR,
ID, MRP, FY. `action-label-case` in `scripts/ui-conformance.cjs` holds the rule for the three places
an action label is declared (`primaryAction`, `actionLabel`, `emptyStateActionLabel`), and
`docs/UI_STANDARDS.md` states it for the rest.

Two destinations also carried a second name. The sidebar said `Sell` and the page said `Sales
Workspace`; the sidebar said `Inventory` and the page said `Inventories & Warehouses`. The page is
`Sales` and `Inventory` now, the words the sidebar uses, and the title of a list is the name of the
thing it lists.

The last misalignment was structural. `primaryAction` is the create action in every caller, but Sales
Workspace turned it into a toggle: `New sale` became `Close quick sale` while the panel was open. The
create button is now always `New sale`, and the Quick sale panel carries its own close control in the
`Panel` header `action` slot, where a panel's dismiss belongs.

## W27 — one scroll container, and tables that size to their content

A table inside a page that already scrolls was given a fixed height: 420 on data, 240 while empty.
The page scrolled, and the table scrolled inside it, so a reader met two scrollbars and a table that
stopped 420 pixels down however few rows it held. `DataTable` now takes `embedded`, and an embedded
table is a body, not a window: it draws its own height from its rows and leaves vertical scrolling to
the page. Empty keeps a 240 minimum so the message has room to be read.

Three callers changed. `ageing` forced its own height per customer
(`Math.min(360, 58 + invoices * 70)`), which guessed at a row height and cut the table short when the
guess was wrong; it now passes the table as the page body and lets it measure. The audit log replaced
its outer `ScrollView` with a plain `View`, so the page owns the scroll and the table owns the rows.
Orders stopped treating the page table as a detail table, which is what it had become by habit.

One page keeps a scroll view of its own — GST returns, because its filing queue and its two views are
separate readings of the same period and each scrolls independently by design.

## W28 — amounts end on one edge

`Money` has always printed tabular figures, so the digits of a column line up with each other; the
column itself did not line up with anything. The GST return tables put `Taxable`, `CGST`, `SGST` and
`IGST` on the left edge, which leaves the reader comparing numbers by their first digit, and the
header sitting over a gap.

Those four columns now declare `align: 'right'` and end their cells on the right edge, so the figures
and the header share it. The rule is written down in `docs/UI_STANDARDS.md` and enforced:
`money-column-not-right` counts a column object that renders `Money` without right alignment. It reads
one column at a time, because a file can hold an amount column and a text column and only one of them
is an amount.

## W29 — one case for every label, and a rule that keeps it

The casing sweep was a hand pass over 147 files, and it missed about three hundred labels. `Phone
Number`, `Shipping Address`, `Contact Person Name`, `Address Line 1`, `Targets & Commission`,
`Complaints & Returns`, `Certificate of Analysis (CoA)` — each one a label a reader meets, each one
still in title case. A hand sweep cannot prove it finished; a rule can.

`title-case-label` reads the label props (`title`, `label`, `placeholder`, `subtitle`, `sectionTitle`,
`panelTitle`, and the four action labels) in `app/`, `screens/`, `features/` and `components/`, and
counts a label whose later words start with a capital. It knows what is not a violation: an acronym
(GST, CoA, AWB), an abbreviation (`No.`), a brand or place (Shekhar Bandhu, Razorpay, Jaunpur), the
domain nouns this workspace treats as names (Ayurvedic, Pharmacopoeia), a product name (Sales
Intelligence), and `e.g.` examples, which are data rather than copy.

It also knows where a label starts, which is the part a naive check gets wrong. An arrow, a bullet or
a list number is not a word: "← Back to login" capitalises `Back`, and "01 - Sales return" capitalises
`Sales`. A number that opens the text is a word: "0 - 30 days" lowers `days`. A word after a real full
stop starts a new sentence and keeps its capital, while a word after `No.` or `Dr.` does not.

The rule found 377 labels in 85 files. All of them are fixed, so it reports zero and any new title-case
label fails the check. Prose is out of scope by design — `message`, `description` and `caption` keep
their own grammar, and a sentence may legitimately capitalise after a full stop.

Two labels changed their meaning rather than their case, and the rule surfaced them: "Loading Sales
Workspace…" is "Loading sales…" now, because the page is Sales, and "90+ Days (Overdue)" is
"90+ days (overdue)", which is how the other ageing buckets read.

## W30 — a name for every control that shows only a picture

An icon-only control is silent to a screen reader: the icon is the whole of what it has to announce, and
a picture has no text. Fifty-two of them in thirty-two files had no name — the delete controls on a
complaint card, the eye that opens a contact, the pencil on a warehouse row, the month arrows in the
date picker, the eye that reveals a password field.

All fifty-two are named now, each in the words of the thing it acts on: `Delete complaint`, `Edit
Kumar Ayurvedic Clinic`, `Show or hide the current password`, `Reduce sample quantity for Ashwagandha
Churna`. A control that toggles also states its state: the batch size checkbox carries
`accessibilityState={{ checked }}`, and the stock row carries `{ expanded }` so the chevron announces
whether the row is open or closed.

`icon-button-unlabelled` holds the line. It reads one element at a time: a pressable whose body is an
`Ionicons` and no `Text` is a control that needs a name; a pressable that wraps an icon beside a label
is not, and neither is a container that only swallows a tap. Fifty-two fixed, zero remaining.

One file, `features/invoices/purchase/modals/AddInvoiceModal.tsx`, sat exactly on the 600-line ceiling
and the two new attributes tipped it over. The attributes share the `onPress` line, which is how the
long single-line rows in `ageing` already read. The real fix for that file is a split, and it is worth
a phase of its own.

## W31 — every page stands in the same frame

`components/Screen.tsx` has been the page frame since W18, but 36 screens never used it: 13 in
`screens/integrated/` and 23 under `app/`, the secondary ones included (`factory/scan`,
`mr/visits/*`, `mr/doctors/[id]`, the two `more` tabs). Each opened with its own
`<View style={styles.screen}>`, or with a `ScrollView` / `KeyboardAvoidingView` carrying the same
style, and each then decided its own background and body sizing. The visible result was a page that
painted edge to edge on one route and stopped at the 1440 canvas on the next.

The frame now comes from one place. A page renders `<Screen>`; a page that scrolls as a whole puts
its single `ScrollView` inside (`style={styles.flexFill}`, `contentContainerStyle` unchanged), so the
canvas still centres the content and the scroll still owns the body. Where a screen already wrapped
its content in a `container` view with `flex: 1`, that view moved inside the frame rather than being
rewritten, which keeps its insets exactly where they were.

Two style keys went with it: `screen` in `features/profile/profileStyles.ts` and
`features/reports/reportStyles.ts` had no reader once the pages used the frame, and `dead-style-key`
caught them.

`hand-screen-frame` used to count only `styles.innerContainer`. It now counts `styles.screen` on any
element, skips `components/Screen.tsx` itself, and reports zero across `app/` and `screens/`. The
rule, its test and the standards page all state the same thing: the frame is not a style you write
per page.

Verification: `tsc` clean, every conformance rule 0, `dead-exports` none, Jest 357 pass.

## W32 — the purchase invoice modal splits at the table

`features/invoices/purchase/modals/AddInvoiceModal.tsx` was 598 lines, and W30 pushed it to the
600-line ceiling by adding two `accessibilityLabel` attributes to one `onPress` line. The ceiling was
the symptom; the file held three things: the loader that fetches suppliers, units and material, the
header rows, and a 230-line line-item table with its own dropdown, quantity sanitiser and date picker.

The table is now `PurchaseInvoiceItemsCard.tsx` (250 lines) and takes the form object the hook
already returns, so no prop list had to be invented and the state stays in one place. The hook exports
`PurchaseInvoiceFormState` (`ReturnType<typeof useAddPurchaseInvoiceForm>`) so the card types against
the same shape the modal destructures. The modal is 369 lines.

Six names left the modal's destructuring with the table (`addRow`, `removeRow`,
`updateRowProductSearch`, `selectableItems`, `materialTypeLabel`, `handleSelectRowItem`) and four
imports went with them; ESLint's `unused-imports` caught both.

`tests/accountsCockpit.test.cjs` read the modal to prove each repeated line input announces its line;
it now reads the card, which is where those inputs live.

Verification: `tsc` clean, every conformance rule 0, `dead-exports` none, Jest 357 pass.

## W33 — an unavailable action is a sentence, not a button

The order drawer and the orders table showed five "buttons" that could not be pressed: a bordered,
filled box reading "Challan Created (CH-1042)", "Invoice Created (…)", and two lines of
"Shipment status is controlled by Dispatch" and "Delivery status is controlled by Dispatch". They used
`primaryActionBtn` and `actionPillBtn` — the same styles as the live controls beside them — so the
only way to know they were inert was to tap them.

They are now `StatusNote`: an icon and a muted sentence with no border and no fill. The component
takes `text` rather than `label` because it holds prose, and `title-case-label` is right to treat a
`label` as a control's name.

`inert-button` counts a `<View>` styled with a `…Btn` key and is at **0**. The five conversions are
the whole population; a sixth fails the build.

Verification: `tsc` clean, every conformance rule 0, `dead-exports` none, Jest 358 pass.

## W34 — one verb per row, and the rest behind a menu

The orders table put three pill-shaped buttons in every row: View, Process (only while pending) and
Challan. They were the same size, the same weight and three different colours, so the row had no
answer to "what is the thing I do here", and a table of ten rows read as thirty buttons.

The row now carries the primary verb — View — and a `⋯` that opens `RowActionMenu`. The menu lists
the verbs that apply to that row ("Start processing" while pending, "Create challan", or "Challan
created" with the number as a hint when it already exists) and names the row in its title, so the
sheet is readable when it covers the table.

The menu is an `AppModal` rather than a fourth hand-rolled overlay: it inherits the backdrop,
Escape-to-close, the focus trap and the mobile bottom-sheet layout that the other dialogs already
have. The one behaviour worth stating is that the sheet closes *before* the action runs, so a
navigation does not leave a modal behind it.

`tests/rowActionMenu.test.cjs` pins the four properties that make this safe: it is a dialog, the
trigger is 44 points and named, an action closes first, and the orders row carries exactly one pill.

Verification: `tsc` clean, every conformance rule 0, `dead-exports` none, Jest 362 pass.

## W35 — a search box says what it searches

Eight search inputs carried no accessible name: challans, permissions, stock materials, the
pharmacopoeia, batch trace, the raw-material report, sample products, and the material search inside a
purchase-invoice line. A screen reader announced the placeholder, so the field came out as "Search by
batch number, edit text" — a hint in the position where the name belongs, and no hint left to give.

Each now has an `accessibilityLabel` that names the field; the placeholder stays as the hint. The
material search inside the invoice line names its row too ("Search material for line 3"), which is the
same reasoning as the quantity input beside it.

`ListToolbar` gained `searchLabel` (default "Search") and passes the placeholder as
`accessibilityHint`, so every list screen inherits the split without touching its call site.

`search-input-unnamed` reads one element at a time: a `Search…` placeholder with no
`accessibilityLabel` or `accessibilityLabelledBy` on the same tag. It ignores form fields, which take
their name from `FormField` — the rule cannot see that nesting, so it only counts the placeholder it
recognises. Zero across `app/`, `screens/`, `features/` and `components/`.

Verification: `tsc` clean, every conformance rule 0, `dead-exports` none, Jest 364 pass.

## W36 — a destructive button says danger in one place

Thirteen `WorkspaceButton`s spelled the destructive tone two ways: seven used `variant="primary"` with
`color={colors.danger}`, which renders identically to `variant="danger"` and hides the intent behind a
colour override; six used `variant="danger"` *and* the colour, which says the same thing twice.

They now use the variant alone. The three `variant="tint"` / `"secondary"` buttons that carry
`color={colors.danger}` are left as they are: there is no soft-destructive variant, so the colour is the
only way to say it, and the rule allows exactly that shape.

`danger-tone` counts a `WorkspaceButton` whose tag carries `color={colors.danger}` with `variant="primary"`
or `"danger"`. The other 207 `colors.danger` uses in the app are text, icons and borders, which the rule
does not read.

Verification: `tsc` clean, every conformance rule 0, `dead-exports` none, Jest 365 pass.

## W37 — the last two hand-built pickers

The credit-note party field and the payment party field each paired a `TextInput` with a panel they had
written themselves. The two panels were the same shape with different edges: one closed on select, one
left the input's text as the source of truth, neither had an empty row, and both re-derived the balance
sub-line from a different helper.

Both are `SearchableSelect` now, so the field, the panel, the selected marker, the empty line and the
keyboard handling come from the one component the other eight pickers use. The sub-lines keep their
figures through `formatMoneyCompact`, which is what `<Money compact>` prints.

Two leftovers went with them: the payment modal's `dropdownLayout` state, whose setter was the only
remaining writer and whose value had been discarded (`const [, setDropdownLayout]`), and seven style keys
in the two sheets that nothing read.

`hand-search-panel` counts a `TextInput` beside a local `styles.*dropdown*` panel. Two per-row table
pickers — the purchase invoice line item and the sample product field — stay in the baseline: a table
cell is not a form field, and both search the server rather than an in-memory list.

Verification: `tsc` clean, every rule at its baseline, `dead-exports` none, Jest 366 pass.

## W38 — one filter control

Three filter menus lived on the reports screen and one on the campaigns screen. Each had written its own
trigger, chevron, panel, active row and closing behaviour, and each disagreed with the others about when
it closed: reports kept an outside-press scrim and reset its siblings on open, campaigns had neither. The
purchase list's mode filter was a fourth copy, with an icon in front of the label.

All five are `FilterDropdown`. The screens keep the scrim, because closing on outside press is the screen's
decision, but the trigger, the panel and the selected row now come from one place. The reports filters also
lost their hard-coded pixel widths inside the JSX: `width` is a prop now.

Removing the copies exposed style keys that had been dead for a while. The conformance rule's consumer
index treats any file that says `styles.` without importing a sheet as a possible consumer of every sheet,
which hid them; once the last reader of `dropdownItem` was gone, 25 keys across five sheets surfaced and
were deleted.

`hand-filter-menu` counts a screen that declares its own `dropdownAnchor`/`dropdownTrigger`/`dropdownPanel`
/`dropdownItem` outside `FilterDropdown` and `SearchableSelect`. It reads 0.

Verification: `tsc` clean, `eslint` clean, every rule at its baseline, Jest 367 pass.

## W39 — one chip

The app already had `FilterChip`, used on nine screens. The pass started by writing a second chip
component, which is the exact mistake this programme keeps counting: two components that both mean
"choose one", differing in radius, in what a selected chip looks like and in the role they announce.
`FilterChip` was extended instead — `FilterChipGroup`, `size`, `shape`, `icon`, `role`, `disabled`,
and `PressableOpacity` for the press feedback the rest of the app has — and the new file was deleted
before it shipped.

Nine screens moved onto it: the approval policy band mode, purchase requisition statuses, sales-return
condition and QA disposition, MR expense category, visit purpose and the doctor transfer target and
action, workspace profile roles, and the raw-material view toggle. The chip styles those screens had
declared went with them: 12 keys across five sheets, plus `chipWrapTight` and `mrCardTagRow` whose only
reader was the transfer row.

`hand-chip` counts a local chip family outside `FilterChip.tsx`. It reads 21 declarations in 8 files,
down from 27 in 11. What remains is not laziness: an inspection chip whose border is `success` or
`danger` says something `FilterChip` has no tone for, and a specification or material row is a list
row, not a chip. Those keep their local styles and stay in the baseline until the component grows a
semantic tone.

Verification: `tsc` clean, `eslint` clean (0 errors, 0 warnings), `dead-exports` clean, every
conformance rule at its baseline, Jest 368 pass.

## W40 — an amount is a figure

`<Money>` existed and nine screens used it; everywhere else printed an amount with `formatMoney(...)`
as a bare child of whatever `Text` happened to be there, so the figure took the parent's typography and
lost `tabular-nums`. That is why the same list had one column of amounts that lined up and one that did
not.

The pass converted every bare child: **46 sites in 24 files**, `formatMoneyAuto` to `<Money compact>`
and `formatMoneyCompact` to `<Money abbreviate>`. Two shapes needed a hand: `formatMoney(x) || '0.00'`
became `value={x || 0}` — `<Money>` prints `—` for a missing value, and the fallback wanted `0.00` — and
one call passing `{ minDecimals: 0, maxDecimals: 2 }` became `decimals={{ min: 0, max: 2 }}`.

The count of call sites overstated the work. Of the 169 `formatMoney` references, 55 were inside
template literals and 41 were string props on `InfoRow`, `MetricTile` and the detail rows. Those are
correct as they stand: the row component owns the figure style, and `MetricTile` builds its
accessibility label as `${label}: ${value}`, which a node would turn into `[object Object]`. Widening
that prop to `ReactNode` would have been a visible refactor that quietly broke every tile's screen
reader label. The rule counts the child form only, and reads 0.

Verification: `tsc` clean, `eslint` clean, `dead-exports` clean, every conformance rule at its
baseline, Jest 368 pass.

## W41 — no chip left behind

The last phase left 21 declarations in 8 files and named the blocker: `FilterChip` had no way to colour a
selected value green or red, so the QC pass/fail pair, the inspection outcome pair and the split-yield
Yes/No each kept a local style. That was true, and it was the whole of the blocker. `tone` now takes
`success` and `danger` — the tint treatment in a semantic colour — and a single `FilterChipOption` can
override its group's tone, which is what lets one radio group hold a green Pass beside a red Fail.

The rest were plain single-selects that only needed the group call: doctor tier and MR assignment, customer
business subtype, inventory rate basis, six raw-material groups, the QC specification choice, the MR
performance window, expense status counts and three portfolio pill rows. `hand-chip` reads 0 in 0 files,
and the sheets lost 30 keys as they went dead (`dead-style-key` stays 0).

The rule had one thing wrong. `app/sales-returns/index.tsx` draws a bordered box with a title line and a
detail line — a selectable card, not a chip — and calling its styles `choice`/`choiceSelected` made the
rule count a card. A rule that miscounts is worse than no rule, because the next pass either converts the
card into a chip it is not, or leaves a number in the baseline nobody can explain. They are
`optionCard`/`optionCardSelected` now.

`FilterChipGroup` also accepts `readonly` options, so a `as const` table no longer needs a mutable copy.

Verification: `tsc` clean, `eslint` clean, `dead-exports` clean, `hand-chip` 0, every other rule at
baseline, Jest 369 pass.

## W42 — closing a finding by measuring it

The review listed 334 pressables against 229 buttons and called it the second-largest population in the
client, with a mechanical fix. Measured by shape instead of by element, four pressables had a word as their
entire content: two "Save" buttons beside a custom-type input, two "Auto-fill" buttons beside a GST field.
They are `WorkspaceButton`s now. The other 293 are rows, cards and icon buttons, and a row is a target,
not an action — giving it a fixed height and a centred label would be worse than leaving it alone.

`labelled-action-button` counts the shape so the four cannot come back, with cases for the multi-line form,
a data row and an icon-plus-word row. Four style keys died with the conversion and were deleted.

The same pass found three more of the eight findings already closed: dialog footers (0 node footers across
86 dialogs), `TableSkeleton` (every one of the 21 `DataTable` screens gets it from `DataTable` itself), and
the `res.status(500)` count is down to one. The review said so in a table that had not been re-measured.
That is the actual defect this phase fixed: a roadmap that points at finished work.

Verification: `tsc` clean, `eslint` clean, `dead-exports` none, `hand-chip` 0, `labelled-action-button` 0,
`dead-style-key` 0, Jest 370 pass.

## W43 — the duplication had collected in one file

Finding #3 said 124 style keys were declared in three or more sheets. Measuring it again, the keys were not
spread across screens: `constants/commonStyles.ts` had grown a name per screen, so six names resolved to
`bodySm + Semibold + primary`. Nothing looked wrong, because `useStyles` merges that sheet under every screen
sheet — the aliases were invisible by construction.

Deleted rather than restyled: 51 aliases folded into 25 role names, and 155 local declarations in 26 sheets
that were byte-identical to a key already merged underneath them. `commonStyles` went from 184 keys to 136.
Two names that meant different things on different screens (`primaryText`, `cardTitle`) were resolved by
deleting the common definition and letting `tsc` name the eight files that depended on it.

Two tests now fail on a second name for an existing body, or on a sheet re-declaring a common style.

Verification: `tsc` clean, `eslint` clean, `dead-exports` none, conformance 0 except `hand-search-panel` (2,
baselined), Jest 372 pass.

## W44 — the server findings were mostly already closed

Payload validation read as 91 unvalidated endpoints. Classified by what each handler reads: 18 are retired
410 stubs, 71 read only params, and 2 parsed inline — so 0 endpoints accept an unparsed payload. The two
inline ones were worth converting: the assignment `PUT` spread schema defaults over the document, so a
partial update silently reset every omitted field. That is the bug `validate()` exists to prevent, and both
routes now use it. A scanner plus test hold the invariant, including a floor on how many registrations were
inspected so the test cannot pass by matching nothing.

The last raw `res.status(500)` is the Meta OAuth popup: the provider redirects a browser there, so JSON
would be wrong. It carries a comment now instead of a change.

Unbounded reads already have a ratchet (84 across 30 files) with an `unbounded-ok:` escape hatch. The
paydown is a per-route decision, because a `.limit()` changes what an endpoint returns.

Verification: `npx jest routePayloadValidation routeAuthCoverage unboundedReadRatchet mrRouterComposition`
22 pass, eslint clean on the touched files.

## W45 — split the read ratchet

The 84 unbounded reads were two problems wearing one number: 25 return a list, where a cap is the fix, and 59
sum the rows, where a cap returns a wrong number with no error. Split into two buckets with two baselines, so
the metric can no longer be satisfied by the harmful fix. A guard test fails if the classifier ever files
everything as list reads.

## W46 — characterisation before the rewrite

Nine tests freeze the party statement's money rules before the read behind it changes. They caught one rule I
had backwards — on a vendor statement a debit note is a debit, the opposite column from the customer side.

## W47 — party ledger built by the database

Three full-collection reads became one `$unionWith` + `$lookup` + `$group` aggregation: rows read are now
bounded by page depth instead of by how long the party has been a customer. Two traps: `$unionWith` is not
tenant-scoped, so each sub-pipeline carries its own `firmId`; and the note lookup must not inherit the cash
filter, or the cash-exclusion rule stops working.

The JS implementation stays as the executable specification, and a parity test runs both over the same
documents in a real MongoDB — eight scenarios including a second tenant. Baseline 84 -> 82.

Verification: 33 ledger tests + 5 route tests pass, eslint clean, full server suite in the background log.

## W48 — GST returns summed in paise

GST is filed, so the question changed from "is this slow" to "is this right". It was not right in the last
place: the totals were raw float sums, and on a realistic fixture the net figures came out as
`1150.3500000000001` and `103.61999999999999`, with the CSV rounding and the JSON not.

All figures now sum integer paise in `services/gstReturnService.js`, and a hand-computed oracle test asserts
the arithmetic instead of snapshotting it. A second test fails if any figure in either return is not a whole
paise. The eighteen existing GST tests passed unchanged, which is the evidence the refactor did not move any
number that was already right.

The GSTR reads keep their mandatory-period reason rather than gaining a cap: an export must be complete.
Ratchet 82 -> 76.

## W49 — pagination stops being opt-in

Ten list endpoints answered with the whole collection when the caller omitted `page`. `utils/listWindow.js`
makes the window unconditional and adds `X-Total-Count`, so a truncation is visible; a caller that did not
page still gets a bare array, so no screen changes shape.

The measurement was wrong in both directions along the way: a query windowed through a variable looked
unbounded, and an endpoint with an unbounded legacy branch looked bounded. The scanner stayed strict and the
code moved to put the window on the find.

`/invoices/sales` and `/invoices/purchases` were left unbounded on purpose: the dashboard sums them to show a
home-screen total, so a cap would have silently shrunk it. They carry a reason naming the real fix — a summary
endpoint.

Ratchet 76 -> 66.

## W50 — the ageing report is a query, not a list

Receivables and payables ageing now run as an aggregation; the JS report stays as the specification and a
parity test compares both over a seeded database. The bracket filter had to move inside the facet (the summary
covers every invoice) and the invoice detail needs its own query (the result document must not grow with the
number of open invoices). The finance cockpit was showing the most overdue customers among the five largest
balances; it now asks for the five most overdue.

Ratchet 66 -> 64.

## W51 — the list bucket reaches zero

The last thirteen list reads: five were already scoped and got an explicit cap, two were bounded by ids from
the page above and carry a reason, three reduce in a service and got a new `totals-ok:` marker that keeps them
in the totals count, and one - `/sales-intelligence/collections` - was a real list nobody renders, now a
`$facet` with parity tests.

The paging test found a bug that had been latent since the endpoints started paging: sorting by a non-unique
key means `$skip`/`$limit` can drop or duplicate rows across pages. Every windowed sort now ends with `_id`.

Ratchet 64 -> 54, list bucket 0.

## W52 — the totals bucket, sorted into what it actually holds

A third of the 54 totals reads were misfiled: `$in` over a page's ids, one order's children, one customer's
own invoices, one rep's own visits - and three families where completeness is the requirement (batch trace,
recall, Tally export). Those carry a reason now and leave the count. `/finance/tds-tcs-summary` really was
growing with the firm's whole history and is a `$facet` with a parity test, grouping months in the process
time zone so invoices do not move across a boundary.

54 -> 32 totals, list still 0.

## W53 — the revenue tables are built by the database

Four reads in `routes/analytics/analytics.js` read every invoice in a window to build a table with one row per
month and currency. Both reductions are `$group`s in `services/revenueAnalyticsService.js` now, parity-tested
against the JS they replaced. The grouping key is `(month, currency)` because summing a rupee and a dollar
gives a number that looks right and is not.

32 -> 28 totals, list still 0.

## W54 — the demand table is built by the database

The forecast and its backtest read every invoice line in a window to build boxes-per-product-per-month. That
table is a `$unwind` + `$group` now; the moving average stays in JS over a few dozen rows. The box rule
(persisted count, else units over packing) exists twice on purpose - spec and query - with a parity test
holding them together, including a legacy line inserted past schema validation because that is the only way
such a row can exist.

28 -> 26 totals, list still 0.

## W55 — the MR dashboard adds up in the database

The MR dashboard read every visit, expense and daily log for the selected reps and built three maps by hand.
Each is a `$group` now (visits with order count and enquiry value, expenses, attendance days and distance),
parity-tested. Three reads in mrFieldIntelligence are scoped to one rep and say so. The ratchet's own sanity
floor had to come down from 25 to 5 - it was failing on a successful phase.

26 -> 20 totals, list still 0.

## W56 — doctor panels and MR attribution count in the database

Four panels now get their counts and sums from the database: the doctor matrix (one $facet producing counts by
doctor id and by typed name), the Rx panel (sum aggregated, list bounded with X-Total-Count), the sample-ROI
panel, and MR attribution (three aggregations, one a $facet for calls and product mentions). Attribution is
the one whose window has no default ceiling, so it needed the aggregation rather than a marker.

20 -> 14 totals, list still 0. The older Model.find counter finally moves: 162 -> 161.

## W57 — the sales dashboards add up in the database

Dashboard, analytics, commission report and territory heatmap now group in the database. The parity test caught
a real bug in the first version: `qty || boxes` treats a stored zero as absent, `$ifNull` does not, so box-only
lines reported zero revenue until the expression became a $cond on $ne: [qty, 0]. The order source key needed
the same treatment ($strLenCP > 0 rather than $ifNull).

The commission ledger is marked totals-ok: its total must cover every order, and the rate depends on per-person
slab rules a cap would truncate.

14 -> 7 totals, list still 0. Older counter 161 -> 157.

## W58 — the last five reads, and a ratchet that asks for a reason

AI insights customer-frequency is a $group now (two conditional counts per customer; the email||phone||name
fallback needed $strLenCP, not $ifNull). The roi.js marker was on the wrong line and is fixed.

Five reads stay: three reconciliations (which must compare every movement), the commission ledger (its total
must cover every order and the rate depends on slab rules), and the receivables-ageing endpoint (its payload is
every unpaid invoice, and it is a divergent duplicate pending a decision).

The ratchet now asserts a property instead of a count: every remaining totals site carries a totals-ok reason.
List stays at zero.

Final: 0 list + 5 reasoned totals. Older counter 162 -> 156.

## W59 — one ageing report

/api/analytics/receivables-ageing is retired (410 with a pointer to /api/payments/ageing). It counted cancelled
invoices as receivable, ignored cash visibility, merged customers by name, and had no "not due" bracket.
Nothing in this repo called it; the tombstone exists for callers I cannot see.

5 -> 4 reasoned totals; older counter 156 -> 155. The portal's own ageing copy still lacks a "not due" bracket
and is a later correctness fix.

## W60 — portal ageing gets a "not due" bracket

The portal reused neither of the other two reports and had no not-due bucket, so a bill due next week was shown
as current, beside genuinely overdue ones. It now uses getInvoiceAgeMetrics, the same helper as the finance
report, and returns brackets.notDue plus per-row bracket/daysOverdue. ageDays keeps its old meaning.

Bracket edges are now defined once; the portal keeps its own names and its own scoped read.


---

## Baseline N0 (2026-12-10, `origin/main` @ `593934f7`)

Re-measured at the start of N0, because the baseline above was taken at `39ade392` and
several numbers have moved since. Every value here comes from the command beside it.

| Measure | Value | Command |
|---|---|---|
| Mongoose models | 118 | `ls server/models/*.js \| wc -l` |
| Free-text unit fields on models | 14 | `grep -rnE "^\s*(unit\|uom\|formulationBasisUnit\|baseUnit)[A-Za-z]*: *\{ *type: *String" server/models \| wc -l` |
| Models already carrying `uomId`/`baseQty` | 2 | `grep -rlE "uomId\|baseQty" server/models \| wc -l` |
| Models keeping their own approval fields | 15 | `grep -rlE "approvalStatus\|approvedBy" server/models \| wc -l` |
| Route/service files using `decisionService` | 12 | `grep -rl decisionService server/routes server/services \| wc -l` |
| Unbounded list reads | 0 | `server/__tests__/unboundedReadBaseline.json` |
| Unbounded totals reads | 4 | same file |
| UI conformance, non-zero rules | 0 | `node admin-crm/scripts/ui-conformance.cjs` |
| Living documents at `docs/*.md` | 25 | `ls docs/*.md \| wc -l` |
| Client test files | 63 | `ls admin-crm/tests/*.test.cjs \| wc -l` |
| Consent records / files | 0 | `grep -rli consent server/models server/routes \| wc -l` |
| DLT template files | 0 | `grep -rli "dlt\|templateId" server/models server/services \| wc -l` |

Client reference counts by route name — files under `admin-crm` mentioning each, all zero
except the one screen that exists:

| Route | Files | Route | Files |
|---|---|---|---|
| `stocktakes` | 0 | `retention-samples` | 0 |
| `general-expenses` | 0 | `sample-conversions` | 0 |
| `debit-notes` | 0 | `mr-incentives` | 0 |
| `eway-bills` | 0 | `loyalty-schemes` | 0 |
| `recurring-invoices` | 0 | `drip-campaigns` | 0 |
| `tally` | 0 | `drug-licenses` | 1 |

### Where this baseline disagrees with the brief

The brief carried figures from an earlier tip. These are the differences, measured, so the
workstreams plan against reality:

- **Unbounded reads: 4, not 156.** W44–W60 fixed the list reads; the ratchet now allows
  0 list and 4 totals. Any workstream that treats 156 as the starting point will
  over-scope. The ratchet may only fall from 4.
- **README says 393 suites, not 317.** The typed count was replaced by a generated block
  in W61; `scripts/update-readme-counts.js --check` fails if it drifts.
- **Client tests: 63 files, not 372.** 372 was a test-case count at the time; the files
  now discover themselves and report 394 cases.
- **Models with their own approval fields: 15, not 16.** One model stopped writing
  `approvedBy` since the brief was written. N3 should re-derive its list from the command
  rather than from the brief.
- **`decisionService` call sites: 12, not 14.** Same cause.

### Reading of "keep docs/ under 35 files"

`docs/*.md` is 25. `docs/archive/` and `docs/pilots/` are excluded: the archive exists so
superseded documents do not count against the living set, and the pilots are one file per
workstream by design (23 today). Counting them would make the cap and the pilot
requirement contradict each other.

---

## N0 — housekeeping, delivered as its own PR

**Goal.** Make the repository's own rules true again before any workstream adds to it: the
flag a deployment reads is documented where it is configured, a screen cannot draw its own
search panel, and every workstream has a pilot file an owner can sign.

**What changed.**

| File | Change |
|---|---|
| `render.yaml`, `server/.env.example` | `CREDIT_CONTROL_MODE` documented on both services and in the example, with the warn-then-block rollout written next to it |
| `server/__tests__/envDocumentation.test.js` | the scan now sees a flag passed to a helper, which is how the ledger flags had gone undocumented |
| `admin-crm/scripts/ui-conformance.cjs` | `hand-search-panel` rule |
| `admin-crm/features/invoices/purchase/modals/PurchaseInvoiceItemsCard.tsx`, `admin-crm/features/sales-crm/SampleModal.tsx` | both drew their own search box; both now use the toolbar search |
| `docs/OPERATIONS.md` | two operational notes, each naming the command that checks it |
| `docs/pilots/*.md` | 22 files, every one `Status: pending` |
| `docs/ROADMAP.md` | N0..N12 in one place |
| `scripts/check-pr-size.js`, `.github/workflows/quality.yml` | measures a pull request against the 1,500-line review cap and warns; it never fails the build |

**Switched off.** Nothing in this PR sends, posts or blocks. `CREDIT_CONTROL_MODE` stays
`off`; the documentation is the change, not the behaviour.

**Tests.** Client: 394 cases in 63 files pass, `tsc` and `eslint` clean, conformance scan 0
findings. Server: `npm run lint` clean, and the four ratchet suites (`envDocumentation`,
`massAssignment`, `errorHandler`, `queryBounds`) pass, 9 tests.

**To accept it.** Read the `CREDIT_CONTROL_MODE` paragraph in `render.yaml` and agree the
warn-then-block order is the one the accountant wants. The pilot files need an owner's
signature to move off `pending`; that line is the owner's to change, not the branch's.

**UNVERIFIED.** The full server suite was not run for this PR alone; the four ratchet suites
that this PR touches were. The full suite runs on the last PR of the stack, where the tree
is complete.

---

## N1 — consent, in three modes (part 1 of 4: the gate)

**Goal.** No message leaves the firm without passing one gate, and the owner can see what
that gate would refuse before it is allowed to refuse anything.

**What changed.**

| File | Change |
|---|---|
| `server/services/consentService.js` | the gate: three purposes, the block-mode answer in `strictVerdict`, the mode applied in one place, `shadowReport` |
| `server/models/ConsentCheck.js` | New. What the gate would have refused, with a 90-day TTL, no message text and no phone number |
| `server/utils/featureFlags.js` | `consentEnforcementMode()` — `off`/`warn`/`block`, anything else is `warn` |
| `server/utils/whatsappService.js`, `server/services/emailService.js` | pass the caller's `source` into the gate |
| `server/routes/crm/consents.js` | `GET /shadow-report` behind `consent:manage`, bounded to 366 days and 200 groups |
| `server/routes/auth/auth.js`, `.../medicalReps/{samples,fieldOps,leaves,tourPlans}.js`, `server/utils/digestScheduler.js`, `server/services/notificationJobs.js` | every send names its purpose and its source |
| `server/utils/permissions.js` | `consent:view`, `consent:manage`, `sms:view`, `sms:manage`; `invoice:markPaid`, `settings:view` and `cash:access` stop being permissions at all |
| `render.yaml`, `server/.env.example` | `CONSENT_ENFORCEMENT=warn` on both services |
| `docs/CONSENT_DESIGN.md` | New. The purpose table, the mode table, the report, the rollout |

**Switched off.** `block` is not on. The default is `warn`: the gate decides as `block`
would, records the decision, and lets the message through. Nothing stops sending, and the
API response is unchanged.

**Tests.** `consentModes.test.js` (31) walks every cell of the mode table, the flag's
fallbacks, and a withdrawn doctor still receiving a transactional OTP in all three modes.
`consentShadowReport.test.js` (8) covers the grouping, the 366-day refusal, the empty
window and tenant isolation. `consentEnforcement.test.js`, `consentRoutes.test.js`,
`emailConsentGate.test.js`, `digestScheduler.test.js`, `campaignAnalyticsAccess.test.js`,
`permissionEnforcement.test.js`, `smsTemplateRegistry.test.js` all pass.

**To accept it.** Set `CONSENT_ENFORCEMENT=warn` on both services (it is already in
`render.yaml`), run a full campaign cycle, then read `GET /api/consents/shadow-report` with
an owner token. The number to accept or reject is `people` in the `CONSENT_MISSING`
marketing groups.

**UNVERIFIED.** The counts in the report on real traffic: the tests use synthetic rows. The
first real reading is the acceptance step.

---

## N1 — the consent the firm already holds (part 2: import)

**Goal.** Turn the paper consent the firm can prove into records the gate reads, without
turning anything else into consent.

**What changed.**

| File | Change |
|---|---|
| `server/services/consentImportService.js` | New. `parseCsv` (quoted fields, BOM, CRLF), `decide` (what counts as a decision), `importConsents` (dry run, idempotent, withdrawal wins) |
| `server/scripts/import-consents.js` | New. The CLI: `--file`, `--firm`, `--commit`, `--strict`; dry run by default; tenant-scoped |
| `docs/CONSENT_DESIGN.md` | The import rules as a table |

**Switched off.** Nothing. The script writes only when `--commit` is passed, and only inside
the firm named on the command line.

**Tests.** `consentImport.test.js` — 21 tests: CSV quoting and BOM, every word that is not a
decision, a grant with no wording or no evidence, a withdrawal with neither, dry run writes
nothing, commit writes wording and evidence, a withdrawal on record is never overwritten, a
second run changes nothing, and each skip carries its line number.

**To accept it.** Run the dry run against the real register and read the skip list with the
person who keeps it. The number to accept is `skipped`; the number to trust is `granted`.

**UNVERIFIED.** The shape of the firm's actual spreadsheet. The column names are the contract;
if the real file names them differently, the dry run will skip every row and say so.

---

## N1 — drug licence renewal reminders (part 3)

**Goal.** A licence that expires stops being a date on a screen and becomes work with an
owner, three times before the deadline and once after it.

**What changed.**

| File | Change |
|---|---|
| `server/services/rules/licenceRenewal.js` | Windows of 90, 60 and 30 days plus an overdue window; idempotent by (licence, window); `dryRun` |
| `server/models/Task.js` | `subjectWindow`, and the index that makes the idempotency query cheap |
| `server/services/automationRules.js` | `runRule` passes `dryRun` and does not stamp `lastRunAt` on one |
| `server/routes/system/automation.js` | `POST /api/automation/rules/:type/run?dryRun=1` |

**How it behaves.**

- A licence 45 days out is inside the 60-day window: one task, medium priority, due on the
  expiry date.
- Three weeks later it is 24 days out, inside the 30-day window: a second task, even though
  the first is still open. That is the point of a second nudge.
- At 5 days it is high priority. At -3 days it gets one task, once, and that task stays open
  until somebody renews the licence.
- A second run in the same window raises nothing, whether the earlier task is open or done.

**Switched off.** The rule is created `enabled: false`, as every rule is. An owner turns it
on after reading a dry run.

**Tests.** `licenceRenewalRule.test.js` — 25 tests: every boundary of every window, the
urgent threshold, the second window raising its own task, the overdue task raised once and
left open, the same window never raising twice, a dry run counting what a real run then does,
and `runRule` not stamping `lastRunAt` on a dry run.

**UNVERIFIED.** Nothing about the licence data itself: whether the firm's `expiryDate` values
are maintained is the thing the dry run will show.

---

## G0 — consent and licence follow-ups from the N1 review

**Goal.** Close the four gaps the N1 delta review left open, without widening the consent
surface: the flag that was documented but never deployed, an import that only the shell could
reach, the licence windows the owner asked for, and the written list of what a lawyer must
decide.

**What changed.**

| File | Change |
|---|---|
| `render.yaml` | `CONSENT_ENFORCEMENT=warn` on both services — the gate now runs in staging and production instead of only in tests |
| `server/routes/crm/consents.js` | `POST /api/consents/import`: `consent:manage`, idempotent, 2,000 rows and 1 MiB caps, dry run unless `dryRun: false` |
| `server/services/consentImportService.js` | Refuses a future `consentedOn`, refuses a doctor the firm does not have, and writes one audit entry per applied row |
| `server/scripts/import-consents.js` | `--apply` as an alias for `--commit` |
| `server/services/rules/licenceRenewal.js` | Default windows 90, 60, 30; `closeOpenTasks()` |
| `server/routes/manufacturing/drugLicenses.js` | A renewal closes the reminders that were chasing the old date |
| `docs/CONSENT_DESIGN.md` | "Owner and lawyer must confirm" — seven questions the code cannot answer |

**How it behaves.**

- The import has two doors and one rule behind them. Both default to a dry run, both print
  the same summary, and both refuse to manufacture evidence.
- A grant for a doctor id nobody owns is a skip with the reason `unknown doctor`. The gate
  looks the party up by id, so writing that row would only make the shadow report look clean.
- A renewal closes every open reminder for the licence and appends `Closed: renewed to
  <date>` to the task. A task somebody already completed keeps its own completion time.
- `CONSENT_ENFORCEMENT=warn` is the deployed default, matching the code's own default. Nothing
  is refused until an owner reads the shadow report and switches to `block`.

**Tests.** `consentImport.test.js` 27 (fixture now creates real doctors; future date, unknown
doctor, per-row audit, dry run writes no audit); `consentRoutes.test.js` 15 (dry run, apply,
unknown doctor, row cap, byte cap, unknown field); `licenceRenewalRule.test.js` 28 (new
defaults, urgency without a 7-day window, close-on-renew, already-completed task untouched);
`drugLicenceRegister.test.js` 8 (the route asks for the close on a renewal and not on a
correction). Transactional OTP in all three modes was already covered by `consentModes.test.js`
and is unchanged.

**Switched off.** Nothing new. The import route is behind `consent:manage`, which only owners
and admins hold.

**UNVERIFIED.** That the firm's spreadsheet has a `consentedOn` column at all; the dry run
will say how many rows lack one. Whether `warn` produces a readable shadow report depends on
real traffic, not on this branch.

---

## G1 — observability that a person can act on

**Goal.** Make the four signals an operator needs true, not merely available: a 500 that
reaches the sink, a job that dies loudly, a health answer that names its build, and a screen
that crashes without anyone hearing about it.

**What changed.**

| File | Change |
|---|---|
| `server/src/errorMiddleware.js` | New. The central handler moved out of `app.js` so it can be tested without the whole surface, and now reports every 5xx to `reportError` |
| `server/services/jobQueue.js` | A job that uses every attempt is reported as `JobFailure`, with `requestId: job:<id>`; a retry stays quiet |
| `server/routes/security/clientErrors.js` | `POST /api/client-errors`: unauthenticated like the CSP report, 30/min, 16 kB, seven fixed fields |
| `server/routes/system/system.js` | `POST /api/system/diagnostics/test-error`, 404 unless `ERROR_TEST_ENDPOINT=true`, owner/admin only |
| `server/utils/healthChecks.js` | `/api/health` adds `commit`; `/api/ready` adds `workload` — automation age, dead jobs, queued jobs |
| `admin-crm/utils/crashReporter.ts` | New. Caps the report, sends at most five a run, never throws |
| `admin-crm/app/_layout.tsx` | Wires `reportCrash` into the root `ErrorBoundary` |
| `render.yaml` | `ERROR_TEST_ENDPOINT=false` on both services |
| `docs/operations-health-monitoring-runbook.md` | What reaches the sink, from where, and how to prove the path end to end |

**How it behaves.**

- A 4xx is not reported. A caller's bad request is not an incident, and sending them would
  bury the 5xx that is.
- The error sink is capped at 20 events a minute. A storm shows up as a gap, so the runbook
  tells the operator to read the process log when the cap is hit rather than page twice.
- `/api/ready` answers 200 or 503 on the database alone. A slow workload query reports
  `workload: { error }` and changes nothing, because the probe's promise is reachability.
- The test-error endpoint is off by default, requires `settings:edit`, and only the exact
  string `true` turns it on.

**Tests.** `observabilityWiring.test.js` — 12: a 500 delivered with its request id, a 400
delivered to nobody, the test-error route 404 / 500 / 404-for-`1`, a crash report forwarded
with screen and platform, four refusals (no message, unknown field, 20 kB body, and the flag
spelling), a dead job reported, a retry silent, a firm-less job dead on arrival.
`healthChecks.test.js` — 6: commit naming, workload block, 503 without a database, and a
throwing workload reader that leaves readiness at 200. `crashReporter.test.cjs` — 7: the URL
is this installation's own, caps are applied, five-a-run limit, network failure, server
failure, and no base URL means no request.

**Switched off.** `ERROR_TEST_ENDPOINT` is `false` everywhere. The crash route is live but
sends nothing anywhere unless `ERROR_TRACKING_WEBHOOK` is set, which it is not.

**UNVERIFIED.** That the collector has an alert on it. The application can prove an event
leaves; only the monitoring platform can prove a person is told. `ERROR_TRACKING_WEBHOOK` is
still `sync: false`, so a deploy will not carry a value.

---

## G2 — a release gate somebody can pass

**Goal.** The pipeline proves the code compiles. Nothing proved the release was reviewable,
that the branch was ever checked, or that the thing now answering traffic is the thing that
was approved.

**What changed.**

| File | Change |
|---|---|
| `.github/workflows/quality.yml`, `security-audit.yml` | `ws/**` added to both branch filters — every branch in this programme is named `ws/…`, and those branches were running no checks at all |
| `.github/pull_request_template.md` | New. Risk checklist, "switched off by", gates run locally, and a section for what CI cannot prove |
| `scripts/list-stale-branches.js` | New. Sorts branches into merged / untouched / active; never deletes |
| `docs/RELEASE_AND_ROLLBACK.md` | Deployment step 4 now checks `/api/health`'s `commit` against the recorded SHA, and a branch-hygiene section states the size cap, the sweep and the prefix rule |

**How it behaves.**

- `ws/**` was the whole finding: `quality.yml` and `security-audit.yml` listed `work/**`,
  `project/**`, `refactor/**`, `audit/**`, `perf/**`, `fix/**` and `feat/**`, but not `ws/**`.
  Every branch from `ws/n0-housekeeping` onward was pushed without a lint, test, audit or
  CodeQL run attached to it.
- `list-stale-branches.js` reads `git for-each-ref` and `git branch --merged`, prints three
  groups, and exits 0. It excludes `main`, `master` and the base ref from its own advice.
- The PR template asks for the three things a diff cannot show: what breaks, how it is
  switched off, and what was not verified.

**Tests.** `staleBranchReport.test.js` — 4, against a throwaway repository with a merged
branch, a 45-day-old branch and a branch committed today: the three verdicts, `main` never
listed, age measured from the newest commit, and the printed report saying that it deletes
nothing.

**Switched off.** Nothing. This workstream adds checks and documents; it removes no gate.

**UNVERIFIED.** That GitHub actually ran the new branch filters — that needs a push and a
workflow run, and neither exists yet. CODEOWNERS already names `@shekharbandhuaushdhalaya`
for every path, so no change was made there.

---

## G3 — the interface, measured instead of restyled

**Goal.** Answer "make the UI more modern and minimalistic" with evidence rather than a
redesign. The question assumes the interface is behind; the measurements say it is not.

**What the measurements said.** 61 conformance rules run on every pull request; one has a
deviation, and it is baselined. Zero literal font sizes outside the type scale, zero off-scale
spacing, radius or shadow literals, zero icon-only controls without a name, 27 files using
skeletons rather than spinners, a ⌘K palette, focus rings on every control, dark mode and a
density toggle, reduced motion honoured through `matchMedia` on web and `AccessibilityInfo` on
native. The vocabulary — neutral canvas, one accent, three radii, two motion steps, no shadow
on a card — is already the minimal one and is enforced by rules rather than habit.

**What changed.**

| File | Change |
|---|---|
| `admin-crm/app/+not-found.tsx`, `admin-crm/screens/NotFoundScreen.tsx` | New. An unknown URL rendered expo-router's development page, and a static export shipped that page to production. It now renders the app's own empty state with a way home |
| `docs/UI_STANDARDS.md` | New sections: the measured state with the command for each number, the four changes still worth making in order, and how to add a screen |

**The four changes still worth making**, recorded with the files that hold them:

1. Retire the 13 hand-drawn row dividers — the last baselined deviation, in nine style sheets.
2. Replace the post-sign-in workspace spinner with a skeleton; the first-paint branded loader stays.
3. The 404, done here.
4. Decide whether the density toggle earns its place; nothing measures whether anyone uses it.

**Switched off.** Nothing.

**UNVERIFIED.** That the 404 renders correctly in a static export — that needs `npm run build`
and a browser, and this workstream ran `typecheck`, `lint` and the 430-test client suite but
not a visual check. The rule that caught the first attempt at this screen
(`root-level-domain-screen`) is the reason it is a lazy wrapper like every other route.

---

## G4 — make the readiness checklist measurable again

**Goal.** `docs/PRODUCTION_READINESS_CHECKLIST.md` is the document that says what is
missing. Three of its open items quoted numbers from before this programme, so a reader
could not tell what was left from what had been fixed.

**What changed.** Numbers replaced with today's measurements, and the error-tracking
blocker rewritten to say what landed and what is genuinely not code.

| Item | Was | Now (2026-12-21) |
|---|---|---|
| Files over 600 lines | 19, largest `useMrWorkspace` 923 | 5, all type/API tables; largest `utils/api/domains/manufacturing.ts` 857. Every screen hook named before is under the line |
| Machine-generated style keys | 284 | 69 |
| Unbounded `Model.find(` in routes | 179 | 157, ratcheted in `queryBoundsRatchet.test.js` |
| `AppModal` files on `ModalForm` | "40 dialog files re-assemble header and footer" | 19 of 58 use `ModalForm`; the other 39 still assemble their own |
| Error tracking | "sink landed, choose an endpoint" | sender complete on all four paths; what remains is a webhook value and an alert, which is an owner action |

**Why the error-tracking item stays open.** The application can now prove an event leaves
the process from a 5xx, a dead job, a process hook and a crashed screen. It cannot prove
that anybody is told, because `ERROR_TRACKING_WEBHOOK` is `sync: false` and unset. A
checklist that closed this item would be claiming the second thing on the evidence of the
first.

**Switched off.** Nothing.

**UNVERIFIED.** That the five remaining long files are worth splitting on their own terms;
the measurement says they are long, not that the split would help. The item keeps its
`[ ]` for that reason.

## Baseline R0 (2026-12-21, `origin/main` @ `1f4810b3`)

> **Status note (2026-12-21, later the same day).** The stack measured below has since been
> merged into `main`; see *Landing — every workstream on `main`* at the end of this file. The
> numbers in this section are the snapshot taken before that merge, and the "merged?" row is
> a record of that moment, not of today.

Every number below came from a command run on that commit, not from a brief.

| Measure | Command | Value |
|---|---|---|
| `main` tip | `git rev-parse --short origin/main` | `1f4810b3` (PR #252, 20 Dec) |
| `ws/g0`..`ws/g4` merged? | `git merge-base --is-ancestor origin/<b> origin/main` | none merged; the stack is 3–7 commits ahead and 0 behind |
| Client tests | `cd admin-crm && node scripts/test-frontend.cjs` | 423 tests in 67 files, all pass |
| Server test files | `ls server/__tests__/*.test.js \| wc -l` | 403 |
| DB-backed server suites | `grep -rl MongoMemoryServer server/__tests__ \| wc -l` | 83 |
| Unbounded reads ratchet | `server/__tests__/unboundedReadBaseline.json` | list 0, totals 4 (`finance/payments.js` 3, `sales/salesFlex.js` 1) |
| Coverage floor | `server/jest.config.js` | statements 56, branches 44, functions 60, lines 60 |
| UI conformance | `cd admin-crm && node scripts/ui-conformance.cjs` | one non-zero rule: `hand-row-divider` 13 findings in 9 files |
| Flags in `render.yaml` | `grep -c '^\s*- key:' render.yaml` | 51 keys, present for both services; `CONSENT_ENFORCEMENT` is **absent** (it arrives with `ws/g0`) |
| Branch hygiene | `git rev-list --left-right --count origin/main...origin/<b>` | `ws/n0a-hygiene` and `ws/n1a`..`ws/n1f` are 16 behind `main`; never merge them |

Two things the brief said that the commands disagree with, recorded so the next person does
not inherit the wrong number:

- **"All 22 files in `docs/pilots/` read `Status: pending`"** — accurate: 22 of the 23 files
  carry `Status: pending`. The 23rd, `docs/pilots/w1.md`, carries no status line at all, so
  the C5 gate can never read it as accepted or rejected. Not this programme's file to change
  (C2), recorded here so nobody reads a missing status as a pending one.
- **"Main still has a consent gate with no mode flag"** — correct, and `CONSENT_ENFORCEMENT`
  is absent from `render.yaml` on `main` too, which is why `ws/g0` adds it to both services.

## R0 — the release gate's remaining paperwork, and the CI guarantee behind it

`ws/r0-observability-gate`, cut from `origin/main`. R0 asked for eight items. Four of them
change files that only exist on `ws/g1` (`clientErrors.js`, `system.js`, `healthChecks.js`) or
`ws/g2` (`scripts/list-stale-branches.js`), and C3 forbids stacking on an unmerged branch, so
those four are **waiting for merge of `ws/g1-observability` and `ws/g2-release-gate`**:

| Item | State |
|---|---|
| (a) `CLIENT_ERROR_REPORTING` flag | waiting for `ws/g1` — the route it guards does not exist on `main` |
| (b) `{"confirm":"raise-a-500"}` on the diagnostics route | waiting for `ws/g1` |
| (c) per-scheduler last-run age in health | waiting for `ws/g1` — `healthChecks.js` is that branch's file |
| (h) record `list-stale-branches.js` output | waiting for `ws/g2` — the script is that branch's file |

What this branch does:

- **(d) Alert thresholds with numbers.** `docs/operations-health-monitoring-runbook.md` said
  "agreed error budget" for every signal and nothing had been agreed. Thirteen rows now carry
  a starting number, the reason for it, and a box for **owner confirms**.
- **(e) Per-path code owners.** `.github/CODEOWNERS` had a `*` rule and five paths. It now names
  the ledger and journal models, the accounting and finance routes, consent, decisions, credit
  control, the automation services and routes, `featureFlags.js` and `.env.example`. Every path
  was checked to exist on this commit: `consentImportService.js` and a `utils/ledger*.js` glob
  were dropped because they do not.
- **(f) Branch protection.** `docs/RELEASE_AND_ROLLBACK.md` gains a table of the settings the
  owner must enable, with the exact required-check job names from `quality.yml`. Branch
  protection is a GitHub setting; a workflow cannot enforce it.
- **(g) The DB-backed suites run on every pull request — now guaranteed.** They already did:
  `test:ci` is unfiltered jest and the backend job runs it in three shards. What was missing was
  anything that would notice if that stopped. `server/__tests__/ciDbSuiteCoverage.test.js` (5
  tests) fails if `test:ci` gains a path filter, if `jest.config.js` gains
  `testPathIgnorePatterns`, if the workflow stops sharding, if the workflow sets a skip
  variable, or if the DB-backed suites fall below 73 of the tree. Verified to fail by adding a
  `testPathIgnorePatterns` line and watching it go red.

Nothing in R0 changes application behaviour, so no flag is added and no flag is enabled.

### Suggested, not started

- The four waiting items above, once their branches merge.
- `docs/pilots/` holds 23 files; the brief says 22. Worth a sentence in the pilots README
  rather than a code change.
## R1 — the login policy, the audit gaps it found, and the CSP tooling

`ws/r1-security-hardening`, cut from `origin/main`.

**(a) MFA by role, behind two flags.** TOTP existed per user and nothing made anyone use
it. `MFA_ENFORCEMENT=off|warn|block` (default `warn`, and the fallback for an unrecognised
value — a typo must not lock the owner out) with `MFA_REQUIRED_ROLES=owner,admin`. The
check runs after the firm membership is resolved, because the effective role at login is the
membership's, not the user record's. `warn` lets the login through and records
`LOGIN_MFA_MISSING`; `block` refuses with 403 and records `LOGIN_BLOCKED_MFA`. Seven tests
against a real database and a real login; five of them fail without the change. The client
carries the flag to the login screen and tells the user once.

**(b) Sessions.** The review found less missing than expected: refresh tokens already rotate
atomically, password change and reset already revoke every session, and `lastUsedAt` was
already maintained by rotation. The one control that did not exist was an idle timeout.
`SESSION_IDLE_TIMEOUT_MINUTES` (0 = off, the default; an unparseable value is off, not zero)
enforces it at refresh and revokes the session when it trips. Five tests.

**(c) CSP.** `server/scripts/summarise-csp-reports.js` reads the log lines the API already
writes, groups them by directive and blocked URI, and separates our pages from browser
extensions — the distinction that makes a report list actionable. Four tests.
`docs/CSP_ENFORCEMENT_RUNBOOK.md` has the three-file change, the verification and the
rollback. The finding that matters: `style-src 'unsafe-inline'` cannot be removed while the
UI is react-native-web, which injects its stylesheet at runtime. `app/` has zero inline
`style={{}}` props and 125 files using `StyleSheet.create`; the header requirement comes
from the framework, not our markup. Recorded as an accepted risk with compensating controls.

**(d) Audit coverage — and three real gaps.** `privilegedAuditCoverage.test.js` names
fourteen actions and asserts each still writes its entry, then proves one end to end. It
found that four of the six RBAC routes, both user-administration routes and licence creation
wrote nothing:

| Action | Before | After |
|---|---|---|
| Role change (`PUT /api/auth/users/:id`) | no entry | `USER_ROLE_CHANGED`, with before and after |
| User removal (`DELETE /api/auth/users/:id`) | no entry | `USER_REMOVED` |
| Role create / permission change / role delete / permission reset | no entry | `ROLE_CREATED`, `ROLE_PERMISSIONS_CHANGED`, `ROLE_DELETED`, `ROLE_PERMISSIONS_RESET` |
| Drug licence create | no entry | `DRUG_LICENCE_CREATED` |

A permission change is the one edit that can hand a role the ability to do everything else,
so that entry records both sides of the change. Six of the sixteen tests fail without the fix.

**(e) `docs/SECURITY_REVIEW_PACK.md`** — reading order, the auth and authorisation models,
the three places a multi-tenant system usually leaks, the data flows that leave the system
(Tally, WhatsApp, Gemini with aggregates only, error tracking), four accepted risks with
reasons, and what is explicitly not defended against.

Flags added, all documented in `server/.env.example` and both `render.yaml` blocks:
`MFA_ENFORCEMENT=warn`, `MFA_REQUIRED_ROLES=owner,admin`, `SESSION_IDLE_TIMEOUT_MINUTES=0`.

### Suggested, not started

- Turn `MFA_ENFORCEMENT` to `block` once the owner has enrolled; the runbook order is
  warn for a week, read `LOGIN_MFA_MISSING`, then block.
- Set `SESSION_IDLE_TIMEOUT_MINUTES` after measuring how long a counter machine really sits
  idle between sales.
- Enforce the CSP for the directives that are quiet — see the runbook's step 3.
## R2 — the two reads that loaded the whole ledger

`ws/r2-query-bounds`, cut from `origin/main`.

The ratchet (`unboundedReadRatchet.test.js`) was already in place: no unbounded *list* read
on a growing collection, and every remaining *totals* read carries a written reason. What it
was recording was true and still wrong. `/api/payments/reconciliation/party-balances` read
the firm's entire invoice and payment history into memory on every call, because a balance
check has to see every movement. It does — it just does not have to hold them.

`createPartyBalanceReconciler` accumulates one running total per party; `eachPage`
(`utils/pageThrough.js`) walks a query in pages cut on `_id`. The route now streams 1000
rows at a time and the service keeps the same answer. `reconcilePartyBalances` remains as a
thin wrapper, so the twelve existing reconciliation tests run unchanged, and a new case
feeds the movements in pieces and asserts the result equals the single-pass result.

### The fix that does not work, and why it matters

The obvious way to stream is `Query.cursor()`. It throws on these models:
`utils/tenantPlugin.js` adds the firm filter in a `pre('find')` hook and Mongoose does not
support cursors on queries with middleware. The workaround, `Model.collection.find()`,
bypasses the hook and would silently drop the tenant filter — a data leak disguised as a
performance fix. Paging through ordinary queries keeps the hook; `pageThrough.test.js`
asserts every row returned belongs to the firm the page was opened for. Both the trap and
the `$group` next step are written down in `docs/QUERY_BOUNDS.md`.

The ratchet count does not fall from four. That is the design working: the two sites still
compute a total, so they still need their reason; what changed is the memory they use, not
the rows they read. Capping them would have produced a wrong balance with no error.
## R3 — the two pilots the release documents were missing

`ws/r3-pilot-docs`, cut from `origin/main`.

The tree had twenty-two pilots: twelve feature areas (`n1`–`n12`) and ten wave
retrospectives (`w1`–`w11`). It had none for the release itself, which is the one part of a
staged go-live that cannot be rehearsed on a laptop.

- `docs/pilots/r3.md` — the release rehearsal, run on staging against a restored copy of
  production. The number is *steps that needed a phone call*; the target is zero and the
  first run will not be zero.
- `docs/pilots/r4.md` — the go-live weekend, in stages, so a failure at any stage leaves a
  working system behind. The number is *days until the old register was closed*, because the
  staged go-live is finished when the notebook is in a drawer, not when the software is
  deployed.

Both are grounded in `docs/RELEASE_AND_ROLLBACK.md` and `docs/RESTORE_DRILL.md`, and both
follow the existing pilot shape exactly: a Status line only the owner moves, the artefact
the pilot retires, a before/after number, tasks written as "done unaided means", and a
confusion table that is the actual output.

`docs/pilots/README.md` indexes all twenty-four so the series can be found at all — it had
no index, and a pilot nobody can find is a file, not a process.

No code changes, so no test counts move: 403 server suites, 67 client test files, 109
documents with every link resolving.
## R4 — the pilot kit: a sitting that produces fixes

`ws/r4-pilot-kit`, cut from `origin/main`.

R3 added the two release pilots. A pilot is only worth the sitting if the confusion table
comes back answered, and the tree had nothing that made that happen: no sheet to write on,
no place to sign, and no way to tell a finished pilot from one whose table was left
half-filled.

- `docs/pilots/OBSERVATION_SHEET.md` — one sheet per person per sitting. The rules that
  matter are the ones a watcher breaks under pressure: do not help, write the words they
  used rather than your summary, and count the phone calls. It carries a good row and a bad
  row side by side, because "improve UX" is what a table looks like when it is being
  filled in to look finished.
- `docs/pilots/SIGN_OFF.md` — the record: who ran it, who sat with it, the number before and
  after, how many rows carry a decision, and the name of the person accepting it.
  `needs-changes` is documented as the normal first answer.
- `scripts/pilot-observations.js` — reads the confusion table out of every pilot.
  `--check` fails when a pilot is marked `accepted` while a row still has an empty third
  cell. That is the half of the rule a script can see; the other half — whether "stays
  because the accountant prefers the paper slip" is a reason or an excuse — belongs in the
  sign-off, above the name.

`docs/pilots/OBSERVATION_SHEET.md` is also the file the CSP runbook tells the pilot to
attach to, so that reference now resolves to something.

Gates: client `node --test tests/docConsistency.test.cjs` 13 pass (5 new); 108 documents,
every link resolves; README counts current.
## R5 — the finance section said the ledger was missing, and the ledger was there

`ws/r5-finance-truth`, cut from `origin/main`.

`docs/OPERATION_COVERAGE.md` M10 said "the GL, cost centres, budgets, fixed assets, vendor
TDS, 2B reconciliation and statements are absent. This is the largest single gap in the
system." The first, third-from-last and last of those are wrong:

- four ledger models (`LedgerAccount`, `JournalEntry`, `LedgerEntry`, `LedgerPeriod`) and
  four posting services put every document into double-entry;
- `server/routes/accounting/index.js` serves trial balance, P&L and balance sheet, with
  journal reversal, period lock, close and reopen, and opening balances;
- `services/cogsService.js` and `/api/accounting/cogs/*` do batch and product costing.

The error ran in the safe direction — the document understated the system — but it is the
same class of error the roadmap calls out, and it is the one an accountant reads before
deciding whether they can close a month in the system rather than in Tally.

The root cause is structural: an `exists` claim can be checked (the cited file is there or
it is not) and an `absent` claim cannot, so nobody ever checked the absences and one of them
rotted.

- M10 rewritten as an **Exists** list with cited paths and an **Absent** list that says what
  the boundary actually is: cost centres, budgets, fixed assets, cash book and petty cash,
  vendor TDS, GSTR-2B, multi-bank and PDC, cheque printing, cash flow statement, auditor
  pack, and payment execution (the payment run is a decision rule, not a bank instruction).
- `scripts/check-coverage-claims.js` holds those claims as data. An `exists` claim fails when
  its evidence disappears; an `absent` claim fails when a file matching it appears; the
  status word in the document must match the table.
- Four tests in `docConsistency.test.cjs`, including the regression itself: `Budget.js`
  appearing under a claim of absence.

Mutation check, on the real tree: `touch server/models/Budget.js` makes the script exit 1
with `M10: budgets — claimed to be absent, but server/models/Budget.js exists`.

Gates: client 432 tests pass, 12 in docConsistency (4 new); 106 documents, every link
resolves; README counts current.
## R6 — motion the app already had a vocabulary for, applied to the two surfaces that ignored it

`ws/r6-motion`, cut from `origin/main`.

`constants/theme.ts` has carried `Motion.fast` (160ms) and `Motion.base` (240ms) since the
visual refresh, and four files used them. The two surfaces every screen goes through did not:

- `AppModal` — 87 call sites — asked React Native for `animationType="fade"` on web and
  `"slide"` on native. That animation runs off the UI thread, does not use the tokens, and
  ignores the operating system's reduced-motion setting entirely.
- `WorkspaceTabs` snapped a 2px border from one tab to the next with no transition.
- `app/_layout.tsx` slid the navigation drawer with `Motion.base` and no reduced-motion check.

All three now read the setting and animate `opacity`/`transform` on the UI thread:

- `AppModal` fades the overlay and rises the panel 8px with a 0.985 → 1 scale, over
  `Motion.base`. Exit is deliberately not animated: the `Modal` unmounts and delaying the
  close would hold the dialog open after the caller asked it to go.
- `WorkspaceTabs` measures each tab once (`onLayout`) and slides one indicator between them
  over `Motion.fast`. Until the active tab has been measured the per-tab border stands in, so
  the selected state is never missing.
- The drawer takes `duration: 0` when the system asks for reduced motion.

A new conformance rule, `motion-without-reduced-motion`, counts a file that calls
`withTiming`/`withSpring`/`withRepeat` or `Animated.timing`/`spring` without reading
`useReducedMotion` or `useReducedMotionPreference`. It is at zero, and the three rules above
are written into `docs/UI_STANDARDS.md` so the rule has a documented home.

Verified in a browser, not by reading: exported the web build, ran the API against a local
Mongo with a seeded admin, and served both on one origin. The tab indicator moved under
"MR & Field" with a single 2px line and no doubled border; the "New customer" dialog opened
with its overlay dimmed and the panel settled (not stuck mid-transform), and Cancel closed it
with the page restored. Stack torn down afterwards.

Gates: client 425 tests pass, 31 in uiConformance (2 new); `npm run lint` clean;
`tsc --noEmit` clean; `expo export --platform web` succeeds; 106 documents, every link
resolves.

---

## Landing — every workstream on `main` (2026-12-21)

**What happened.** Fourteen open pull requests were merged into `main` in dependency order.
Nine of them were stacked, so the two branch tips that already contained the stack were
retargeted to `main` instead of merged one at a time: #254 carried N1, G0, G1 and G2, and #259
carried G3 and G4. #258 was closed as superseded, because every commit on it was already in
#259's branch.

| Order | PR | Branch | Carried | Merge commit |
|---|---|---|---|---|
| 1 | #254 | `ws/n1-licence-windows` | #253, #255, #256, #257 | `7c108e84` |
| 2 | #259 | `ws/g4-checklist-truth` | #258 | `3e109164` |
| 3 | #260 | `ws/r0-observability-gate` | — | `21c91836` |
| 4 | #261 | `ws/r1-security-hardening` | — | `b00e281b` |
| 5 | #262 | `ws/r2-query-bounds` | — | `8278c6dd` |
| 6 | #263 | `ws/r3-pilot-docs` | — | `f10d680b` |
| 7 | #264 | `ws/r4-pilot-kit` | — | `89efd4be` |
| 8 | #265 | `ws/r5-finance-truth` | — | `391f2baa` |
| 9 | #266 | `ws/r6-motion` | — | `3e01fdaf` |

`main` moved from `1f4810b3` to `3e01fdaf`: 32 commits, 98 files, +5,861 / −244 lines.

**What had to be resolved.** The six R branches were all cut from `1f4810b3` and every one of
them appended to the same two documents, so each merge conflicted there; only two conflicts
were in code.

| Conflict | Resolution |
|---|---|
| `docs/PROGRAMME_LOG.md`, eight times | Both entries kept. The merge order is the reading order, so the incoming entry comes first and the branch's own entry follows it |
| `README.md`, three times | Regenerated with `node scripts/update-readme-counts.js` rather than picking a side; a hand-picked count is stale by the time it is committed |
| `docs/operations-health-monitoring-runbook.md` (R0) | Both sections kept: "what reaches the sink" and "proving the alert path" came from G1, "suggested thresholds (owner confirms)" from R0 |
| `server/utils/featureFlags.js` (R1) | Both families kept: `consentEnforcementMode()` from N1, and `mfaEnforcement()`, `mfaRequiredRoles()`, `sessionIdleTimeoutMinutes()` from R1 |
| `render.yaml` (R1) | Both env blocks kept, in the production and the staging service alike |
| `admin-crm/tests/docConsistency.test.cjs` (R5) | Both test groups kept. The merge consumed the closing brace shared after the hunk, so it was restored; the file runs 17 tests again |

**Verified on the merged `main` (`3e01fdaf`), not on the branches.**

| Check | Command | Result |
|---|---|---|
| Server suites | `npx jest` in `server` | 414 suites, 2,548 tests, all pass |
| Client tests | `npm test` in `admin-crm` | 441 tests, all pass |
| Client lint | `npm run lint` in `admin-crm` | `check-hooks-queue` clean, `dead-exports` clean, ESLint 0 warnings |
| README counts | `node scripts/update-readme-counts.js --check` | current |
| Doc links | `node scripts/check-doc-links.js` | 116 documents, every `.md` link resolves |
| Coverage claims | `node scripts/check-coverage-claims.js` | 18 existence and 9 absence claims hold |
| Branch landed | `git merge-base --is-ancestor origin/<branch> origin/main` | 12 of 14 branches exit 0 |

The two that do not are `ws/g0-consent-licence-followups` and `ws/g1-observability`. Each is
missing exactly one commit from `main`, and that commit is the merge #256 or #257 created on
the branch itself: those two merges happened after their target branch had already been merged
upward. `git log --oneline origin/main..origin/ws/g0-consent-licence-followups` lists one
merge commit and no work, and the same command on `ws/g1-observability` lists one. Nothing is
left behind.

**Nothing was switched on.** The landing changed no flag value: `CONSENT_ENFORCEMENT` and
`MFA_ENFORCEMENT` stay `warn`, `SESSION_IDLE_TIMEOUT_MINUTES` stays `0`, the ledger flags stay
off, and `ERROR_TEST_ENDPOINT` stays unset. Each workstream's own section records what its
flag does and who has to accept it before it moves.

---

## T1 — observability gaps and session controls (in review, `ws/t1-observability-gaps`)

The programme section for this task is written in T7. This entry records only what T1 found
and was not allowed to build.

### Suggested, not started

- **A test for revoking every session when the password changes or is reset.** Both controls
  exist (`server/routes/auth/auth.js:616-621` and `:723-728`) and neither has a test. The
  session-controls table in `docs/SECURITY_REVIEW_PACK.md` records the gap rather than
  closing it, because T1's brief said to inspect and record, not to add tests.
- **Record the digest and expiry-watch run times.** `/api/ready` now lists every scheduler,
  but nothing persists the last run of those two jobs — the `SchedulerLock` row is deleted
  when the lease is released — so both read `lastRunAt: null` until somebody records it.
  Recording it means editing `server/server.js`, which is outside T1's allow-list.

---

## T2 — a load test that reports a number, and the three limiters it found

`ws/t2-load-test-kit`.

The programme had no way to answer "is it slow" except by using the app and guessing.
`server/scripts/seed-load.js` builds a firm with customers, items, invoices and MR visits;
`server/scripts/loadtest.js` drives nine flows through autocannon and prints p50, p95, p99 and
an error rate per flow; `server/perf-budget.json` holds one ceiling per flow and
`server/scripts/check-perf-budget.js` compares a run against it. `docs/LOAD_TEST.md` records the
machine, the dataset, the results and the query plans.

Both scripts refuse to point anywhere but localhost, and neither has an off switch. A load test
aimed at a deployment is an outage with a stopwatch attached.

### What the first runs measured was the limiters, not the routes

The first four attempts reported 8,000 to 19,000 requests a second with an error rate near 1.
Every response was a 429. The app caps a single client three times over:

| Limiter | Where | Default | Consequence for a load test |
|---|---|---|---|
| Edge | `src/app.js`, `API_RATE_LIMIT_PER_MINUTE` | 300 a minute | The first ceiling, per address |
| Signed-in user | `middleware/authenticateJWT.js`, `AUTHENTICATED_USER_RATE_LIMIT_PER_MINUTE` | 240 a minute | 4 requests a second is the most one account can sustain |
| Firm | `middleware/authenticateJWT.js` | 600 a minute, hard-coded | 10 requests a second per firm, and no environment variable moves it |

The two configurable ones are raised for the run because they are configuration, not code. The
firm limiter is left alone and the load is kept at 5 requests a second, under it. That is worth
writing down for its own sake: at production defaults a single firm cannot exceed 600
authenticated requests a minute, which is a design decision nobody had stated in one place.

`login` could not be measured at all. `authLimiter` allows 20 requests a minute, so at any rate a
timed run can produce, the 21st request in a minute is a 429; the 174.6 ms p95 recorded in the
first run is the limiter's answer time. It needs a request-count run rather than a timed one, and
`docs/LOAD_TEST.md` says so rather than reporting a number that looks like a route.

One implementation note that cost an hour: autocannon 9 removed the per-run `onResponse` option.
The callback silently never fires, the sample array stays empty, and the summary prints zeros
for every percentile while the traffic is real. The response times are collected from the
instance's `response` event instead.

### The numbers

Measured on 4 vCPU (AMD EPYC 9B14), Node v24.22.3, an in-memory replica set of one, with 40
customers, 60 items, 400 invoices and 200 visits over 60 days, at 5 requests a second, 2
connections, 25 seconds per flow (125 samples each). All eight authenticated flows returned zero
errors.

| Flow | p50 | p95 | p99 |
|---|---|---|---|
| `order-list` | 2.46 ms | 4.77 ms | 11.02 ms |
| `invoice-create` | 8.70 ms | 11.88 ms | 24.61 ms |
| `stock-list` | 1.68 ms | 3.54 ms | 5.11 ms |
| `trial-balance` | 2.04 ms | 4.08 ms | 5.39 ms |
| `mr-visit-log` | 6.03 ms | 9.67 ms | 19.13 ms |
| `dashboard` | 3.39 ms | 5.79 ms | 8.42 ms |
| `reports` | 3.51 ms | 5.58 ms | 9.20 ms |
| `consent-shadow-report` | 1.78 ms | 3.54 ms | 5.09 ms |

These are floors, not forecasts: the seed writes customers, items, invoices and visits and
nothing else, so `order-list` and `stock-list` read an empty collection and the dashboard
aggregates over nearly empty ones. `docs/LOAD_TEST.md` says that next to the table instead of
leaving a reader to assume the dataset was production-shaped.

### The query plans

`explain('executionStats')` on the two reads behind the slowest flows.

`invoice-create` runs `find({type:'purchase', invoiceNo, supplierName})` to refuse a duplicate.
The planner picks `IXSCAN` on `type_1_date_-1` and examines 127 keys to return 0 documents —
every purchase invoice of the firm, because neither the invoice number nor the supplier is in
the index it chose. At the seed's default of 12,000 invoices that is 12,000 keys per create. It
is an index scan, not a collection scan, so no index was added; it is recorded below instead.

`mr-visit-log` looks the doctor up with an unanchored, case-insensitive regex and the plan is
`COLLSCAN`. The collection holds two documents, so it costs nothing today, and no index can
serve that pattern — a `name` index would not be chosen for it. Changing the match is a product
decision, not a load-test fix.

### Suggested, not started

- **An index for the invoice duplicate check.** `{type: 1, invoiceNo: 1, supplierName: 1}` on
  `Invoice` would turn the 127-key walk into one key lookup. Not added here: `models/Invoice.js`
  is outside T2's allow-list, and the current plan is an index scan, so nothing is broken today.
- **A request-count mode for `loadtest.js`**, so `login` can be measured under its 20-a-minute
  limiter instead of being reported as unmeasured.
- **A seed that writes orders and stock rows**, so `order-list` and `stock-list` measure a
  populated collection rather than the empty one.

### The list, now with teeth

Each line of the plan's "modern and minimal" list names its check, and two counts that the
earlier text implied were finished are stated instead:

- `fontVariant: ['tabular-nums']` was written in four places (`Money`, the two KPI values in
  `WorkspacePrimitives`, the accounts row); all four spread `NumericText`, and a test fails on
  any other one.
- The zebra is painted by `DetailRow.striped`; a scan fails on a hand-written `% 2` row tint.
- 406 style bodies still carry two or more names (1,973 entries) and 389 styles still put a
  third weight on a text role. Both are ratcheted in `tests/uiConformance.test.cjs`: the
  counts may fall, never rise. Naming them is a token-layer change; converting the weights is
  a design decision across 114 files.

### Verified

| Check | Command | Result |
|---|---|---|
| Server suites | `npx jest` in `server` | 417 suites, 2,606 tests, all pass |
| Client tests | `npm test` in `admin-crm` | 442 tests, all pass |
| Type check | `npm run typecheck` in `admin-crm` | 0 errors |
| Client lint | `npm run lint` in `admin-crm` | 0 warnings |
| Budget against the measured run | `node scripts/check-perf-budget.js --results /tmp/loadtest.json` | no problems |
| Doc links | `node scripts/check-doc-links.js` | 117 documents, every `.md` link resolves |
| Coverage claims | `node scripts/check-coverage-claims.js` | 18 existence and 9 absence claims hold |
| Changed lines | `git diff --numstat` against `origin/main` | 1,365 against a cap of 1,500 |

### Recheck, 2026-12-23: the kit judged a run by its length

`ws/t2-perf-run-shape`.

The kit was re-run on the same machine spec. It works, and the numbers hold, but the checker could
not tell a regression from a short run. A ten-second exploratory run — 50 samples per flow instead
of 125 — reported six breaches against the same server that a twenty-five-second run cleared with
two, and two of those six (`stock-list` 4.74 → 3.57, `mr-visit-log` 23.42 → 8.85) crossed back
under budget purely because the run got longer. A p95 is a position in a sorted list: with 50
samples it is the third-worst, with 125 the seventh-worst. Warning about the route when the run is
short teaches people to ignore the ceiling, which is the one failure mode the budget file exists to
prevent.

So the budget now records what it was measured from: `samples` per scenario, and `baselineRun`
(duration, connections, rate, scenario count) for the file. A report that does not match is
reported as **not judged** and does not fail — exit 0, `"not judged"` on every row, a
`notComparable` line saying why, and `judged`/`notJudged` counts in the output so a run that judged
nothing cannot read as a pass.

One ceiling moved, and only one: `dashboard` 6ms → 8ms with `raisedBecause`. Five measurements
bracketed it at 5.96–6.94 on the same machine, so a 6ms ceiling failed about half the time. Eight
keeps a band of headroom and still catches a scan. `invoice-create` (15.83 in one full run, 10.34–11.35
alone) and `mr-visit-log` (11.94 in one full run, 8.50–8.72 alone) each breached once and not twice,
so their ceilings stayed where they were: the sequence moved, not the route.

### Verified

| Check | Command | Result |
|---|---|---|
| Kit suite | `npx jest __tests__/loadTestKit.test.js` | 47 tests pass, including seven new ones for the not-judged rules |
| Budget file | `node scripts/check-perf-budget.js` | no problems |
| Ten-second run | `node scripts/check-perf-budget.js --results /tmp/lt-all.json` | `judged 0, notJudged 9`, refused as a 10s run |
| Twenty-five-second run | same, on `/tmp/lt-25.json` | `judged 8`, one breach (`dashboard` 6.15 against the old 6ms ceiling, now 8ms) |
| Repeat run | same, on `/tmp/lt-25b.json` | `judged 8`, one breach (`mr-visit-log` 11.94 against 10) |
| Isolated repeats | `--only invoice-create` / `--only mr-visit-log` ×3 | 10.34–11.35 and 8.50–8.72, both under budget |
| Doc links | `node scripts/check-doc-links.js` | 117 documents, every `.md` link resolves |

## T3 — the duplicate check that was already impossible

`ws/t3-purchase-duplicate-index`, cut from `ws/t2-load-test-kit`.

T2 measured `POST /api/invoices/purchases` running a `find({type:'purchase', invoiceNo,
supplierName})` before every insert and suggested an index for it. The index was already there.
`models/Invoice.js` declares `{invoiceNo, supplierName}` unique on purchase invoices, and
`utils/tenantPlugin.js` rewrites every unique index to lead with `firmId`, so the collection
carries `firmId_1_invoiceNo_1_supplierName_1 [partial]`. A duplicate was never possible.

The planner could not use it. The plugin also folds `firmId: {$type: 'objectId'}` into the
partial filter, and a query that says `firmId: <id>` does not syntactically imply
`firmId: {$type: 'objectId'}`, which is how MongoDB decides whether a partial index is eligible.
So the query fell back to `type_1_date_-1` and walked every purchase invoice of the firm. Measured
at 12,000 invoices (4,000 purchase): 4,000 keys and 4,000 documents examined to return 0, 12 ms,
on every create.

The fix is not an index. The pre-flight query is gone, the insert is the check, and the existing
`E11000` branch returns the same 400 with the same sentence, now built from `err.keyValue` so it
still names the supplier. Two things improve and one closes: a query leaves the create path, the
answer comes from the index that already decided it, and the check-then-act race between two
concurrent creates is no longer a race.

### The test suite was not testing the index

The first run of the new duplicate test failed with two 201s. `__tests__/invoicePosting.test.js`
drops the database in `beforeEach`, `dropDatabase()` takes the unique indexes with it, and
Mongoose builds indexes once at model init — so after the first test, nothing enforced
uniqueness and the old duplicate test passed only because of the pre-flight query it was meant to
be checking. `beforeEach` now calls `Invoice.syncIndexes()` after the drop.

That pattern is worth looking for elsewhere: any suite that calls `dropDatabase()` and then
asserts on a unique constraint is asserting nothing. This change fixes the file it touches and
names the pattern; it does not claim to have audited the rest.

### Verified

| Check | Command | Result |
|---|---|---|
| Focused suite | `npx jest __tests__/invoicePosting.test.js` in `server` | 15 tests, all pass |
| Server suites | `npx jest` in `server` | 417 suites, 2,608 tests, all pass |
| Server lint | `npx eslint routes/sales/invoices.js __tests__/invoicePosting.test.js` | 0 |
| Plan at 12,000 invoices | `explain('executionStats')` on the removed query | 4,000 keys, 4,000 docs, 0 returned, 12 ms |
| Unique index present | `Invoice.collection.indexes()` | `firmId_1_invoiceNo_1_supplierName_1 [partial]` |

## T4 — a login number, from a request count instead of a stopwatch

`ws/t4-login-count-mode`, cut from `ws/t3-purchase-duplicate-index`.

T2 left `login` as "not measured" and wrote why: `authLimiter` is hard-coded at 20 requests a
minute, so a timed run puts the 21st request of the minute into a 429 and the p95 becomes the
limiter's answer time. It needed a request count, and the tool did not have one.

It has one now. `--count <n>` sends a fixed number of requests instead of running for a duration,
`--rate` paces them, and the report records `mode: "count"`. Signing in is skipped when every
selected scenario is anonymous, because that sign-in is itself a request to `/api/auth` and would
have been one of the twenty.

Measured 2026-12-10 on the machine and dataset in `docs/LOAD_TEST.md`:

| Command | p50 | p95 | p99 | Error rate | Samples |
|---|---|---|---|---|---|
| `--only login --count 20 --rate 1` | 85.15 | 104.45 | 110.08 | 0 | 20 |
| `--only login --count 25 --rate 1` | 83.99 | 86.99 | 91.58 | 0.20 | 25 |

The second row is the limiter working: five of twenty-five were refused, which is 20 a minute.
The first row is the route: eighty-five milliseconds of bcrypt, which is the security posture's
cost and not a database read.

`perf-budget.json` gains `login` with `"mode": "count"`, and the checker compares a measurement
only against a budget of the same mode. A timed run of login measures the limiter; it would fail a
count-mode budget every time for a reason that is not the route's speed, so it is reported as
"measured in timed mode, budget is count" and not as a breach.

The ceiling is 120 ms against a 104.45 ms measurement, the one budget in the file that is not the
measurement rounded up. bcrypt cost moves with the scheduler; a ceiling that fails on noise
teaches people to ignore ceilings, which is worse than a ceiling with 15% of air in it.

### Verified

| Check | Command | Result |
|---|---|---|
| Kit suite | `npx jest __tests__/loadTestKit.test.js` in `server` | 40 tests, all pass |
| Budget against the count run | `node scripts/check-perf-budget.js --results /tmp/login20.json` | `login` p95 104.45 vs 120, verdict ok, 0 problems |
| Server suites | `npx jest` in `server` | 417 suites, 2,613 tests, all pass |
| Server lint | `npx eslint scripts/loadtest.js scripts/check-perf-budget.js __tests__/loadTestKit.test.js` | 0 |

## T5 — the row dividers the rule could not tell apart from cards

`ws/t5-row-divider`, cut from `ws/t4-login-count-mode`.

`docs/UI_STANDARDS.md` recorded thirteen hand-built row dividers as a known exception, and the
reason it gave for eight of them was wrong. It said `ListRow` could not replace them because they
pair with a header row and align numeric columns — true of `ListRow`, false of `DetailRow`, which
is the primitive for exactly that table. `components/DetailTable.tsx` has said so in its docstring
since the component pass; nobody connected the two.

So the thirteen split three ways, and the rule reads zero:

| What it was | Count | What happened |
|---|---|---|
| A table body row with a header above it | 4 sheets | renders `DetailRow`; the sheet keeps its padding and gap |
| A tinted card with a margin and a radius | 1 | lost the divider: it already had two separators |
| Not a row at all — a picker option, a timeline entry, a definition line, a wrapping card, an editable zebra grid, a grid of rounded blocks, two ledgers whose summary bands share the key | 8 | allowed by number in `PRIMITIVE_ALLOWANCE`, each with what would retire it |

The four conversions are `accountingStyles.lineRow` (six screens: balance sheet, GST books,
journals, opening balances, period close, reconciliation), `inventoryStyles.ledgerBodyRow`,
`purchaseStyles.detailTableRow` and `rbacStyles.tableRow`. Each keeps the padding, the gap and the
background it had and hands over one property: the hairline.

One colour changed, deliberately. `purchaseStyles.detailTableRow` drew `withAlpha(colors.border,
0.314)`; the shared row draws `colors.border`. Two rows in the same modal table now match the row
above them instead of being a fifth of the way to invisible.

`tests/ui-conformance-baseline.json` is now empty — not smaller, empty. A deviation added tomorrow
fails on the pull request that adds it, and the allowance map is the only place an exception can
live, because it needs a file, a count and a reason next to it.

### Verified

| Check | Command | Result |
|---|---|---|
| Conformance | `node scripts/ui-conformance.cjs` | 0 of 61 rules; `hand-row-divider` 13 → 0, baseline empty |
| Client suites | `npm test` in `admin-crm` | 442 tests, all pass |
| Typecheck | `npm run typecheck` in `admin-crm` | 0 errors |
| Lint | `npx eslint` on the nine changed files | 0 |
| Doc links | `node scripts/check-doc-links.js` | 117 documents, every link resolves |
| Coverage claims | `node scripts/check-coverage-claims.js` | 18 existence and 9 absence claims hold |

### What is left, and why it needs a screen

The two ledgers and the two zebra grids are the real remaining work, and both end in `DataTable`
rather than `DetailRow`. The ledgers need their key split first (`ledgerBodyRow` on `DetailRow`,
`ledgerSummaryBand` keeping the 2px rule), and the zebra grids need a row renderer. Neither is a
mechanical edit: the ledger split moves a 2px rule off the body rows, and the zebra grid's rows are
rounded blocks inside a padded outer row, so `DetailRow`'s centred alignment would change their
width. That is a change to look at, not to infer from a style sheet.

## T6 — the two ledgers stop sharing a key with their own summary

`ws/t6-ledger-rows`, cut from `ws/t5-row-divider`.

T5 left the customer and vendor ledgers as allowances with a weak reason: one key, `ledgerRow`,
painted the body rows and both summary bands, so converting it would have taken the 2px rules off
the opening and closing rows. The fix was not a judgement call, it was a split.

| Key | Before | After |
|---|---|---|
| `ledgerRow` | body rows + two summary bands, hairline at `withAlpha(border, 0.502)` | body rows only, rendered by `DetailRow` |
| `ledgerSummaryBand` | — | the opening and closing bands, `bg.secondary` plus their own 1px rule |

The bands keep their inline 2px override, so what they draw is what they drew before. The body rows
now take the shared hairline, which is the one visible difference: `withAlpha(border, 0.502)` becomes
`border`, so a ledger's rows and its header end on the same weight of line.

`PRIMITIVE_ALLOWANCE` drops from eight entries to six, and the two that left were the two the
standards doc had described as "needs a screen in front of it". They did not — the screen was never
the problem, the shared key was.

### Verified

| Check | Command | Result |
|---|---|---|
| Conformance | `node scripts/ui-conformance.cjs` | 0 of 61; `hand-row-divider` allowances 8 → 6 |
| Client suites | `npm test` in `admin-crm` | 442 tests, all pass |
| Typecheck | `npm run typecheck` in `admin-crm` | 0 errors |
| Lint | `npx eslint` on the four changed files | 0 |

## T7 — three-way match on the purchase invoice

`ws/t7-three-way-match`, cut from `ws/t6-ledger-rows`.

`docs/OPERATION_COVERAGE.md` listed the three-way match as absent: a supplier's bill was posted
against whatever quantities and rates it carried, and nothing compared them with the order or the
receipt. The GRN already knew the answer — `qtyAccepted` per line, next to the order's `unitPrice` —
and the invoice simply never asked it.

The rule runs at finalize, in the same transaction that moves stock and the vendor balance, and
only when the invoice names its receipt (`grnId` or `grnNo`):

| Check | Refused when | Code |
|---|---|---|
| Line exists on the receipt | the invoice bills a material the gate never accepted | `THREE_WAY_MATCH_UNMATCHED_LINE` |
| Quantity | billed quantity plus everything already billed against that receipt exceeds `qtyAccepted` | `THREE_WAY_MATCH_QTY_EXCEEDED` |
| Rate | billed rate exceeds the ordered rate by more than the tolerance | `THREE_WAY_MATCH_RATE_EXCEEDED` |
| Receipt state | the GRN is still `pending_verification` | `GRN_NOT_VERIFIED` |
| Supplier | the receipt was received from someone else | `GRN_VENDOR_MISMATCH` |
| Order | the invoice names a different order from the receipt | `GRN_ORDER_MISMATCH` |
| Existence | the named receipt is not there | `GRN_NOT_FOUND` |

Four decisions worth naming:

- **Opt-in.** A bill that names no receipt is posted exactly as before. Plenty of purchases are
  billed straight from a delivery note; a control that fires on documents it cannot see teaches
  people to route around it.
- **The accepted quantity is a cap across invoices.** Two bills against one receipt are summed,
  because the second is where over-billing hides.
- **A cheaper bill is never a breach.** The tolerance is one-sided: `unitPrice × (1 + 2%)` is a
  ceiling, not a band. Paying less is a credit, not a control failure.
- **The message names the line.** "Ashwagandha Root: this invoice bills 2, and 10 of the 10
  accepted at the gate are already invoiced — 12 in total" is what a person can act on.

The rule itself (`services/threeWayMatch.js`) is a pure function over three arrays plus the
already-billed quantities, so the arithmetic is tested without a database; the wiring is tested
through the route with a real transaction, a real GRN and real stock postings.

`__tests__/threeWayMatch.test.js` replaced a file of the same name whose two tests asserted
booleans they had computed one line earlier — `qtyMatch = grnQtyAccepted >= poQtyOrdered`, then
`expect(qtyMatch).toBe(true)`. It would have passed with the feature deleted.

### The client

The purchase invoice form gained one field, "Supplier receipt (GRN)". A number typed there is
carried to the server and matched; leaving it blank keeps today's behaviour. It is a text field
rather than a picker because the picker should also prefill the lines from the accepted
quantities, and that is a screen change worth doing with the screen in front of you.

### Verified

| Check | Command | Result |
|---|---|---|
| Server suites | `npx jest` in `server` | 417 suites, 2,626 tests, all pass |
| Client suites | `npm test` in `admin-crm` | 442 tests, all pass |
| Conformance | `node scripts/ui-conformance.cjs` | 0 of 61 |
| Typecheck | `npm run typecheck` in `admin-crm` | 0 errors |
| Lint | `npx eslint` on the changed files | 0 |
| Env documentation | `__tests__/envDocumentation.test.js` | the new variable is in `.env.example` |

## T8 — the payment run

`ws/t8-payment-run`, cut from `ws/t7-three-way-match`.

Paying suppliers was one invoice at a time. `docs/OPERATION_COVERAGE.md` named the gap: due-date
selection, an approval matrix, a payment advice, and the TDS the run would eventually deduct. This
is the first three. The chain is build → approve → post → advice, at `/api/payment-runs`.

| Step | What it does |
|---|---|
| `POST /` | selects finalized purchase invoices due on or before a date, in the requested mode (cash or regular), and freezes them into a draft |
| `PATCH /:id/approve` | a second person signs it off |
| `POST /:id/post` | one payment per vendor, every bill settled, one transaction |
| `GET /:id/advice` | the bills grouped by vendor with a subtotal each |
| `DELETE /:id` | cancels and releases the bills |

Five decisions, each with a reason the code cannot carry on its own:

- **A draft holds its bills.** Two people building runs on the same morning would otherwise both
  pay the same invoice, and the second posting would fail deep inside the allocation check with a
  message about an amount. Claiming the invoices at draft time moves the collision to where it is
  cheap, and cancelling releases them. A run that takes some but not all of what is due reports
  `skippedClaimed` so the person knows why the total looks short.
- **The maker cannot be the checker.** Same rule as payment reversal, which already refused it.
  Approving needs `payment:approve`, which managers do not have by default — so the control bites
  without anybody configuring it.
- **One transaction for the whole run.** `createPaymentInSession` is called per vendor inside one
  session, so a run that fails on the fourth vendor leaves nothing behind. The test proves it by
  paying one invoice by another route after approval and asserting zero payments exist afterwards.
- **The line is a snapshot.** The advice shows what the approver saw, not what the invoice looks
  like now. Posting re-reads the invoice and refuses if somebody paid part of it in between.
- **The read is bounded.** More than 2,000 due invoices is refused with a message naming the knob
  rather than silently paying the first page. That also keeps `queryBoundsRatchet` honest, which is
  where the cap came from.

### Verified

| Check | Command | Result |
|---|---|---|
| Server suites | `npx jest` in `server` | 418 suites, 2,641 tests, all pass |
| Client suites | `npm test` in `admin-crm` | 442 tests, all pass |
| OpenAPI | `npm run openapi` | 534 operations, spec matches the routers |
| Query bounds | `__tests__/queryBoundsRatchet.test.js` | 156 unbounded reads, unchanged |
| Privileged audit | `__tests__/privilegedAuditCoverage.test.js` | `PAYMENT_RUN_POSTED` added to the ratchet |
| Lint | `npx eslint` on the changed files | 0 |

### What is not here

TDS (194C/194Q), 26Q data, and the screen. The first two need the section logic and the file format
confirmed before they are written; the third is the payments workspace, and it should be built
against the API that now exists rather than guessed at alongside it.

---

## T9 — TDS and TCS are optional

Invoice finalize called `calculateTCS` unconditionally, so any firm whose customer crossed ₹50 lakh
of cumulative sales in the financial year had 0.1% added to the invoice total whether or not the firm
collects TCS. There was no switch, and `docs/OPERATION_COVERAGE.md` described the summary as a fact
rather than a mode. TDS was worse: the 194Q helper existed but nothing called it, so the only way to
"turn it on" would have been to edit the finalize path.

### What changed

- **`SystemSettings.tdsTcsEnabled`** — a per-firm switch, default `false`, saved through the existing
  `PUT /api/system/settings` route (which already audits `UPDATE_SYSTEM_SETTINGS`) and editable from
  the company profile screen.
- **`server/utils/taxSettings.js`** — `isTdsTcsEnabled(firmId)`; absent document, absent key and
  `false` all mean off, the same shape as `isWorkspacesEnabled`.
- **`finalizeSaleInvoice`** — computes TCS only when the switch is on. Turning it off stops the
  arithmetic instead of hiding the result, so a firm that flips the switch gets exactly what it
  asked for on the next invoice and nothing changes for invoices already posted.
- **`GET /api/finance/tds-tcs-summary`** — returns `enabled` alongside the tables. History is kept:
  a firm that collected TCS in a previous year still sees those numbers after turning the switch off.

### The default is off, deliberately

A tax that appears on a total by itself is worse than one that does not appear at all: the customer
has been billed it and the firm has to reverse it. Firms that do collect TCS or deduct TDS flip one
switch; firms that do neither never see the arithmetic. The invoice is not the place to discover a
configuration default.

### Verified

| Check | Command | Result |
|---|---|---|
| New suite | `npx jest __tests__/optionalTdsTcs.test.js` | 5 tests: off, on, under threshold, summary flag, settings route + audit |
| Server suites | `npx jest` in `server` | see the PR |
| Client suites | `npm test` in `admin-crm` | see the PR |
| Typecheck | `npm run typecheck` in `admin-crm` | 0 errors |
| OpenAPI | `npm run openapi` | 534 operations, unchanged (fields only) |

### What is still not here

The 194C/194Q section logic, 26Q data, and the payments workspace screen. The switch is the
prerequisite for all three: it is what lets a firm that does not deal in TDS/TCS ignore them.

---

## T10 — the payments workspace

T8 built the payment run as an API: list, build, approve, post, cancel, advice. Nothing in the
client called any of it, so the whole feature was curl-only and `permissionUsage` had
`payment:approve` parked in `ENDPOINT_ONLY` for the reason "the payment run is an API with no
screen yet". That is a workstream that shipped no user.

### What changed

- **`/payments/runs`** — a list of runs with the queue that matters: how many drafts are waiting
  for a signature and how much money is queued behind them.
- **Build a draft** — a cutoff date, an as-on date for the ageing, and the ledger, in a dialog.
  The response names what was left out when another run already holds an invoice.
- **Approve, post, cancel** — offered by `runActions()` in `paymentRunView.ts`, which mirrors the
  server's rules rather than discovering them from a 400: the maker never sees an enabled approve
  button, and a missing permission says which permission instead of disabling silently.
- **Remittance advice** — vendor blocks with their invoices, printed through the same
  `buildPrintDocument` as the challan. It refuses to print when the vendor subtotals do not add up
  to the run total, because a stale advice is a wrong remittance letter.
- **`payment:approve` left `ENDPOINT_ONLY`** — the client now gates it, and the ratchet exists to
  catch exactly this: a permission removed from the unenforced list the moment a screen uses it.

### Verified

| Check | Command | Result |
|---|---|---|
| New suite | `node --test tests/paymentRunView.test.cjs` | 8 tests: maker-checker, permissions, read-only states, grouping, advice totals |
| Client suites | `npm test` in `admin-crm` | 450 tests, all pass |
| Typecheck | `npm run typecheck` | 0 errors |
| API contract | `__tests__/apiContract` | every new client call is answered by a mounted route |
| UI conformance | `scripts/ui-conformance.cjs` | 0 new deviations |

### What is still not here

No bank file and no cheque printing. Posting writes one payment per vendor; a human still makes the
transfer. The advice is the paper that goes with it.

## T11 — vendor TDS, as a decision first

The payment run pays a vendor in full. For a contractor or a professional that is wrong twice:
too much goes out, and the firm is short on 26Q at quarter end. T9 made TDS opt-in per firm; T11
gives the decision somewhere to live.

### Decided

- **The section lives on the vendor master** (`tdsSection`, `deducteeType`), not on the invoice.
  An invoice is a fact; a section is a standing property of the payee. Default is empty, because a
  wrong section withholds money that then has to be refunded.
- **The rates live in code** (`server/utils/vendorTds.js`), not in a settings screen. A rate that
  can be edited per firm is a rate that can be edited quietly.
- **The three rules are three rules.** 194C taxes the whole year once the aggregate crosses
  ₹1,00,000 (or one payment crosses ₹30,000), so the deduction is the tax on the aggregate less
  what is already withheld. 194J taxes a single payment above ₹50,000. 194Q taxes only the part of
  a year's purchases above ₹50,00,000, and only for a buyer above ₹10 crore turnover. Collapsing
  them into one threshold column would print a wrong number with confidence.
- **`previousYearTurnover` is recorded or refused.** 194Q cannot be answered without it, so
  `null` returns a refusal that says so instead of assuming the firm is small. Assuming either way
  is a wrong answer that looks like a right one.
- **No PAN is 20% (§206AA), and a PAN that fails the pattern counts as no PAN.** Filing a
  malformed PAN and deducting at 2% is a short deduction plus interest; the pattern check is
  what makes the difference visible at the schedule instead of at the return.

### Built

- `server/utils/vendorTds.js` — sections, rates, floors, `evaluateWithholding`, `hasValidPan`.
  Pure, so the awkward cases (catch-up, fully withheld, no PAN, no recorded turnover) are tests.
- `server/services/vendorTdsService.js` — the year from the ledger: payments for 194C/194J
  (reversed payments excluded), purchase invoices for 194Q, the largest single payment for 194C's
  ₹30,000 floor, and the FY label normalised through `utils/istDate.js`.
- `GET /api/finance/vendor-tds?financialYear=2025-26` — `report:view`, 500 vendors, biggest
  deduction first, totals in the envelope.
- `Vendor Tds` on the payments runs screen — the schedule, stepped year by year, with the withheld
  caveat stated on the screen rather than buried here.

### Open, and deliberately so

- **Posting does not withhold.** A payment run still writes the gross amount. The schedule says
  `withheld: false` and says it in words on the screen. Doing it properly means a TDS payable
  ledger account and a split between what the vendor is credited and what leaves the bank, and
  that decision changes the vendor ledger, so it belongs in its own step.
- **No 26Q file.** The schedule is the data a 26Q would be built from; the return format is not
  written.

### Verified

| Check | Command | Result |
|---|---|---|
| Rules suite | `npx jest __tests__/vendorTds.test.js` | 12 tests: 194C catch-up, floors, 206AA, 194Q excess, missing turnover |
| Route suite | `npx jest __tests__/vendorTdsRoute.test.js` | 8 tests: FY window, reversed payments, 194Q gate, ordering, totals, 403 |
| Server suites | `npx jest` | 421 suites, 2666 tests |
| Client suites | `npm test` in `admin-crm` | 451 tests, all pass |
| OpenAPI | `npm run openapi` | 535 operations, spec test passes |
| Coverage claims | `scripts/check-coverage-claims.js` | 20 existence, 9 absence claims hold |

## T12 — the deduction, at last

T11 said every figure on the vendor TDS schedule was what a run *would* deduct. This is the
step where it deducts. The run pays the vendor net, the bill is settled gross, and the
difference waits in `tds_payable` for the challan.

### Decided

- **`Payment.amount` stays the money that moved.** Every cash figure downstream — bank
  reconciliation, the payment summary, the cash book — already reads `amount`, and the cash
  that left the bank *is* the net. The gross lives beside it in `settledAmount`, and the
  deduction in `tdsAmount`. Making `amount` mean "gross" would have quietly doubled the
  reported cash outflow everywhere it is summed.
- **The vendor is credited the gross.** A ₹60,000 bill met with ₹59,400 and ₹600 of TDS is
  settled, not ₹600 short. Party balance, invoice `amountPaid` and `unallocatedAmount` all
  move by the gross; only the bank line and the TDS line move by the net.
- **The year's tax is recomputed with this run included, less what is already withheld.**
  That is the only formulation that makes 194C's aggregate floor work: a ₹25,000 payment in
  April is below every floor, a ₹80,000 payment in March crosses ₹1,00,000, and the March run
  must deduct 1% of the whole ₹1,05,000 — ₹1,050 — not 1% of the March payment. 194Q now
  subtracts the year's withholdings too, so it catches up the same way.
- **The deduction never exceeds the payment.** If the year's shortfall is larger than the
  bill, the run refuses and names the vendor: withholding the whole payment would mean
  paying nothing, and inventing a negative net would be worse. The shortfall is settled
  against the vendor, not against this bill.
- **A pre-post plan, and a post-post record.** Before it posts, the run reports what it will
  withhold (the same function posting uses, so the approver cannot see one number and get
  another). After it posts, the figures come from the payments themselves, because a fresh
  plan would find its own deductions already in the year and report nothing.
- **The schedule became a statement.** Each row now carries `withheld` and `outstanding`
  beside the year's liability, and `withheld` at the top is true once anything has been
  deducted. The June return and the vendor's Form 16A both come off those three numbers.

### Built

- `Payment.tdsAmount` / `tdsSection` / `tdsRate` / `tdsPan` / `settledAmount`; `PaymentRun.totals.tds`.
- `services/vendorTdsService.js` — `loadYearToDate` (two aggregated reads for any number of
  vendors), `planRunWithholding` (what this run will withhold), and the schedule's
  `withheld`/`outstanding` columns.
- `services/paymentPostingService.js` — allocations check against the settlement, the party
  balance moves by the gross, reversal restores both.
- `services/documentPostingService.js` — a payment debits creditors by the gross, credits the
  bank by the net, and credits `tds_payable` by the difference.
- `services/paymentRunService.js` — `postPaymentRun` withholds per vendor; `withholdingForRun`
  serves the detail and the advice.
- Client: the run detail shows the deduction per vendor and the net to the bank, the advice
  prints it, and `netOfTds` is the one place that subtracts.

### Still not here

**No 26Q file**, and no challan. The schedule and the `tds_payable` account are the data a
26Q would be built from; the return format and the challan entry are the next step.

### Verified

| Check | Command | Result |
|---|---|---|
| Posting suite | `npx jest __tests__/paymentTdsPosting.test.js` | 7 tests: gross vs net, ledger split, reversal, refusals |
| Run suite | `npx jest __tests__/paymentRunTds.test.js` | 9 tests: enabled/off, catch-up, 206AA, 194Q gate, shortfall refusal |
| Server suites | `npx jest` | 423 suites, 2682 tests |
| Client suites | `npm test` in `admin-crm` | 452 tests, all pass |
| Coverage claims | `node scripts/check-coverage-claims.js` | 20 existence, 9 absence claims hold |

## F1 — payment runs and three-way match are off, or only warning

`ws/f1-money-flags`, cut from `origin/main` @ `29a0a624`.

Two money features arrived with the T-series and both behaved as if the firm had asked for
them. A payment run pays every due supplier in one action and posts the batch to the ledger and
the vendor balances together; it had no switch at all. The three-way match refused a supplier
bill whenever the quantities or rates disagreed with the receipt; that refusal is right, but it
was on for every firm from the first day, on documents a pilot user did not know it read.

Neither is switched on for the pilot. Both are now decided by a deployment variable.

| Variable | Default | What the default does |
|---|---|---|
| `PAYMENT_RUN_ENABLED` | `false` | Every `/api/payment-runs` endpoint, including the advice and approve/pay, answers `404 {error: "Payment runs are switched off", code: "PAYMENT_RUN_DISABLED"}`. Only the literal `true` opens them. |
| `THREE_WAY_MATCH_MODE` | `warn` | `off` does not read the receipt; `warn` runs the check, writes the mismatch codes to the log and an audit entry (`THREE_WAY_MATCH_WARNED`) and posts the bill; `block` is the T7 behaviour and refuses the bill with the same codes. An unrecognised value is `warn`. |

Three decisions worth naming:

- **A 404, not a 403.** A switched-off feature is not part of this installation. A 403 would tell
  the caller that somebody could grant it.
- **Warn is the fallback, never off.** A typo in a deployment variable must not remove a control
  silently, and must not start refusing bills to a firm that never asked for the refusal either.
  `warn` is the only value that can do neither.
- **Nothing about the money moved.** TDS withholding (`tdsTcsEnabled` still defaults to `false`),
  the ledger postings and every amount calculation are untouched; the match still runs in the
  same transaction, before stock or the vendor balance moves, and `warn` only changes what
  happens after it has decided.

The mismatch record carries codes and document numbers — invoice number, receipt number, the
codes — and nothing else: the invoice text can hold a supplier name, and a log line is not where
that belongs.

### What the owner must do before either is enabled

1. **Payment runs.** Decide whether the firm wants batch payment at all. If it does, the
   accountant reads the first run's advice and the postings it produces before the first real
   batch, and confirms the TDS figures on it against the vendor's PAN and the year's deductions.
   Then set `PAYMENT_RUN_ENABLED=true` in both Render services.
2. **Three-way match.** Read the `THREE_WAY_MATCH_WARNED` entries for a fortnight — they name the
   invoice, the receipt and the code — and check each one against the paper bill. Where the
   warning is real, correct the bill; where it is the control misreading a legitimate practice
   (a bill from a delivery note, a unit conversion), note it. Only then move
   `THREE_WAY_MATCH_MODE` to `block`.
3. **TDS.** Withholding stays off (`tdsTcsEnabled=false`) until the accountant has reviewed a
   month of postings against the TDS schedule and signed off the sections and rates; a payment
   run withholds only when it is on.

### Verified

| Check | Command | Result |
|---|---|---|
| Flag documented, both services | `grep -c PAYMENT_RUN_ENABLED render.yaml` | 2 |
| Mode documented, both services | `grep -c THREE_WAY_MATCH_MODE render.yaml` | 2 |
| Payment run flag | `npx jest __tests__/paymentRun.test.js` | absent, empty, `false` and garbage are 404; `true` lists runs; advice and approve are covered |
| Match modes | `npx jest __tests__/threeWayMatch.test.js` | 22 tests: warn records and posts, block refuses, off never reads, a bill with no receipt is never checked |
| Audit coverage | `npx jest __tests__/privilegedAuditCoverage.test.js` | `THREE_WAY_MATCH_WARNED` is in the ratchet |
| Server suites | `npx jest` in `server` | 426 suites, 2,738 tests, all pass |
| Env documentation | `__tests__/envDocumentation.test.js` | both variables are in `.env.example` |

## T13 — dead ends, and the screens nobody could reach

### Why this task exists

Not in the brief. It came out of the T3 role homes: while making a guided receipt save, three
places turned up where the code says one thing and the server says another. Each one is a click
that cannot work.

### Built

- **The sale-invoice form no longer reports a refusal as success.** Saving showed a green toast
  ("Direct Sale Invoice creation is retired…") and returned, leaving the dialog open and nothing
  saved. The form is edit-only now, and the empty state on `/invoices/sale` offers
  "From challan" → `/sales-workspace?tab=challans` instead of a create button that cannot save.
- **`createSaleInvoice` is gone.** It called `POST /api/invoices/sales`, which answers 410, and
  nothing called it. A client method aimed at a retired route is a promise the server will not keep.
- **`app/contacts/contactStyles.ts` moved to `features/contacts/`.** A stylesheet inside the route
  tree is a URL that renders nothing.
- **`app/more.tsx` deleted.** No tab registers it and nothing links to it; its only action was
  "open navigation", which the drawer already does. `/mr/more` and `/factory/more` stay — those are
  real tabs of their role homes.
- **`/approval-centre/policies` is in `APP_ROUTES`.** It was reachable from the approval centre but
  absent from the registry, so it had no page title and no global-search entry.
- **`tests/routes.test.cjs` now holds `app/` and `APP_ROUTES` together.** Every route file must be
  registered or listed with a written reason (shell entry points, role-home tabs, forms, aliases,
  detail routes with a parameter). The list is checked in both directions, so a stale exception
  fails as loudly as a missing entry, and every registered path must be a real file with a default
  export.

### Corrected in the analysis that led here

**"Seventeen undeclared routes" was mostly wrong.** Of the files `app/` had but the registry did
not, most were deliberate: `login`, `index` and `+not-found` are shell entry points; the three
`more` screens are overflow tabs; `/factory/scan` and `/mr/visits/new` open from the screen they
belong to; `/mr/doctors` is an alias of `/doctors`; `/pack-serialisation` and the `[id]` pages are
detail routes with a parameter. One was a real gap and one was not a screen at all. The value is
not the count — it is the test, which now makes the difference between deliberate and forgotten
something a machine decides.

**The repeated `/manufacturing` entry is deliberate too.** One canonical page entry, plus one per
tab, each carrying `params.tab` for deep links and search; `tests/routes.test.cjs` already enforces
uniqueness of path plus parameters, so it is not a shadowed duplicate.

### Registered, not smuggled

Adding a task means the T0 guard test notices: `server/__tests__/checkTaskScope.test.js` hard-codes
the task ids, so T13's allow-list includes that one test file and the expectation gains `'T13'`.
One line, and the programme still refuses to run with an unknown id.

### Not here

**The 78 mutating server routes with no `idempotency` middleware**, and the 54 client methods
nothing calls. Each needs its own task and allow-list: adding idempotency to server writes is a
behaviour change and wants contract tests of its own.

### Verified

| Check | Command | Result |
|---|---|---|
| Client suites | `npm test` in `admin-crm` | 455 tests, all pass |
| Server suites | `npm test` in `server` | 426 suites, 2724 tests |
| Guard bites | add `app/zz-temp-check.tsx`, run `npm test` | fails: "/zz-temp-check is neither in APP_ROUTES nor explained in this test" |
| Client types | `npx tsc --noEmit` | clean |
| Client lint | `npm run lint` | hooks queue 0, no dead exports, eslint clean |
| UI standard | `node admin-crm/scripts/ui-conformance.cjs` | no new deviation |
| Scope | `node scripts/check-task-scope.js T13` | all changed files inside the T13 list |

---

## Access programme T3 — simple role homes, Hindi and English

**Goal.** A phone user who serves customers all day — a counter clerk, an MR, a
production operator — opens the app and sees four to six large buttons for the jobs that
role does, in the language they read. The full dashboard is still there, one tap away,
and nobody is forced onto the simple home: the owner turns it on for one person at a time.

### Built

- `User.preferences.simpleHome` and `User.preferences.uiLanguage` (`server/models/User.js`),
  both defaulted so an untouched user keeps the app exactly as it was.
- `GET` and `PATCH /api/auth/me/preferences` (`server/routes/auth/auth.js`): validated,
  idempotent, and strict about its own body. A caller always changes their own; changing
  somebody else's needs `user:edit`, and every write leaves a `USER_PREFERENCES_UPDATED`
  audit entry naming the actor and the new value.
- `admin-crm/constants/roleHome.ts` — the role-to-buttons table, English and Hindi, as
  plain data with no imports, so a test can read it without a phone. The list is chosen by
  `workspaceProfile` first and `role` second, because the app already navigates by profile.
- `admin-crm/screens/guided/` — the receipt as a question list (`guidedFlows.ts`) plus one
  shell that asks one question at a time. The customer question is a search over the real
  customer list (`PartyPicker`, `useCustomerOptions`), because `POST /api/payments` refuses a
  receipt that carries a name and no party id; the amount question sends a number, not a total.
- `admin-crm/screens/SimpleHomeScreen.tsx`, `components/SimpleHome*.tsx`, and
  `hooks/useSimpleHome.ts`; `app/index.tsx` now picks the surface from the preference.
- `admin-crm/utils/api/domains/preferences.ts`, exported from `utils/api.ts` as an export
  only — the client has no other change in how it talks to the server.

### Corrected while building it

**The bill was a guided flow for one commit, and could never have saved.** A sale invoice
cannot be created directly (`POST /api/invoices/sales` answers 410), a sale challan needs a
sales order (`SALES_ORDER_REQUIRED`), and the client has no method that creates an order. So
the bill button opens `/sales-workspace`, the one screen that calls
`POST /sales-workflow/quick-sale` (order and challan in one step) — not `/invoices/sale`, whose
add form refuses a new sale by design and only edits drafts. The receipt flow had the same class of defect — it sent `partyName` where the
route requires `partyId` — and now asks for the customer by id.
`server/__tests__/guidedReceiptContract.test.js` holds the agreement: the exact payload the
flow builds is accepted, and the name-only version it used to build is refused.

### Not here

**No admin screen for turning the simple home on** for other people. The endpoint accepts
`userId` today; the roster screen that would call it is a later task, and until then the
owner has the API and the audit trail.

**No guided bill.** The chain order → challan → invoice is the server's rule; a four-question
bill would have to create an order first, which needs a client method that does not exist yet.

**Nothing is translated beyond these screens.** The simple home and its two flows are
bilingual; the workspace is English only, so `uiLanguage` is honest about what it covers.

### Verified

| Check | Command | Result |
|---|---|---|
| Preference suite | `npx jest __tests__/userPreferences.test.js` | 8 tests: defaults, owner, refusal, audit, malformed id |
| Receipt contract | `npx jest __tests__/guidedReceiptContract.test.js` | 4 tests: accepted, name-only refused, zero refused, bad method refused |
| Server suites | `npx jest` in `server` | 428 suites, 2737 tests |
| Client suites | `npm test` in `admin-crm` | 466 tests, all pass |
| Client lint | `npm run lint` in `admin-crm` | hooks queue 0, no dead exports, eslint clean |
| UI standard | `node admin-crm/scripts/ui-conformance.cjs` | no new deviation |
| Scope | `node scripts/check-task-scope.js T3` | all changed files inside the T3 list |

## CONNECT programme C1 — the socket events that reached nobody

**Goal.** The server was already announcing recalls, quality alerts and twenty other
records over the socket, and the client was never listening. Every screen a person was
looking at kept showing the version it fetched on open. This task connects that wire; it
adds no feature the server cannot already do today.

### Built

- `admin-crm/utils/appEventNames.ts` — the twenty events the connectivity audit found
  unregistered are now in `SOCKET_EVENTS`. Two more exports keep the gaps honest rather
  than silent: `EVENTS_WITHOUT_DATASET` names the events whose screen does not exist yet
  (`retention_sample_updated`, `whatsapp_broadcast`) with the reason, and
  `NEVER_EMITTED_OK` names the one registered event the server does not send
  (`new_web_order`), with the portal decision that explains it.
- `admin-crm/app/_layout.tsx` — twenty cache patterns beside the existing ones, so an
  event drops the cached list of the record it names and the next fetch on that screen is
  fresh. `qc_hold_alert` gained the pattern it was missing (`batch-productions`). An event
  with no pattern now refreshes nothing; it used to empty every cached list in the tab
  through an `'__all__'` fallback.
- `admin-crm/utils/realtimeAlerts.ts` — the three events that mean "a person must act"
  become one banner each: a recall, a quality alert and a released batch, with the text,
  the destination screen and the permission that screen is guarded by. Only a document
  reference (whitelisted `[A-Za-z0-9/_.#-]`, 40 chars) ever reaches the screen — a recall
  payload carries a free-text reason and a complaint carries a customer, and neither
  belongs in a banner.
- `admin-crm/components/RealtimeAlertHost.tsx`, mounted once at the end of the shell —
  up to three banners, dismissible, non-blocking (`pointerEvents="box-none"`, only the
  banner takes a press), lifted above the mobile tab bar, and filtered by `perm.can()` so
  an event never tells a reader about a page they cannot open.

### Corrected while building it

**`quality_alert` is emitted by two different routes with two different payload shapes**
(a complaint cluster and a label reconciliation), so the banner reads the documented
fields and falls back to a generic sentence rather than rendering an unknown object.

**The alert bar could not be a coloured left edge.** `accent-bar` in the UI standard
exists because a left bar is a second copy of a status pill; the banner carries its state
in the icon and the title instead.

### Not here

**No new screen.** Recall and quality banners open `/compliance`, batch release opens
`/manufacturing?tab=batches` — the screens that already read those records. The two
events with no dataset keep their gap on the record instead of gaining a screen each.

**No per-event toast for the other seventeen.** They refresh the list the reader is
already on; only the three that need action interrupt.

### Verified

| Check | Command | Result |
|---|---|---|
| Parity, client ↔ server | `npx jest __tests__/socketEventParity.test.js` in `server` | 5 tests: 56 emitted events all registered, one excuse still true, no duplicates |
| Registry and wiring | `node --test tests/realtimeEvents.test.cjs` in `admin-crm` | 11 tests: 20 registered, every event has a dataset or a reason, banner rights match the route registry |
| Server suites | `npx jest` in `server` | 430 suites, 2777 tests |
| Client suites | `npm test` in `admin-crm` | 520 tests in 77 files, all pass |
| Client types | `npx tsc --noEmit` in `admin-crm` | clean |
| Client lint | `npx eslint . --max-warnings 0` in `admin-crm` | clean |
| UI standard | `node admin-crm/scripts/ui-conformance.cjs` | every rule at 0 |
| Scope | `node scripts/check-task-scope.js C1` | see the C1 PR: the gate diffs against `origin/main`, which does not carry the C list yet, so it reports C0's two files until C0 merges |

## CONNECT programme C2 — a typed client, and a report instead of a shortlist

**Branch `ws/c2-typed-api`.** The sales workspace held five raw calls, not four: the
brief's grep searched for `request('/challans`, and every one of them is a template
literal, so the check passed before and after the change. The corrected check is
`/challans` in the screen, and it now finds nothing.

### What changed

- `admin-crm/utils/api/domains/sales.ts` gains `getChallan(id)`. It is the one function
  the client needed and did not have; the four mutations already existed
  (`finalizeChallan`, `convertChallanToInvoice`, `reverseChallan`) and were not being
  used from the screen.
- `admin-crm/screens/integrated/RouteScreen_sales-workspace.tsx` calls the client:
  the paged list, the single read behind a customer-timeline deep link, and the three
  challan actions. The `Idempotency-Key` for finalize is now the client's stable key
  instead of a UI-built one, and reverse no longer appends `Date.now()` to its key.
- `server/routes/sales/challans.js` gains `GET /api/challans/:id`. **The client had been
  calling a route that did not exist**: a customer-timeline challan link fetched
  `/challans/<id>`, the server has no such route, and the screen swallowed the 404 into
  "The linked challan could not be loaded." Registering the read is what makes the
  deep link work; the alternative — deleting the fetch — would have removed the feature.
- `admin-crm/scripts/list-unused-api-functions.js` and `docs/UNUSED_API_FUNCTIONS.md`:
  the report is generated from the code (`--check` fails on drift, the client suite runs
  the check), not typed once and left to rot. It lists **49 of 387** exported functions
  with the HTTP call each would make, so the next person can decide without opening
  fifteen files.

### Corrected while building it

**The generator must not count itself or a build output as a caller.** The first run
listed nothing as unused because the script's own `KNOWN` notes name
`getMrSampleStock`, and the test runner compiles the modules into
`admin-crm/.test-dist`, where every exported name appears in the same file. The corpus
now skips dot-directories and `scripts/`.

### Not here

**No deletion of the 49.** Each is either a screen that ships later (`recurring-invoices`
and its six siblings), the other half of a server feature nobody asked for, or the entry
point for a model that nothing requires (`MrSampleStock`). Deleting one is its own change
with its own evidence.

### Verified

| Check | Command | Result |
|---|---|---|
| No raw challan path | `node --test admin-crm/tests/apiTypedOnly.test.cjs` | 5 tests, 0 raw `/challans` in the screen |
| The deep-link route answers | `npx jest __tests__/challanReadById.test.js` in `server` | 4 tests: 200, 404, 400 before the database, hardened 500 |
| Client calls have routes | `node --test admin-crm/tests/apiContract.test.cjs` | no unmounted client path |
| Report freshness | `node admin-crm/scripts/list-unused-api-functions.js --check` | document matches code |
| Server suites | `npx jest` in `server` | 431 suites, 2781 tests |
| Client suites | `npm test` in `admin-crm` | 525 tests in 78 files |
| OpenAPI | `node scripts/generate-openapi.cjs --check` in `server` | spec regenerated with the new operation |

## CONNECT programme C3 — the DLT register becomes observable, not enforced

**Branch `ws/c3-dlt-observable`.** Audit F2: the register exists, enforces nothing on a
live send, and has no provider behind it. C3 does not add a provider and does not change a
default; it makes the gap produce a line that names the call site, the purpose and the
template each send would need.

### What changed

- `server/utils/featureFlags.js` gains `dltTemplateMode()`: `off` (default, and the
  fallback for a misspelt value), `warn`, `block`. Same shape as the other policy flags,
  and `off` means "exactly what the code did before C3".
- `server/services/smsTemplateService.js` splits the register's verdict into
  `classifyTemplate()` (a value, so it can be logged without catching it) and keeps
  `approvedTemplateFor()` throwing the same messages and codes as before. The new
  `dltGate()` classifies, logs one line in `warn`/`block`, and returns a refusal body.
- `server/services/smsFallbackService.js` calls `dltGate()` with `site` from the caller's
  `context.source` — the four existing call sites already pass one, so no call site had to
  change. A caller that passes none is logged as `unspecified`, never guessed.
- `docs/DLT_WIRING_PLAN.md`: the four call sites with their source and purpose, the
  input → template-field mapping, six open questions for the owner, and the rollout order.
- `server/.env.example` and `render.yaml` carry the flag at `off`.

### The finding the map produced

**None of the four sites can be DLT-sent as written.** Each builds a finished sentence at
send time; a DLT template is registered text with `{#var#}` placeholders. So the work ahead
is not "pass a templateName" — it is "send fields, not a sentence", which is a product
decision per site. The plan lists what each would need.

**Site 4 reports `source: 'visit_summary'`** although it is the sample acknowledgement — a
copy of site 3. The log will misattribute it until that one word changes; the file is
outside C3's allow-list, so it is recorded rather than edited.

### Not here

- No provider. Production still answers `SMS provider is not configured`, in every mode.
- No enforcement by default: with the flag unset, the gate refuses exactly what it refused
  before, which the `off` tests pin call by call.
- No `templateName` added to any caller: questions 1 and 2 in the plan come first.

### Verified

| Check | Command | Result |
|---|---|---|
| Modes and refusals | `npx jest __tests__/dltTemplateMode.test.js` in `server` | 13 tests: flag parsing, off/warn/block, log contents, classifier parity with the throwing helper |
| Register unchanged | `npx jest __tests__/smsTemplateRegistry.test.js` | same codes and messages as before the split |
| Server suites | `npx jest` in `server` | 432 suites, 2794 tests |
| Environment docs | `npx jest __tests__/envTemplate __tests__/renderConfig` | `.env.example` and `render.yaml` agree |

## CONNECT programme C4 — five rules say what they need

**Branch `ws/c4-automation-prerequisites`.** Audit F3: five rules, all seeded `enabled:
false`, nothing runs until a person switches one on. C4 changes no default and adds no
enforcement. It adds the copy the console shows: what a rule reads, what it raises, and
what has to be true before the switch.

### What changed

- Each `server/services/rules/*.js` exports `RAISES`, `WHEN_IT_RUNS` and `PREREQUISITES`
  next to the code that does the reading, so the copy is written where the behaviour is.
- `server/services/automationRules.js` passes them through a single `viewOf()` used by both
  `listRules()` and `updateRule()`, so a save cannot return a card with the copy missing.
- `admin-crm/app/automation/index.tsx` shows the nightly sentence, `Raises a collection
  request` instead of the raw subject type, and a “Before you switch this on” list (headed
  “What this rule relies on” once it is on).
- `docs/AUTOMATION_RULES.md`: the five rules with their prerequisites, settings, defaults
  and subject types.

### Deliberate: the prerequisites are declared, not computed

A computed tick would mean a query per rule on every load — a lot with no expiry date, an
invoice with no due date, an active policy — and a green tick that is wrong is worse than a
sentence a person can judge. The document says so, next to the code comment that says so.

### The prerequisite that is a switch, not a field

`payment_run` lists `PAYMENT_RUN_ENABLED` among its prerequisites: the rule raises the
request, and that flag is what lets the request be paid. Two switches in two places are
worth naming in the same breath, because an owner who turns on the rule and never reads the
flag gets approvals nobody can execute.

### Not here

- No rule is switched on, and no default changed: the tests pin `enabled: false` on first
  read.
- No prerequisite is enforced. A rule with every prerequisite unmet still runs; it simply
  raises nothing, which the nightly summary already reports.

### Verified

| Check | Command | Result |
|---|---|---|
| Copy and prerequisites | `npx jest __tests__/automationPrerequisites.test.js` in `server` | 12 tests: shape, wording rules, list/update parity, defaults unchanged |
| The card reads the registry | `node --test tests/automationCopy.test.cjs` in `admin-crm` | 4 tests |
| Server suites | `npx jest` in `server` | 433 suites, 2806 tests |
| Client suites | `npm test` in `admin-crm` | 529 tests in 79 files |
| Client types and lint | `npx tsc --noEmit`, `npx eslint . --max-warnings 0` | clean |
| UI standard | `node admin-crm/scripts/ui-conformance.cjs` | every rule at 0 |

## CONNECT programme C5 — the stocktake screen

**Branch `ws/c5-stocktakes`.** Audit finding F4: `server/routes/inventory/stocktakes.js`
answers `GET /api/stocktakes`, `POST /api/stocktakes` and `PATCH /api/stocktakes/:id/complete`
and nothing in the client called any of them. A cycle count could only be started with curl,
so the shelf count the reconciliation report is built on had no way in.

### What changed

- `admin-crm/utils/api/domains/inventory.ts` gains `Stocktake`, `StocktakeItem`,
  `StocktakeInput` and `getStocktakes` / `createStocktake` / `completeStocktake`. Every call
  carries an `Idempotency-Key`: the two writes are guarded by `requiredIdempotency` on the
  server and a double tap must not start two counts.
- `admin-crm/features/stocktakes/stocktakeCopy.ts` holds the arithmetic and the sentences —
  variance with its sign, the headline, the per-run line, and `draftProblem`, which is the
  form's opinion about what is still missing.
- `admin-crm/features/stocktakes/StartStocktakeModal.tsx` starts a count: warehouse, note,
  and one line per product+batch with the quantity in the books and the quantity counted.
- `admin-crm/screens/integrated/RouteScreen_stocktakes.tsx` lists counts, filters by status,
  and completes a draft behind a confirmation that says what completing does.
- `admin-crm/app/stocktakes/index.tsx` and a `/stocktakes` entry in `constants/routes.ts`
  under Inventory, guarded by `inventory:view`.

### The two server rules the screen is built around

1. **The count is a snapshot.** `complete` compares each counted slot with the live quantity
   and refuses with `STOCKTAKE_CONCURRENT_MOVEMENT` when stock moved after the count started.
   The screen therefore offers completion only on drafts and shows the server's message as
   it comes; it does not retry, because retrying a stale count is how the wrong number gets
   posted.
2. **A zero is a count.** The form's validation accepts `0` and rejects only an empty box, and
   `toStocktakeInput` keeps `0` rather than falling back to the expected quantity. A shelf
   that is empty is the most important thing a stocktake can find.

### Verified

| Check | Command | Result |
|---|---|---|
| Copy and validation | `node --test tests/stocktakes.test.cjs` in `admin-crm` | 8 tests |
| Client suites | `npm test` in `admin-crm` | 537 tests in 80 files |
| Client types and lint | `npx tsc --noEmit`, `npx eslint . --max-warnings 0` | clean |
| UI standard | `node scripts/ui-conformance.cjs` | no new deviations |
| Client calls answer | `node --test tests/apiContract.test.cjs` | the three new paths match their routes |
| Unused-API document | `node scripts/list-unused-api-functions.js --check` | matches (390 exported, 49 unused) |
| Server suites | `npx jest` in `server` | 433 suites, 2806 tests (no server file changed) |
| OpenAPI | `node server/scripts/generate-openapi.cjs --check` | current |

### Not here

- No bulk import of a count sheet: the modal takes one line at a time. A CSV of 400 lines is
  the next obvious step and it belongs with the rest of the import work, not here.
- No edit of a draft after it is started. The server has no route for it; adding one would be
  new capability, which is not what CONNECT is for.

## CONNECT programme C6 — the general expenses screen

**Branch `ws/c6-general-expenses`.** Finding F5: `server/routes/finance/generalExpenses.js`
answers `GET /api/general-expenses` and `POST /api/general-expenses`, posts each expense to the
ledger inside the same transaction, and no client code called either. Rent, electricity and
salaries were being recorded nowhere in the app, so the expense side of the books existed only
for whoever could reach the API.

### What changed

- `admin-crm/utils/api/domains/finance.ts` gains `GeneralExpense`, `GeneralExpenseList`,
  `GeneralExpenseInput` and `getGeneralExpenses` / `createGeneralExpense`, the write carrying
  an `Idempotency-Key`.
- `admin-crm/features/generalExpenses/expenseCopy.ts` holds the labels (copied from the model's
  enum, so a label cannot invent a category), the category breakdown with shares, the
  headline sentence and `expenseProblem`.
- `admin-crm/features/generalExpenses/RecordExpenseModal.tsx` records an expense: title,
  amount, date, category, how it was paid, payee, note.
- `admin-crm/screens/integrated/RouteScreen_general-expenses.tsx` shows the running-cost list,
  a category bar breakdown, a category filter and a search box.
- `admin-crm/app/general-expenses/index.tsx` and a `/general-expenses` entry in
  `constants/routes.ts` under Finance, gated on `report:view` (the permission the server's
  list route asks for), with the record button gated on `payment:create`.

### Read and write ask for different permissions

The server lists expenses under `report:view` and creates them under `payment:create`. The
screen keeps that split rather than inventing one permission for both: an accountant who can
only read the expense report still sees it, and someone without payment rights does not get a
button that would 403.

### The amount is checked as a number, and zero is refused

`expenseProblem` rejects an empty amount and `0`, and `toExpenseInput` sends a number, not a
string. The server accepts any `amount` field the zod schema passes through, so the form is
where "an expense of nothing" is stopped.

### Verified

| Check | Command | Result |
|---|---|---|
| Copy, breakdown and validation | `node --test tests/generalExpenses.test.cjs` in `admin-crm` | 9 tests |
| Client suites | `npm test` in `admin-crm` | 546 tests in 81 files |
| Client types and lint | `npx tsc --noEmit`, `npx eslint . --max-warnings 0` | clean |
| UI standard | `node scripts/ui-conformance.cjs` | no new deviations |
| Client calls answer | `tests/apiContract.test.cjs` | both new paths match their routes |
| Unused-API document | `node scripts/list-unused-api-functions.js --check` | matches |
| Server suites | `npx jest` in `server` | no server file changed |
| OpenAPI | `node server/scripts/generate-openapi.cjs --check` | current |

### Not here

- No edit or void of a recorded expense. The server has no route for either, and a ledger
  posting is reversed by a correcting entry, not by an update — that is a decision for whoever
  owns the accounting model, not a screen to bolt on.
- No attachment of the bill image. `receiptUrl` exists on the model and the form does not set
  it; uploads are a separate piece of work.

## CONNECT programme C7 — recurring orders

**Branch `ws/c7-recurring-invoices`.** Finding F6: `server/routes/sales/recurringInvoices.js`
answers list, create, `generate-now` and `PATCH /:id/status`, and no client code called any of
them. A repeat order could be created and run only by hand.

### What changed

- `admin-crm/utils/api/domains/sales.ts` gains `RecurringInvoiceTemplate`,
  `RecurringInvoiceInput`, `RecurringGenerationResult` and `getRecurringInvoices` /
  `createRecurringInvoice` / `generateRecurringNow` / `setRecurringInvoiceStatus`, with an
  `Idempotency-Key` on all three writes.
- `admin-crm/features/recurringInvoices/recurringCopy.ts` holds the labels, the day countdown,
  the run order, the counts, the line pricing the server will do, and `draftProblem`.
- `admin-crm/features/recurringInvoices/StartRecurringTemplateModal.tsx` creates a template:
  name, customer (searched against the CRM), frequency, first run, and product lines with qty,
  rate and GST.
- `admin-crm/screens/integrated/RouteScreen_recurring-invoices.tsx` lists templates in run
  order with a countdown, and offers Generate now, Pause/Resume and Cancel.
- `admin-crm/app/recurring-invoices/index.tsx` and a `/recurring-invoices` entry under Sales,
  gated on `invoice:view`.

### It raises an order, not an invoice, and the screen says so

`generate-now` calls `createSalesOrder` and its own comment says "never a physical-goods
invoice directly". The heading is "Recurring orders", the confirmation says goods move when a
sale challan is finalised, and a test asserts the screen never claims to generate an invoice.
The alternative — a screen called "recurring invoices" — would teach the wrong model of how
stock leaves the building.

### Cancelling is one-way, and the confirmation says that

The server has `active`/`paused`/`cancelled` and tests any status transition the same way, but
the client only offers Pause → Resume and → Cancel. A cancelled template is not offered a
resume, because resuming would silently restart orders for a customer who asked for them to
stop. If the business wants a resume path, that is a server decision.

### A template without a customer is refused at the form

`generate-now` answers `CUSTOMER_LINK_REQUIRED` for a template with no CRM customer, so
`draftProblem` refuses one before it is saved. Saving a template that can never run is a trap
that only shows up when someone presses Generate.

### Verified

| Check | Command | Result |
|---|---|---|
| Countdown, run order, pricing, validation | `node --test tests/recurringInvoices.test.cjs` in `admin-crm` | 11 tests |
| Client suites | `npm test` in `admin-crm` | 556 tests in 82 files |
| Client types and lint | `npx tsc --noEmit`, `npx eslint . --max-warnings 0` | clean |
| UI standard | `node scripts/ui-conformance.cjs` | no new deviations |
| Client calls answer | `tests/apiContract.test.cjs` | all four paths match their routes |
| Unused-API document | `node scripts/list-unused-api-functions.js --check` | matches |
| Server suites | `npx jest` in `server` | no server file changed |
| OpenAPI | `node server/scripts/generate-openapi.cjs --check` | current |

### Not here

- No edit of a template. The server has no update route; changing a running template would
  need a decision about which future runs the change applies to.
- No warehouse or shipping address on Generate now. The route accepts both and defaults to
  null; choosing a warehouse is a decision the order screen already owns.

## CONNECT programme C8 — sample conversions

**Branch `ws/c8-sample-conversions`.** Finding F7: `server/routes/crm/sampleConversions.js`
answers list (with per-status and per-representative filters plus its own totals), create and
`PATCH /:id/convert`, and no client code called any of them. The samples a representative hands
a doctor, and whether a prescription followed, were recorded nowhere a manager could see.

### What changed

- `admin-crm/utils/api/domains/fieldforce.ts` gains `SampleConversionRecord`,
  `SampleConversionList`, `SampleConversionInput` and `getSampleConversions` /
  `createSampleConversion` / `convertSample`, with `Idempotency-Key` on both writes.
- `admin-crm/features/sampleConversions/sampleCopy.ts` holds the statuses, the age wording, the
  headline, the row description and the two forms' validation.
- `admin-crm/features/sampleConversions/RecordSampleModal.tsx` records samples against a
  representative, a doctor and a product, all chosen from the CRM.
- `admin-crm/features/sampleConversions/ConvertSampleModal.tsx` marks a record converted with
  the prescription value and an optional invoice reference.
- `admin-crm/screens/integrated/RouteScreen_sample-conversions.tsx` lists records with a
  summary strip and status filter, and offers Mark converted and Record again.
- `admin-crm/app/sample-conversions/index.tsx` and a `/sample-conversions` entry under Field,
  gated on `mr:view`.

### The screen repeats the server's rate instead of recomputing it

`GET /sample-conversions` returns `conversionRatePercent`, `totalConverted`,
`totalSamplesGiven` and `totalPrescriptionRevenue` computed over exactly the records it returns.
The screen prints those numbers. Recomputing a rate client-side would drift the moment the
filter changes, and two people comparing a screen with a report would argue about arithmetic
instead of about samples.

### `no_conversion` is in the model and no route sets it

`models/SampleConversion.js` enumerates `pending`, `converted` and `no_conversion`. Nothing in
`routes/crm/sampleConversions.js` writes anything but `pending` on create and `converted` on
convert. The filter still offers "No conversion", because the server accepts it and would return
those rows if anything ever wrote them; `sampleCopy.ts` says so, and a test asserts the route
never mentions the status. If the business wants a "samples given, no prescription" path, that
is a server change.

### A conversion of zero is refused at the form

`PATCH /:id/convert` defaults `prescriptionOrderAmount` to `0` and marks the record converted
anyway. A zero conversion is indistinguishable from a record nobody finished filling in, so
`convertProblem` requires a value above zero. This is a client-side guard on a server that would
accept it: worth knowing before anyone calls the numbers exact.

### Verified

| Check | Command | Result |
|---|---|---|
| Rate, ages, validation, server gap | `node --test tests/sampleConversions.test.cjs` in `admin-crm` | 8 tests |
| Client suites | `npm test` in `admin-crm` | 564 tests in 83 files |
| Client types and lint | `npx tsc --noEmit`, `npx eslint . --max-warnings 0` | clean |
| UI standard | `node scripts/ui-conformance.cjs` | no new deviations |
| Client calls answer | `tests/apiContract.test.cjs` | all three paths match their routes |
| Unused-API document | `node scripts/list-unused-api-functions.js --check` | matches |
| Server suites | `npx jest` in `server` | no server file changed |
| OpenAPI | `node server/scripts/generate-openapi.cjs --check` | current |

### Not here

- No deletion or correction of a sample record. The server has neither route; a wrongly entered
  quantity stays until someone changes the server.
- No conversion linking to a real invoice picker. The route takes `resultingInvoiceId`, and the
  form takes a typed id rather than inventing a picker for an invoice that may not exist yet.

## CONNECT programme C9 — decisions on paper

**Branch `ws/c9-decisions`.** No code changes. Three questions in
`docs/CONNECTIVITY_AUDIT.md` section 3 had no answer, and a fourth set of facts had no home:
which documents reach the ledger. This task writes the answers down so the next programme reads
a table instead of rediscovering a gap.

### `docs/LEDGER_COVERAGE.md` (F7)

Fifteen posting paths, listed with the entry point and the flag that gates them, and seven
business documents that post nothing, listed with what the books lose by it. The
recommendation: post the GRN rather than the purchase invoice for stock, post the stocktake
variance, and build the 26Q from the ledger lines TDS already writes. Transfers, incentives and
cheques are left out with a reason each.

Two things the first draft got wrong and this commit fixes. A payment run *does* post:
`paymentRunService.postPaymentRun` creates one payment per vendor inside the run's transaction
and each of those posts through `postPayment`. And TDS *does* post: `postPayment` credits
`tds_payable` for `payment.tdsAmount`, which the run fills from `planRunWithholding`. The gap is
the quarterly file, not the liability.

### `docs/PORTAL_DECISION.md` (F8)

What the server offers (eleven portal routes, a scope-specific JWT, `portalEnabled` re-checked
per call, prices from the shared pricing service) and what is missing (no front end, no
activation or reset, `new_web_order` emitted by nobody). Three options with costs, and a
recommendation: keep the routes, build no UI here, and retire them if no portal programme starts
within six months. Two cheap changes make that a checkable decision rather than a belief —
emit `new_web_order` from the portal order route, and count portal-channel orders monthly.

### `docs/MARKETING_FEATURES.md`

Five marketing surfaces, three wired and two waiting, and the reason the two wait is not a
missing screen. Drip campaigns have no step runner: `DripCampaign` appears only in its model and
its route, so a screen would create campaigns that never send. WhatsApp broadcast has a working
job and a consent-checked send primitive, but the route takes pasted phone numbers, so a screen
would need a consent-granted recipient query and template ids before it is safe. Both waits are
recorded as server work, not UI work.

### `docs/OPERATION_COVERAGE.md`

Programme notes added to M3, M8, M9 and M10 recording what C5 to C8 connected, each pointing at
the file that owns the remaining gap. No status changed: a screen over an existing endpoint
does not move a module, and pretending it does is how a coverage document starts lying.

### Verified

| Check | Command | Result |
|---|---|---|
| Coverage claims still hold | `node scripts/check-coverage-claims.js` | 20 existence, 9 absence |
| Links | `node scripts/check-doc-links.js` | 125 documents, all resolve |
| README counts unchanged | `node scripts/update-readme-counts.js --check` | current |
| Client and server untouched | `git diff --stat` | docs only |

### Correction: MR incentives do not post because they are not computed

The C9 table said incentive "is computed and approved but never accrued or paid through the
ledger". Reading `mrIncentiveService.calculateMrIncentive` shows the second half is right and the
first half is wrong: `slabCommissionPercent` and `incentivePayoutAmount` are hard-coded `null`,
with `commissionStatus: 'policy_not_configured'`, because no default slab may be presented as
earned. There is no payout entity, so there is nothing for the ledger to accrue.

That moves the incentive row from "posting gap" to "missing calculation", and it changes the
order of work: a payout record has to exist before an accrual can. Posting it now would be
inventing money the system has not decided anyone is owed.

## F2 — the stocktake posts what it changed

**Branch `ws/f2-stocktake-variance`.** A count that finds two boxes missing adjusts
`InventoryEntry` and `Product.stockLevel` and writes a `StockLedger` row. Nothing reached the
ledger, so the warehouse said one number and the balance sheet said another, and no report
reconciled them. The auditor finds that, not the shrinkage.

### What was built

`server/services/stocktakeVarianceService.js` posts one entry per completed count:
`Dr stock written off / Cr finished goods stock` for what is missing, the other way round for
what is extra. Both directions appear as their own pair of lines, because "we lost twelve and
found three" is not the same fact as "we lost nine".

Valuation is the lot's own rate through `cogsService.lineCostMinor`, the helper cost of sales
already uses, so a per-piece rate is multiplied by packing and a rate with no unit basis returns
null. An uncosted line is named in the entry projection and never priced at zero: a stocktake
that invented a cost would be worse than one that posted nothing.

The call sits inside the completing transaction, after the stock rows are saved and before the
transaction returns, so a failure to post rolls the quantities back too. The response now carries
`ledger: { posted, reason }` — `POSTED`, `FLAG_OFF`, `NOTHING_TO_POST` or `REPLAYED` — so the
screen can say which happened instead of implying success.

### The flag

`LEDGER_STOCKTAKE_POSTING_ENABLED`, off by default, beside the two existing ledger flags in
`render.yaml` and `server/.env.example`, and reported by `GET /api/accounting/cogs/status` as
`stocktakePostingEnabled` with its flag name. Off is the right default: a count is an operational
event, and whether its value should hit the P&L before the accountant has seen a month of them is
the owner's decision, not a deploy's.

### Why a new service rather than an entry point in `documentPostingService`

`server/services/ledger*`, `cogs*` and `production*` are forbidden to every task in
`docs/task-scopes.json` — they are the money paths under audit. A new file that requires the
forbidden ones is the pattern `productionPostingService` already follows.

### Verified

| Check | Command | Result |
|---|---|---|
| New suite | `npx jest __tests__/stocktakeVariancePosting.test.js` | 11 tests pass |
| Neighbours | `checkTaskScope`, `accountingRoutes`, `stocktakeLifecycle`, `ledgerFlagSafety` | 67 tests pass |
| Lint on changed files | `eslint` with `--max-warnings 0` | clean |
| Docs | `check-doc-links`, `check-coverage-claims` | 118 documents, 20 + 9 claims hold |
| Counts | `update-readme-counts.js` | 430 server suites |

### Not done here

`docs/LEDGER_COVERAGE.md` still lists this as an open recommendation; its table is corrected on
the C9 branch, which owns that file, once both merge. The client still shows the count result
without the new `ledger` field — the stocktake screen reports quantities, and a "posted to
ledger" chip is a screen task, not this one.

## F3 — goods received, not invoiced

**Branch `ws/f3-grn-accrual`.** A verified GRN put stock on the shelf. The payable appeared only
when the supplier's invoice arrived, days later, so between the two the balance sheet showed
inventory with nobody owed for it. `docs/LEDGER_COVERAGE.md` called this the first thing to fix.

### The two halves

Verification (`PATCH /api/purchase-orders/grn/:id/verify` with `decision: 'verified'`) now accrues
`Dr stock / Cr 2080 goods received not invoiced` at the **purchase order's** `unitPrice` for the
accepted quantity, inside the same transaction as the status change. Only accepted quantity
accrues: rejected boxes never became stock, so they never became a liability.

The purchase invoice that names the GRN (`invoice.grnId`) clears the accrual: `Dr 2080` for the
accrued amount, and only the remainder of the net value goes to stock, so the goods are counted
once. A price difference between order and invoice stays in stock, which is where it belongs
under this scheme. A partial invoice decrements `grn.accruedMinor` and leaves the rest standing.
A replay does not decrement twice.

An invoice that names no GRN posts exactly as before. So does one whose GRN never accrued, which
is every GRN today: `LEDGER_GRN_ACCRUAL_ENABLED` is off.

### Valuation

The GRN carries no price of its own — `poItemId` is declared on the model and written by nobody —
so lines are priced by matching the order line **by name**, and a line the order cannot price is
reported as `uncosted` in the projection rather than accrued at zero. Matching by name is weak;
making `poItemId` real is the follow-up, and until then an unmatched line simply does not accrue.

### Verified

| Check | Command | Result |
|---|---|---|
| New suite | `npx jest __tests__/grnAccrualPosting.test.js` | 14 tests pass |
| GRN route guards | `npx jest __tests__/grnVerification.test.js` | 16 tests pass |
| Posting neighbours | `documentPosting`, `invoicePosting`, `ledger`, `cogsPosting`, `productionPosting`, `accountingRoutes` | 123 tests pass |
| Lint on changed files | `eslint` | clean |
| Docs | `check-doc-links`, `check-coverage-claims` | 118 documents, 20 + 9 claims hold |

### Deliberately not done

No `poItemId` backfill, no supplier-return reversal of a posted accrual, and no client surface:
the GRN screen shows the receipt, and whether it accrued is a field the UI does not read yet.
Reversing an accrual when a verified GRN is later returned is the next honest step, and it needs
`SupplierReturn` valuation, which is a different task.

## F6 — the sample-stock model nothing required

**Branch `ws/f6-drop-mrsamplestock`.** `server/models/MrSampleStock.js` declared `mrId`,
`productId`, `qty` and `lastIssuedAt` with a unique pair index and the tenant plugin. Nothing
required it: no route, no service, no seed, no migration. The client's `getMrSampleStock` calls
`/api/medical-reps/:mrId/sample-stock`, which `samples.js` serves from the canonical
`MrSampleBag` — warehouse to bag to doctor, with batch and quarantine history.

Two models for one idea is how a future change gets made in the wrong one. The file is gone, and
the two test comments that explained why the bag replaced it stay: they are the history of the
decision.

`tenantPluginCoverage.test.js` walks the model directory, so it confirms the plugin rule still
holds over what remains and that the global-by-design exemption list names nothing absent.

## F5 — the visit log reaches the endpoints the client already typed

**Branch `ws/f5-mr-insight`.** The field-force audit found typed client calls that nothing
invoked. Two of them are about visits, and one of those was broken.

`deleteMrVisit(visitId)` sent a bare `DELETE` to `/medical-reps/visits/:visitId`. The route
cancels rather than deletes, and refuses anything without `reason` of at least ten characters
(`VISIT_CANCELLATION_REASON_REQUIRED`). Every call the client could make would have failed with
a 400 that explained nothing the operator could act on. The function now takes the reason,
checks its length before spending a request, trims it, and sends it as the body.

With the call working, the visits tab gets the two things it was missing:

| Before | After |
|---|---|
| The log was only ever one representative's, chosen from a selector | A scope toggle: this representative, or the whole field team (`getAllMrVisits`, one report, no second page) |
| A visit recorded against the wrong doctor stayed forever | **Cancel visit** on the card, guarded by `mr:delete`, opening a reason dialog; the server releases the journey-plan check-off |

Cancelled visits are drawn as a `Cancelled` pill instead of offering the action again. A visit
that handed over samples is still refused by the server with `SAMPLE_RETURN_REQUIRED`; the toast
carries that message rather than inventing a client-side guess.

`admin-crm/tests/mrVisitCancellation.test.cjs` stubs `fetch` and asserts the body, the trimming
and that a short reason never leaves the client. `workspaceWritePaths.test.cjs` asserts the
screen still wires both calls, so removing the wiring removes a test.

The rest of the unused-call list is unchanged and stays on the ledger: the CRM contact and lead
helpers, cheque clearing, sample issuance, and the older MR performance calls the dashboard
already answers from `getMrDashboard`.

## F7 — the incentive payout exists before the journal does

**Branch `ws/g1-mr-incentive-payout`.** The audit row said incentives are "computed and approved
but never accrued". Reading the code showed the first half was wrong: `calculateMrIncentive`
returned a null slab and a null payout, because `calculateCommissionSlabPercent` was a stub that
refused to price anything. So the order of work was a payout record first, posting second.

**What now prices a month.** `resolveCommissionPolicy` takes the approved, active, in-force rule
that covers the period, preferring a representative-specific rule over the firm-wide one and
refusing rules scoped to a product or a customer, which cannot price a month. The slab that
contains the achieved net invoiced sales sets the rate. With no approved policy the answer is
still null and `policy_not_configured` — a rate nobody approved is never presented as earned.

**What now records it.** `MrIncentivePayout` holds one row per representative per month:
target, achieved, achievement percent, slab percent, payout, and the approval and payment trail.
`draftPeriod` drafts the whole month and reports each skip with its reason
(`policy_not_configured`, `no_slab_for_achievement`, `nothing_earned`). A second draft of the
same month replaces the draft; an approved or paid row is never rewritten.

**What now posts it.** Approving accrues commission expense (5220) against expense payable
(2050); paying settles that payable from the bank, so it is not a second expense. Both are behind
`LEDGER_MR_INCENTIVE_ENABLED`, off in `.env.example` and in both `render.yaml` services. With the
flag off the payout is still approved and paid and says why nothing posted
(`ledgerNote`), because the accounting question — is an incentive earned in the month it is
calculated for — is the accountant's, not the code's.

Maker-checker applies: the person who drafted a payout cannot approve it.

`server/__tests__/mrIncentivePayout.test.js` covers pricing (slab, person-specific override, no
policy), drafting (skip reasons, replace-not-duplicate), the self-approval refusal, and both
postings with their account codes on a replica set, since the approval and payment are
transactional.

## F8 — campaign spend becomes a payment, not a number

`ws/g2-promo-spend`, cut from `origin/main`.

A campaign carried `budget` and `spent`, and `spent` was a field anyone with `campaign:edit`
could write. No date, no vendor, no voucher, no journal entry: the same rupee appeared on the
campaign card and nowhere in the books. Marketing spend was therefore not mis-posted — it was
invisible.

`spent` is now derived. Each payment against a campaign is a `CampaignSpend` line that carries
the amount, the date, the vendor, the payment mode and a reference, and each line posts to
marketing expense in the same transaction that records it.

| Route | Permission | Effect |
|---|---|---|
| `GET /api/campaigns/:id/spend` | `campaign:view` | the lines, and the posted total |
| `POST /api/campaigns/:id/spend` | `campaign:edit` | records a line, posts Dr 5380 Marketing and advertising / Cr bank or cash, rebuilds `Campaign.spent` |
| `POST /api/campaigns/:id/spend/:spendId/reverse` | `campaign:edit` | reverses the journal and drops the line out of the total; needs a reason of ten characters or more |

Four decisions worth naming:

- **The money moves when the payment is recorded**, not when someone edits a total. The generic
  expense route already posts category `marketing` to 5380; this is the same posting, driven by
  a document that has a date and a vendor.
- **A reversal is a reversal, not a delete.** The line stays with its reason and its struck-through
  journal, and the campaign total is rebuilt from the posted lines only.
- **`spent` left the update allow-list.** A client that sends it is ignored rather than obeyed,
  because the only honest source is the lines.
- **No feature flag.** Recording an expense is core accounting, not a new posting policy; a firm
  that does not want campaign spend booked simply does not record a line.

### What this does not cover

**Free goods on a sales scheme** (`SalesScheme.freeQty`) are still unvalued. Putting a cost on
them needs the COGS posting policy, so that stays with the costing workstream.

**Budget versus actual.** `Campaign.budget` is a marketing plan and now the spend beside it is
measured, but nothing compares the two or reports the variance.

**No reversal button in the app.** The endpoint exists and is tested; the screen records spend
and lists it. Reversal is a finance action and will be placed with the finance screens.

### Verified

| Check | Command | Result |
|---|---|---|
| Campaign spend | `npx jest __tests__/campaignSpend.test.js` | 5 tests: posts to 5380, lines add up, reversal drops the line and reverses the journal, reason and double-reversal refused, zero refused |
| Server suites | `npx jest` in `server` | 430 suites, 2777 tests, all pass |
| Client suites | `npm test` in `admin-crm` | 509 tests, all pass |
| Client types | `npm run typecheck` in `admin-crm` | clean |
| UI standard | `npm test` in `admin-crm` | `uiConformance` unchanged; the four spend inputs use `FormField` |
| OpenAPI | `npx jest __tests__/openapiSpec.test.js` | spec regenerated, three new operations described and tagged |
| Coverage claims | `node scripts/check-coverage-claims.js` | 20 existence and 9 absence claims hold |
| Scope | `node scripts/check-task-scope.js F8` | all changed files inside the F8 list |

## E3 — one representation for debit notes

**Branch `ws/e3-debit-note-consolidation`.** E2 listed `debit-notes` as a duplicate and left the
choice to the owner: delete the standalone model, or move the ledger, GST table 9B and the COGS
summary onto it. The owner chose delete, so `CreditNote` with `type: 'debit_note'` is the only
representation of a debit adjustment.

`models/DebitNote.js`, `routes/finance/debitNotes.js` and the mount in `app.js` are gone. The
router's writes had already answered `410 LEGACY_DEBIT_NOTE_RETIRED`; the two surviving reads were
called by nothing. The client never called `/api/debit-notes`, so no screen changed.

The guard in `partyReferenceCounts.js` was the one live reference, and it was not pointless: rows
written before the retirement still name a party. It now counts the `debitnotes` collection
directly, so a party delete still fails while legacy rows exist, and
`server/scripts/legacy-debit-notes-report.js` reports what is there. Nothing converts those rows —
the old document carries one `taxTotal`, the unified model carries `cgst`, `sgst` and `igst`, and
the old schema never recorded the place of supply needed to split it. A guess would put invented
numbers into GST table 9B.

The router held one `Model.find`, but the ratchet counts awaited finds and this one was awaited
through a variable, so the pin stays at 156 and no ratchet file was touched. `docs/openapi.json`
lost the seven operations, and the route-coverage document fell from 276 unreached of 653 to 269
of 646.

---

## E4 — one profit figure: the dashboard stops publishing its own margin

**Goal.** Stop the app stating two different answers to "what did we make". The dashboard
priced cost of sales in the client, from the purchase rates written on the sale invoices.
The ledger and the sales margin report price it from the lot that was issued. The two could
not agree, and the dashboard number was the one with no audit trail behind it.

**What changed.**

| File | Change |
|---|---|
| `admin-crm/app/index.tsx` | The "Estimated invoice margin" tile is gone; the panel it lived in is now titled "Website". `allPurchases` and `grossProfit` are gone with it |
| `admin-crm/utils/dashboardFinancialSummary.ts` | Returns `{ revenue, from, to }`. The `cogs` and `grossProfit` fields and the `purchases` parameter were removed, and with them the vendor note adjustments that only ever moved cost |
| `admin-crm/tests/dashboardFinancialSummary.test.cjs` | Revenue-only assertions, plus one that the returned keys are exactly `from`, `revenue`, `to` |
| `admin-crm/tests/dashboardDrilldowns.test.cjs` | The tile assertions became negative ones: no `Estimated invoice margin`, no `grossProfit`, and Accounting still renders `ProfitAndLossView` |
| `docs/LEDGER_COSTING_DESIGN.md` | Gap item 3 rewritten and a new section 7a, "Where profit is read", naming the three statements and what the dashboard shows instead |

**Where profit is read now.** Accounting → Profit & loss (posted journals) and Accounting →
Cost of sales (`/api/accounting/cogs/summary`: the ledger when the flag is on, the shadow
projection when it is off), plus the sales margin report, which costs through
`cogsService.productCostIndex`. The dashboard shows revenue, collections, receivables,
payables and stock value, and no profit figure.

**What survives, and why it is not the same thing.** The dashboard still shows "Net
purchase-cost estimate": finalized purchase invoices less `getFinalizedSalesCostEstimate`.
That is an inventory valuation, not a profit statement, it is already labelled as an
estimate with its limitations, and it is hidden without `invoice:view`. It was left alone.

**What a person must do.** Nothing. Users with `report:view` and `invoice:view` lose a tile
that said "not reconciled to stock ledger"; the figure they were reading is on the
profit-and-loss statement in Accounting.

### What this does not cover

**The ordering between invoice revenue and dispatched cost.** Nothing reconciles an
invoice to the challans that served it, so no dashboard margin could be built from the
ledger's cost of sales and invoice revenue without mixing two document sets. That is why
the tile is removed rather than re-pointed at `/api/accounting/cogs/summary`.

**The AI analytics refusal.** `POST /api/analytics/ask` still answers `422
METRIC_NOT_GOVERNED` to profit questions. That is the same policy stated for a surface that
can only answer in prose; it was not changed.

## W70 — the last three tables, and three props that end the argument

The UI plan ended with five moves and a delete list. Four of the five were already shipped by
the passes between; what was left was the tables that built the same rows under their own
names, which the conformance rule could not see because it only knew the four shared keys.

### What changed

- `DetailRow` takes `striped` and `banded`; `TableHeader` takes `banded`. The zebra, the
  rounded band and the padded body row are now one decision each.
- Three read-only tables moved onto them and deleted ten local keys: the raw-material stock
  summary and batch register (`reportStyles.rmTableHeader/rmTh/rmSummaryRow/rmBatchRow`), the
  sales-CRM commission report and the MRP plan (`tableHeader`, `th`, `tableRow` each).
- Two of the three zebras painted `colors.bg.secondary`, which is `#FFFFFF` in the light
  palette, the same as the card beneath it: the stripes were invisible. One tint, `bg.primary`.
- The batch register's expiry wash (`withAlpha(colors.danger, 0.03)` per row) became a border,
  matching the low-stock row beside it. `tinted-surface` stays at zero.

### What this is not

A shared invoice line editor. The sale and purchase rows share their arithmetic and their
totals and differ in every field: stock search and MRP against batch number and expiry. A
component with a prop per difference is the duplication wearing a hat.

### Why the rule did not catch it, and what does now

`admin-crm/scripts/ui-conformance.cjs` and `docs/UI_STANDARDS.md` are on the forbidden list, so
the hole is closed in `admin-crm/tests/uiConformance.test.cjs`: a style named `*Th` or `*Td`
fails unless the opening tag is a shared primitive, and a whole-tree scan asserts the tree is
clean. The gate can only get stronger; a task cannot edit it to pass itself.

### Verified

| Check | Command | Result |
|---|---|---|
| Consolidation | `npx jest __tests__/debitNoteConsolidation.test.js` | 5 tests: files gone, no mount, one representation counted, legacy rows still block a delete, report totals |
| Server suites | `npx jest` in `server` | 439 suites, 2,888 tests, all pass |
| Client suites | `node scripts/test-frontend.cjs` in `admin-crm` | 605 tests, all pass |
| Client types | `npx tsc --noEmit` in `admin-crm` | clean |
| ESLint | `npx eslint .` in `admin-crm` | clean |
| Hooks queue, dead exports | `node scripts/check-hooks-queue.cjs`, `node scripts/dead-exports.cjs` | 0 queued, none dead |
| UI conformance | `node scripts/ui-conformance.cjs` | 0 in 0 files on every one of the 62 rules |
| Adoption tests | `node --test tests/uiConformance.test.cjs` in `admin-crm` | 38 pass, 7 of them added by W70 |
| API contract | `node scripts/api-contract.cjs` | 669 server routes, 384 client calls, 0 unmatched |
| Route coverage | `node admin-crm/scripts/api-route-coverage.cjs --check` | current: 269 unreached of 646 app routes |
| README counts | `node scripts/update-readme-counts.js --check` | current, 439 suites and 91 client test files |
| Coverage claims | `node scripts/check-coverage-claims.js` | 20 existence and 9 absence claims hold |
| Doc links | `node scripts/check-doc-links.js` | 143 documents, every link resolves |
| Scope | `node scripts/check-task-scope.js E3 / E4 / W70` | every changed file inside its own list |

Ran on the merged tree, not on each branch: the three changes touch the same three files
(`docs/PROGRAMME_LOG.md`, `docs/task-scopes.json`, `server/__tests__/checkTaskScope.test.js`),
so the only numbers worth recording are the ones main runs.

## P1 — the front door, and an index that is generated

**Branch `ws/p1-front-door`.** The repository had a CODEOWNERS file, dependabot and a
pull-request template, and no licence, no contributing guide, no security policy, no issue
templates, no editor configuration, no `engines` field, and 58 documents with nothing saying
which one was current. A reviewer's first ten minutes were spent deciding whether the project
was finished; that is a documentation problem, not a code problem.

### What was added

| File | Why it exists |
|---|---|
| `LICENSE` | Stated the proprietary position instead of leaving it ambiguous. Names the font licence and points at the generated inventory. |
| `CONTRIBUTING.md` | The workflow that was only in `AGENTS.md`: worktree, task scope, gates, commit shape, and the branch-protection settings that are configuration rather than code |
| `SECURITY.md` | Private reporting through GitHub advisories, targets, in-scope surface, and the secrets rule |
| `CODE_OF_CONDUCT.md` | Short, enforceable by one person, no committee |
| `.github/ISSUE_TEMPLATE/` | Two forms and two contact links; blank issues are off so a report arrives with the surface and the version |
| `.editorconfig` | Line endings and indentation, matching what the linters already enforce |
| `package.json` | Root scripts only: `npm run verify` runs both sides in CI's order. No dependencies, no lockfile, no workspace |
| `engines` in both manifests | Node 24 and npm 11, the versions `.nvmrc` and the package pin already required |
| `docs/INDEX.md` | Every document, one row each, generated by `scripts/docs-index.cjs` |
| `docs/adr/` | Five records: why decisions are written down, the row rhythm, typed permissions, two test runners, one process until Redis |
| `docs/DEMO.md` | Ten minutes from clone to a screen, including the honest note that there is no demo seed yet (P-21) |
| `docs/THIRD_PARTY_LICENCES.md` | Generated from the manifests by `scripts/third-party-licences.cjs` |

### Generated, not typed

Two new scripts own a document each and run `--check` in CI's documentation job, because a
list that is maintained by hand is a list that is wrong: `scripts/docs-index.cjs` fails when a
document exists that the index does not list, and `scripts/third-party-licences.cjs` fails when
a runtime dependency is added without appearing in the inventory.

The root `npm run docs:check` runs the same five checks in the same order, so the local answer
and the CI answer cannot disagree.

### What was deliberately not done

The three overlapping root documents (`project.md`, `PROJECT_ROADMAP.md`, `FEATURES.md`) were
not moved. Moving them breaks the 143 links that cite them; an archive banner at the top of
each, pointing at the index, gets the same authority with none of the breakage.

### Verified

| Check | Command | Result |
|---|---|---|
| Doc links | `node scripts/check-doc-links.js` | 153 documents, every link resolves |
| Coverage claims | `node scripts/check-coverage-claims.js` | 20 existence and 9 absence claims hold |
| README counts | `node scripts/update-readme-counts.js --check` | current |
| Index | `node scripts/docs-index.cjs --check` | current, 61 documents listed |
| Licences | `node scripts/third-party-licences.cjs --check` | current, 26 + server runtime dependencies |
| Scope | `node scripts/check-task-scope.js P1` | every changed file inside the P1 list |
| Task ids | `npx jest __tests__/checkTaskScope.test.js` | P1 present in the catalogue |

## P2 — the crashes nobody was told about

**Branch `ws/p2-error-path`.** The client reported one kind of failure: a render error caught
by the boundary. A throw inside a press handler, a rejected promise and a web script error all
died in a console nobody was holding, and the 34 `console.error`/`console.warn` call sites in
21 files had the same destination.

### Four pieces

| File | Why it exists |
|---|---|
| `utils/crashSignature.ts` | The identity of a crash: name, message, first frame and screen, with line and column dropped so a rebuild does not split a group |
| `utils/globalErrorHandlers.ts` | `ErrorUtils.setGlobalHandler` on React Native, `error` and `unhandledrejection` on web, with a teardown and an injected environment so it is testable without faking a global |
| `utils/logRedaction.ts` | Values that must never be printed: anything keyed like a credential, bearer tokens, JWTs, connection strings |
| `utils/logger.ts` | The only file allowed to touch `console`; `error` also forwards to the reporter |

### Why the reporter is injected instead of imported

`utils/api/client.ts` and `utils/socket.ts` log, and the reporter imports the API transport.
A static import from the logger to the reporter is a cycle, and the first attempt at a lazy
`require` proved the point by failing silently inside a `catch`. The root layout calls
`setCrashForwarder(reportCrash)` once, so the dependency points one way and the logger has no
transport at all.

### Grouping, end to end

The client sends `signature`; the server takes it as the webhook `fingerprint` when present and
falls back to its own when a report predates the field. The reporter also refuses a second
report with the same signature in one session, so a crash inside a render loop cannot spend the
five-report budget on its own bug and hide the one that comes after it.

### Loose ends

`useProfileWorkspace` kept an `eslint-disable-line` for a `useCallback` whose loader is only
ever called from a refresh button: the memo was unnecessary, so the suppression and the
`useCallback` both went. `Sidebar` kept a `@ts-expect-error` for react-native-web's mouse
events; `utils/webHover.ts` now returns them only on web. There is no `TODO`, `FIXME`,
`eslint-disable` or `@ts-expect-error` left in client source.

### Verified

| Check | Command | Result |
|---|---|---|
| Client suites | `node scripts/test-frontend.cjs` in `admin-crm` | 624 tests, all pass (19 new) |
| Client types | `npx tsc --noEmit` | clean |
| ESLint | `npx eslint .` | clean, with `no-console` now an error outside `utils/logger.ts` |
| UI conformance | `node scripts/ui-conformance.cjs` | 0 deviations |
| Server suites | `npx jest` in `server` | 439 suites, 2,890 tests, all pass (2 new) |
| Crash route | `npx jest __tests__/observabilityWiring.test.js` | 21 tests, including the signature fingerprint |
| Doc links | `node scripts/check-doc-links.js` | every link resolves |
| Scope | `node scripts/check-task-scope.js P2` | every changed file inside the P2 list |

## P3 — mount the components before the screens

**Branch `ws/p3-render-tests`.** P-01 assumed a second test runner: `jest-expo` plus
`@testing-library/react-native`, kept apart from the 640 `node:test` assertions. Before adding
two dependencies and a second way to run tests, the question was whether the existing runner
could mount anything. It could.

### The harness

`react-native-web` and `react-dom` are already dependencies of the app. `tests/renderHarness.cjs`
points `react-native` at the web implementation, stubs the native-only modules, and renders to
static HTML through `react-dom/server`:

| Stub | Why |
|---|---|
| `expo-font` | reports the bundled faces as unloaded, which is the state a fresh browser is in |
| `@expo/vector-icons` | renders a `span` carrying the icon name, so an icon can be asserted |
| `react-native-reanimated` | ships ES modules that resolve through a bundler, not Node |
| `expo-router` | a static render needs the router to stand still, not to navigate |
| `utils/themeContext` | the provider reads a colour scheme and a stored preference; components only need its output |

The aliases install when the harness module loads, before any component is required: a component
that imports `react-native` at module scope would otherwise reach the Flow source and fail with
`Unexpected token 'typeof'`.

### One runner change

The test compile used `--jsx react`, the classic runtime. Metro builds with the automatic one, so
`InvoiceTotals` — which does not import `React`, and does not need to — was valid source that only
the test compiler rejected. The runner now passes `--jsx react-jsx`, which is what the app does.

### What renders now

16 tests across two files, all mounting the real components: `AppText`, `Money` (grouping, the
em dash for a missing amount, the sign), `InvoiceTotals`, `DataTable` (header, row, empty state),
`InlineAlert` (announced to assistive tech, retry offered), `FilterChip`, `Panel`, `MetricTile`,
`StatusPill`, `EmptyState`, `PageHeader`, `ListRow`, `DetailItem`.

### What is left

A screen also needs auth, toast, confirm and the api client. The next step is a fake `utils/api`
returning the shapes the screens expect, then `app/index.tsx` and the five money screens.

### Verified

| Check | Command | Result |
|---|---|---|
| Client suites | `node scripts/test-frontend.cjs` in `admin-crm` | 640 tests, all pass (16 new) |
| Client types | `npx tsc --noEmit` | clean |
| UI conformance | `node scripts/ui-conformance.cjs` | 0 deviations |
| README counts | `node scripts/update-readme-counts.js` | 97 client test files |

## P11 — A request to be forgotten gets a queue, a clock and a second name

**Item:** P-25. Erasure existed as `npm run erase:personal-data -- --apply`, run by whoever read the
email. A DPDP request arrived by phone, was written on paper, and became a database id somebody had
to be told about. No deadline, no record of who agreed, nothing a regulator could read.

**Asking cannot erase.** `POST /api/portal/erasure-request` needs the customer to send
`confirm: true` and writes an `ErasureRequest`: the party, the name *as it read at that moment*, the
reason in their own words, and `dueAt` thirty days out. It erases nothing. A portal session that
could delete a customer on its own would cascade through balances and invoice history, and a stolen
session would be a stolen erasure — so the portal records, and a person decides.

**Two people.** Approving and executing are separate calls. A request raised by a signed-in user
cannot be decided by that user (`ERASURE_NEEDS_SECOND_PERSON`); a portal request is decided by any
holder of the new `privacy:manage` permission. Executing then calls `erasePersonalData` — the same
service the script uses — with the requester in the reason, so the `PERSONAL_DATA_ERASED` row
answers "who asked?" without a join, and `ERASURE_REQUEST_EXECUTED` carries the requester and the
approver.

**What stays.** The request row outlives the erasure, deliberately: it is the only place that still
says who asked, when, and with whose agreement. The erasure clears the customer's identity and
keeps balances, invoices and payments, exactly as the script always did.

**The screen** (`/privacy/erasure-requests`, gated on `privacy:view`) shows the days left or how
late, and only the actions the status allows — approving and erasing cannot be reached from a
pending row. The erasure has its own destructive confirmation, because the words before the tap are
the only place the operator learns that the invoices stay.

**Evidence.**

| Check | Result |
|---|---|
| `__tests__/erasureRequests.test.js` | 9 tests: portal request, queue, approve, execute, self-approval refused, execute-before-approve refused, double decision refused, rejection erases nothing |
| `admin-crm/tests/erasureRequests.test.cjs` | 11 tests: deadline arithmetic, action-per-status, the copy, the route's own permission |
| New `privacy:view` / `privacy:manage` | manager reads the queue; only admin decides (`privacy:manage`) |
| Client suite | 659 tests, all passing |
| Server suite | 444 suites, 2,932 tests, all passing |

## P10 — What withdrawal says, and what it leaves behind

**Item:** P-27. Withdrawal stopped messages and kept the consent record. Both correct, both
invisible: the Withdraw button acted on the first tap, and the audit entry was
`CONSENT_WITHDRAWN` with two statuses attached — a status flip wearing an event's name.

**The copy is the feature.** The withdrawal now asks first, and the question carries the answer:
messages stop on that channel, the record of what was agreed to stays because it is the proof that
the messages already sent were allowed, and service messages about a visit that already happened
are a separate thing. The words live in `constants/consents.ts` as `withdrawalCopy(channel)`, not
inside the JSX, so a test asserts on the sentence rather than on a snapshot of it. The toast
repeats the second claim: the last thing read should also be true.

**The trail names the change.** The route now reads the row before writing it, which is what makes
an event out of a flip: `purposes` (marketing, service, or both), `from` and `to`, `withdrawnAt`,
and `kept` — the wording version that survives the withdrawal. A grant carries none of those
fields. The description says the record is kept, so a reader of the audit trail does not conclude
that the erasure was half done.

**Evidence.**

| Check | Result |
|---|---|
| `consentWithdrawalCopy.test.cjs` | 7 tests: the copy, the confirm-before-acting wiring, and the server's words |
| `consentRoutes.test.js` | the audit entry names purposes, from/to, moment and kept version; the record still exists after |
| Client suite | 649 tests, all passing |
| Server suite | 443 suites, 2,923 tests, all passing |

## P9 — A purge that runs, and a purge that stopped

**Item:** P-26. `npm run purge:retention` existed and nothing called it. "A cron job in the
deployment" is one line in a blueprint; the acceptance also asks that a *missed* run raises an
alert, and that is the half with the design in it.

**The schedule.** A `cron` service in `render.yaml`, `shekhar-bandhu-crm-retention-purge`, runs
`node scripts/purge-expired-data.js --apply` at 03:30 IST every Sunday. It carries
`ALLOW_DESTRUCTIVE_DATA_SCRIPT=YES` explicitly, which is the guard the script already had: a
copied environment cannot begin deleting because someone copied a blueprint. It is the only
service in that file that deletes anything, so "what can erase production data" is one block.

**The alert.** Render notifies on a cron run that fails. A run that never happens produces no
event at all, so the job now writes one `ScheduledJobRun` row per `--apply` run: name, start,
finish, status, and the per-collection counts. Deliberately not the identifiers — a log of what was
erased would defeat the erasure. `/api/ready` already had a `schedulers` probe, built for the
automation rules; the purge joins it with a seven-day interval, so `late` means older than fourteen
days. A dry run writes nothing, because a rehearsal recorded as a run would hide a stopped schedule
behind a green line.

**Evidence.**

| Check | Result |
|---|---|
| `render.yaml` | one `cron` service, weekly, `--apply`, `ALLOW_DESTRUCTIVE_DATA_SCRIPT=YES`, `autoDeployTrigger: off` |
| `/api/ready` | `schedulers` includes `retention-purge`; 15 days old reads `late`, 10 days reads `ok` |
| `scheduledPurge.test.js` | reads the blueprint and fails if the schedule, the consent flag or the probe entry is removed |
| Server suite | 443 suites, 2,921 tests, all passing |

## P8 — A contact is a person, and a deal

**Item:** P-24. `models/Contact.js` holds a name, phone, email and notes; the erasure script did not
map it. The item left the shape open — "decide whether a contact belongs to a customer or stands
alone" — and that question was the whole task.

**The answer was in the schema.** A contact carries no customer reference at all. What it carries
besides the identity is stage, deal value, lead source and interaction notes: the sales pipeline's
facts about a prospect who has not become a customer. So it stands alone, and there is nothing to
cascade into — which is precisely what makes the customers case delicate and this one simple.

**What was erased.** Name to the erased marker; company, phone, email, city, area and coordinates
blanked; and the interaction notes dropped. That last one is the judgement call worth recording: a
note like "met him at the clinic, prefers morning visits" is about the person, and a request to
forget must reach it, even though the note is not a typed field anywhere. Stage, deal value, lead
source and dates stay, so a report that counts the funnel still adds up.

**Evidence.**

| Check | Result |
|---|---|
| `npm run erase:personal-data -- --entity contact --id <id>` | names the eight fields it would clear |
| `retentionPolicy.test.js` | the contact case asserts both halves: identity and notes gone, stage and deal value intact |
| Entities the script accepts | `customer`, `vendor`, `doctor`, `medicalRepresentative`, `contact`, `lead` |
| `docs/DATA_RETENTION_AND_PRIVACY.md` | the contacts row no longer says "not yet mapped", and the gap list is one shorter |

## P7 — The exceptions a 500 has

**Item:** P-23. "One 500 on an HTML popup page." The audit was half right: there was one popup page,
and there were two more 500s the audit had not counted, in `authorize()` and `authorizeAny()`.

**What they answered.** `{ error: 'Authorization check failed', requestId }` — JSON, so a browser
could read it, but without `code`. `utils/sendInternalError` exists precisely so a client can tell
"the permission store is unreachable, retry" from "you sent a bad request"; those two branches
called `logServerError` by hand and then wrote a body of their own. Both now call
`sendInternalError(error, req, res)`, which logs the same fields and answers the envelope.

**The popup stays a page.** The OAuth callback is the one handler that cannot use the envelope,
because Meta redirects a browser into it: JSON there is a raw object in a popup window with no
control to close it. Rather than teach the contract script a rule about `text/html` (which it does
not currently check at all — the item's premise), the repository now says it in one place:
`server/__tests__/internalErrorEnvelope.test.js` scans `routes/`, `middleware/` and `services/` for
`res.status(500)` and fails on a file that is not listed, on a second occurrence in a listed file,
and on a listing whose code has been fixed. Each entry carries the sentence that justifies it.

**The branch nobody tests.** The popup's 400 branches were covered; its 500 branch was not, which is
the branch a reviewer never sees. `socialCallbackPopup.test.js` now drives the token exchange to
throw and asserts three things: the status, that the body is HTML with the close control, and that
the provider's message ("invalid code") does not reach the browser.

**Evidence.**

| Check | Result |
|---|---|
| `res.status(500)` in `routes/`, `middleware/`, `services/` | 1, in `routes/marketing/social.js`, listed with its reason |
| Middleware catch branches | `sendInternalError`, envelope with `code` and `requestId` |
| New tests | `internalErrorEnvelope.test.js` (4), the popup 500 case in `socialCallbackPopup.test.js` |
| Server suite | 442 suites, 2,915 tests, all passing |

## P6 — The dialog vocabulary, measured

**Item:** P-13. The evidence in the brief read "24 of ~78 dialogs hand-roll a footer; 13 in-dialog
product pickers hand-roll their own search field". Both numbers were stale, and finding that out
was most of the work.

**What the measurement said.** 54 call sites already use `SearchableSelect`, and the conformance
rule that forbids a hand-built type-ahead (`hand-search-panel`) reads 0. The picker half of P-13
had been paid down screen by screen without the roadmap being told. The footer half had no rule at
all, which is why it had survived: `styles.footerActions` is also the name a widget uses for a
segmented control, so a per-line scan counts false positives (the first attempt reported seven
files, five of which were button rows inside tables and a tier picker), and a rule that cries
wolf gets baselined into silence.

**What was built.** A structural rule, not a text rule, in `admin-crm/scripts/dialog-vocabulary.cjs`
(`npm run dialogs`, part of `verify`). It reads each `<AppModal>…</AppModal>` block, finds a `<View>`
whose style name is one of the seven the app uses for action rows, and counts it only when
everything after its closing tag is closing tags and comments. It sits beside the conformance scan
rather than inside it because `docs/task-scopes.json` forbids any task from editing
`ui-conformance.cjs`, its baseline or `docs/UI_STANDARDS.md` — the guard that stops a task from
loosening its own ratchet. That guard was right: this branch tried to edit all three, and the scope
check refused it. That is what makes a footer a footer: it is last. A fixture test pins the four shapes
(footer prop, last-element row, mid-body row, nested row), because the real tree reports zero and a
rule that always reports zero is indistinguishable from a broken one.

**The two dialogs it found.**

- `InvoiceDetailModal` drew six actions in a row: finalize, edit draft, record payment, pay online,
  print, delete — two of them as hand-built pressables with their own icon, colour and height. They
  are now `AppModalAction`s with one order (secondaries left, primary right), one inset and the
  shared disabled-while-busy rule. The two large async handlers (finalize, Razorpay checkout) moved
  out of the JSX into named functions, which is why the diff removes more lines than it adds.
- `ProductDetailModal` drew add-size / edit / delete at the bottom of its `ScrollView`, so on a
  product with many sizes the buttons scrolled out of reach. They are the dialog footer now.

**Evidence.**

| Check | Result |
|---|---|
| `npm run dialogs` | 0 hand-rolled footers, pinned at 0 |
| The same scanner against the two files before the change | 2 found: "Product specifications" (`footerActions`), "Sale invoice" (`actionRow`) |
| `hand-search-panel` (the picker half) | 0 |
| Client suite | 642 tests pass |
| `npm run verify` | green, both sides, 441 server suites / 2,910 tests |

**What this does not do.** No visual restyle. The dialog vocabulary was already the right one —
`AppModal` for chrome, `ModalFormDialog` for fields, `ConfirmDialog` for decisions, `SearchableSelect`
for picks. What was missing was a check that says so, and two dialogs that had not been converted.

## P5 — A dataset worth opening the app for

**Item:** P-21, no demo dataset. The acceptance line was "a fresh clone plus `seed:demo` shows a
dashboard with a trend".

**What was built.** `server/services/demoDataset.js` composes the dataset and
`server/scripts/seed-demo.js` is the command; `npm run seed:demo` runs it. Twelve AYUSH products
with two batches each, eight chemists across Maharashtra with one in Mumbai so IGST appears,
six months of invoices and a receipt against every invoice that has money on it.

**Decisions.**

- **Deterministic.** A seeded PRNG (mulberry32, fixed seed) and a `now` parameter, so two runs
  with the same date produce the same money. The tests depend on it, and so does a reviewer
  comparing screenshots between branches.
- **Marked, not tagged.** The models are strict, so a `demo: true` flag would have been dropped.
  Paperwork marks carry the identity instead: `DEMO-` SKUs and invoice numbers, `DEMO-B` batch
  numbers, `@demo.example` addresses, one warehouse called `Demo Warehouse`. `--reset` deletes by
  those marks; a test proves a real customer called "Ravi Traders" survives it.
- **Refuse to double.** A second run without `--force` is skipped with a message, because the
  usual way a demo dataset becomes embarrassing is being seeded three times into the same
  database.
- **Reuse the app's arithmetic.** Invoice totals come from `calculateInvoiceTotals`, and status
  from `invoicePaymentStatus`, both of which the routes use. A test recomputes every invoice from
  its items and fails if the two disagree.

**What the tests caught.** Three real defects, none of which a screenshot would have shown:

1. `Payment` stores allocations in `allocations[]`, not a top-level `invoiceId`. The first version
   wrote receipts that pointed nowhere: 43 payments, zero linked to an invoice.
2. `calculateInvoiceTotals` treats `qty` as a count of *boxes* and multiplies by `packing` and the
   per-piece rate. Filling `qty` with pieces inflated the six-month book to ₹1.98 crore from 27
   invoices in a three-month run. The fix is one field, and there is now a test that the average
   invoice lands between ₹5,000 and ₹1,00,000.
3. `--force` originally attempted a second copy, which the unique `firmId + sku` index refused. It
   now replaces: reset, then seed.

**Evidence.**

| Check | Result |
|---|---|
| `npx jest __tests__/demoDataset.test.js` | 8 tests pass |
| `npm run seed:demo` against a memory database | 12 products, 24 batches, 8 customers, 53 invoices, ₹19.85 lakh |
| `npm run seed:demo -- --reset` | removes 12 products, 8 customers, 53 invoices, 43 receipts, 1 warehouse |
| `--months 99` | refused with exit code 2 |
| Full server suite | 441 suites, all pass |

**What it does not do.** No ledger entries, no challans, no purchase orders: the accounting
screens stay empty until something is posted through the app. `docs/DEMO.md` says so rather than
implying a closed set of books.

## P4 — say how long personal data is kept, and mean it

**Branch `ws/p4-retention`.** P-09 asked for a privacy and retention posture. A page of prose
would have satisfied the letter of it and rotted within a month, so the policy went into code
and the document quotes the code.

### The policy is one module

`server/services/retentionPolicy.js` holds five rules — `otps`, `idempotencykeys`, `emaillogs`,
`auditlogs`, closed `leads` — each with the window, what it holds, why, and whether it deletes
the row or anonymises it. The purge job, the `--policy` report and the tests all read it, so
they cannot disagree. Financial collections are absent from it on purpose: the purge cannot
delete an invoice because there is no rule that names one.

### Two jobs, both dry by default

| Command | What it does |
|---|---|
| `npm run purge:retention` | counts what is past its window and changes nothing |
| `npm run purge:retention -- --apply` | deletes or anonymises it, rule by rule, reporting `matched` and `changed` |
| `npm run purge:retention -- --policy` | prints the windows from the code |
| `npm run erase:personal-data -- --entity customer --id <id>` | shows the fields an erasure would clear |
| `npm run erase:personal-data -- --entity customer --id <id> --apply` | clears them and writes one audit row |

Erasure keeps the money: balances, invoices and payments stay, and the invoice keeps the name
it printed. In production both jobs need `ALLOW_DESTRUCTIVE_DATA_SCRIPT=YES`, so a copied
`.env` cannot erase a customer or empty a log table on its own.

### The document

`docs/DATA_RETENTION_AND_PRIVACY.md` maps twelve collections to their window and their actor,
states the 72-month GST window that keeps the books out of the purge, maps the DPDP Act 2023
requirements to where each is answered, and lists four gaps as their own roadmap items (P-24 to
P-27) rather than pretending they are closed.

### Verified

| Check | Command | Result |
|---|---|---|
| New tests | `npx jest __tests__/retentionPolicy.test.js` | 11 tests, all pass |
| Dry run changes nothing | included above | asserted against the database |
| Server suites | `npm test` | see the row below |
| Doc gates | `check-doc-links`, `docs-index` | 154 documents, every link resolves |
| README counts | `update-readme-counts.js` | 440 server suites |

## P12 — A merge deletes its own branch, and a release is a tag somebody had to write

**Items:** P-17, P-18. Two hygiene items that shared one shape: a rule that lived in
`CONTRIBUTING.md` and nowhere the machine could see it.

**Branches.** 51 remote branches for 47 registered tasks, because deleting the head branch was a
checkbox. `.github/workflows/branch-hygiene.yml` deletes it on merge, for same-repository branches
only, and warns instead of failing if the branch is already gone.

**Tags.** Eight tags, none of them releases. `scripts/release-tag.cjs` makes a release a tag whose
message is the newest `CHANGELOG.md` heading — not a summary of it, the heading itself, so the two
cannot drift apart — and `--check` fails while the changelog is ahead of the newest `vX.Y.Z`. The
check runs on pushes to `main`, never on a pull request, because a release nobody has cut must not
be able to block the work that will go into it.

**Protection, read back.** P-18's honest version is not another paragraph: it is
`npm run branch-protection`, which reads `GET /repos/{owner}/{repo}` and the branch protection
object and prints `PASS`/`FAIL` per rule — required pull request, one approval, required checks,
`enforce_admins`, force pushes, deletions, delete-branch-on-merge. Without a token it exits 2.
`CONTRIBUTING.md` now carries the five toggles as a table with where each lives.

**Evidence.**

| Check | Result |
|---|---|
| `__tests__/releaseTag.test.js` | 7 tests: heading parsing, numeric version order, stale tag, no tags, empty changelog, a real annotated tag in a temp repo, bad version |
| `__tests__/branchProtection.test.js` | 8 tests: the described settings pass; admin exemption, zero approvals, missing protection, 403 read and no-delete all fail |
| `quality.yml` | new `release-tag` job, gated to `push` on `main` |
| `npm run release:check` today | fails with "No vX.Y.Z tag exists … Run `npm run release -- 1.0.0`", which is the true state |

## P13 — The portal client stops being an orphan

**Item:** P-20. `integration/customerPortalClient.js` was a hand-written `fetch` client for the
separate customer website: no document, no CODEOWNERS entry, no test. A hand-written client drifts
in exactly one way — the server renames a route and the client keeps calling the old one — and
nothing was watching for it.

**The document.** `docs/PORTAL_DECISION.md` already answered "does a portal exist" — routes, options,
recommendation. It gains a §6 that names the client, its owner and its test, and records what the
file deliberately omits, so a future reader does not "fix" it by adding a cache.

**The owner and the test.** `/integration/` is a CODEOWNERS entry, and
`__tests__/portalClientContract.test.js` evaluates the real source text, stubs `fetch`, calls every
method and matches each call against the routes declared in `routes/portal/portal.js` under the
`/api/portal` mount. It also pins the two behaviours the portal depends on: the bearer token after
login, and `{ error }` becoming the thrown message.

**Evidence.**

| Check | Result |
|---|---|
| `__tests__/portalClientContract.test.js` | 6 tests: mount paths, every client call answered, token flow, error message, non-JSON body, documented and owned |
| `docs/INDEX.md` | lists `PORTAL_DECISION.md` |

## P14 — The client suite finally measures what it reaches

**Item:** P-07. The server had a Jest coverage floor; the client ran 659 tests over a `tsc` build
with nothing saying which modules they touch. "We have tests" and "the money logic is tested" are
different claims and only the first was checkable.

**Why V8 and not `c8`.** The suite is `node:test`, not Jest. `c8` would add a dependency whose only
work is to read what Node already emits. `NODE_V8_COVERAGE` on the existing runner costs no
dependency, no second build, and no second configuration file that can disagree with the runner.

**The measurement.** `admin-crm/scripts/test-coverage.cjs` runs `scripts/test-frontend.cjs` with
coverage on, keeps only modules under `.test-dist/` — precisely the modules some test imports — and
paints V8's nested ranges from widest to narrowest, so a skipped branch reads as uncovered instead
of inheriting its enclosing function's count.

**The floors.** `admin-crm/coverage-floors.json`, each a few points under what the tree measured
when the floor was set: `features/` 93 (95.6), `components/` 58 (60.9), `utils/` 62 (64.3),
`utils/api/domains/` 19 (20.9), everything imported 41 (43.4). A tier that matches no file fails,
because a floor that measures nothing passes forever.

**What the number says about the tree.** The money and view logic in `features/` is genuinely well
covered (95.6%); the thin `utils/api/domains/` wrappers are not (20.9%), which is the right place for
a low number — a URL and a method name per function — but it is now visible instead of assumed.

**Evidence.**

| Check | Result |
|---|---|
| `npm run test:ui:coverage` | 109 modules, 43.4% overall, all five tiers met |
| `tests/coverageReport.test.cjs` | 6 tests: nested-range painting, `.test-dist` filter, double load, tier under floor, empty tier, green report |
| `quality.yml` | frontend job runs the coverage step after the unit tests |

## P15 — The three things that only worked because there was one of them

**Item:** P-06. `render.yaml` pinned one instance and a comment explained why: the rate limiter's
store was a `Map`, Socket.IO had no adapter, and the alert window lived in memory. That is not a
design, it is a coincidence with a comment attached.

**What landed.** `server/utils/sharedStore.js` speaks RESP2 over `net`/`tls` — the server uses
INCR, PEXPIRE, PTTL, SET NX PX, GET, PUBLISH, SUBSCRIBE and PING and nothing else, so a Redis client
library would have been a large dependency for eight commands. On top of it:
`utils/rateLimitStore.js` (one `EVAL` does the increment and the window), `utils/realtime.js` (one
place every emit passes through, publishing to the shared channel when a store is configured), and
`src/processMode.js` (refuse `WEB_CONCURRENCY > 1` without `REDIS_URL`).

**Why refuse rather than warn.** `singleInstanceAudit` already logged what the count costs, and the
log was ignored for as long as the item was open. A boot that fails with
`MULTI_PROCESS_WITHOUT_REDIS` and the two ways out is a decision; a warning is a suggestion.

**Two misalignments the item uncovered.**

1. `routes/system/notifications.js` emitted the read-state change behind
   `typeof req.io.to === 'function'`, but `req.io` (from `src/app.js`) exposes `emit`, `toFirm` and
   `toUser` — never `to`. The event was never sent in production, and its test passed because the
   test built its own fake with `to`.
2. `__tests__/socketEventParity.test.js` only recognised `.emit('event'`, so the same refactor could
   have hidden an event from the server/client contract without failing anything. The scan now reads
   `toFirm(...)`/`toUser(...)` too.

**Evidence.**

| Check | Result |
|---|---|
| `__tests__/processMode.test.js` | 7 tests: single worker, two workers refused with the named code, two with `REDIS_URL`, legacy `INSTANCE_COUNT`, precedence, invalid value, empty value |
| `__tests__/sharedStore.test.js` | 13 tests: RESP encoding/parsing incl. partial frames and multi-byte, memory semantics, and the Redis store against a real TCP server (EVAL, SET NX PX, error replies, push frames) |
| `__tests__/rateLimitStore.test.js` | 6 tests: totals, namespacing, decrement/reset, window change, `null` for a memory deployment |
| `__tests__/realtimeFanout.test.js` | 5 tests: local emit, published-then-replayed emit, envelope shape, non-JSON dropped, no-room ignored |
| `__tests__/singleInstanceAudit.test.js` | 5 tests, including "the same count with a shared store is not a warning" |
| `npm test` | 451 suites / 2,984 tests |

## P16 — A crash is announced once, by whichever instance saw it first

**Item:** P-22. `reportError` capped delivery at 20 events a minute, per process, and the runbook
described that ceiling as though it were a property of the system. The item's plan asked for one
alert per *new* signature per hour through `utils/healthAlerts.js` — a module that did not exist.

**What landed.** `utils/healthAlerts.js`: `raiseOnceOncePerHour` asks the shared store
`setIfAbsent('alert:<key>', ..., 1 hour)` before delivering, so a restart, or a second instance,
does not announce the same crash twice. `reportError` calls it with `new-signature:<fingerprint>`
and keeps its 60-second per-signature delivery dedupe as the storm guard — two windows, two jobs:
one says "this is news", the other says "stop shouting".

**A deliberate non-fallback.** The alert does not post to `ERROR_TRACKING_WEBHOOK` when
`ALERT_WEBHOOK_URL` is unset; it logs at error level instead. Sharing the endpoint would put alert
payloads into the stream the runbook counts as error events, and an alert is a different shape from
an error.

**Both failure modes are fail-open.** A throwing store raises the alert; an unreachable webhook is
logged. Silence is the failure this item exists to remove.

**Evidence.**

| Check | Result |
|---|---|
| `__tests__/healthAlerts.test.js` | 8 tests: first/second, hour boundary via a fake clock, distinct keys, a second instance reading the record, throwing store, real HTTP delivery with token, no URL, unreachable endpoint |
| `__tests__/errorTracking.test.js` | 4 → 8 tests: same signature once, two signatures twice, screen signature across different stacks, throwing store still delivers |
| `npm test` | see the PR: full suite green |

## P17 — Translation becomes a dictionary, and its gaps become a list

**Item:** P-11. `UiLanguage` was stored per user and exactly one screen used it, through a ternary
that repeated the copy in two arms. Every other screen was English-only by construction, and
nothing could tell you which strings had been translated.

**What landed.** `admin-crm/utils/i18n.ts`: a typed dictionary of shared chrome in `en` and `hi`,
`translate()` that falls back to English, and `untranslatedKeys(language)`. `hooks/useTranslation`
is the read side, and it takes the language rather than fetching it — `useSimpleHome` already holds
the stored preference, and a hook that fetched would put a preferences request behind every label.

**The three behaviours that make it safe to grow.**

1. A key missing one language falls back to English, so a half-done translation is readable.
2. A key that is not in the dictionary renders as the key itself. A visible `home.greting` in a
   screenshot is a bug report; an empty label is a support ticket.
3. `untranslatedKeys('hi')` is asserted empty, so adding a key without its Hindi text fails a test
   instead of shipping.

**What did not move, on purpose.** Role-button labels live in `constants/roleHome` next to the roles
that define them; moving them would have split one table across two files for no gain. Screen bodies
migrate as their screens are touched — the item's own plan.

**Evidence.**

| Check | Result |
|---|---|
| `tests/i18n.test.cjs` | 6 tests: both languages, no untranslated key, a half-translated dictionary listed by name, unknown key visible, unknown language falls back, the toggle offers exactly `en`/`hi` |
| Client suite | 671 tests pass |

## P18 — The list audit stops being a document that only grows

**Item:** P-12. The roadmap asked for 88 `ScrollView`s to be investigated. Investigating them found
that the rendering question was already answered: every list that grows is virtualised or paged. The
remaining problem was seven reads that ask for every row.

**Fixed.** `getStocktakes` sends `page`/`limit` and unwraps `{ items }`; the customer and vendor
ledgers ask for 200 invoices and fold a truncated invoice list into the statement banner that already
warned about truncated payments. That banner matters more than it looks: the ledger derives its
opening balance by subtracting the rows it loaded from the party's stored balance, so a silently
truncated page is a wrong number presented as an exact one.

**The ratchet.** The audit document is now a two-way contract. `listWindowAudit.test.cjs` fails when
a row in the unbounded table stops being flagged — so fixing a site forces its row out — and when a
flagged file carries no verdict. Before P18 the table could only grow, which is how a document
becomes a place where problems go to be described instead of fixed.

**Recorded false positives.** `getChallans` pins `page=1&limit=200` in its domain and
`getPartyPayments` answers `{ items, total, truncated }`. The audit reads argument lists, not
requests, so it flags both; the bounded table now explains why that is the reader's tool being
blunt, not the code being wrong.

**Evidence.**

| Check | Result |
|---|---|
| `node admin-crm/scripts/list-window-audit.cjs` | 25 flagged screens, 7 ruled unbounded (was 26 / 10) |
| `tests/listWindowAudit.test.cjs` | 6 tests: every flagged file ruled, a fixed row must be removed, the stocktakes screen pages, the payment picker pages, window detection |
| `tests/partyLedgerPaging.test.cjs` | truncation banner now asserts both sources |
| Client suite | 674 tests pass |
| `client:typecheck`, `client:lint` | clean |

## P19 — Emphasis becomes two roles, and 498 hand-composed spreads disappear

**Item:** P-08. The roadmap's numbers (406 style bodies, 389 weight spreads) predated the dialog and
conformance phases; measuring the tree gave **498 hand-composed emphasis styles across 141 files**.

**The decision.** `Typography` gains `bodyStrong` and `captionStrong` — Inter 600, and deliberately the
same size and line height as `body`/`caption`. Emphasis that changes size is a second body role with a
new name, which is exactly the drift the item exists to remove.

**The sweep.** 473 bare `...Semibold` spreads became `...Typography.bodyStrong`; 24 became the body
pair; one caption pair became `captionStrong`. 95 files lost a now-unreferenced import, and
`commonStyles.fontWeight600` was deleted because it had become a second name for `bodySemibold` — the
conformance rule "one name per style body" caught it, which is the ratchet working as intended.

**What was not swept, and why.** 92 sites keep `...Semibold`: `{ ...Typography.h3, ...Semibold }` is a
heading at 600 rather than the role's 700, and that is a per-heading house decision, not an emphasis
pattern. They are counted, not replaced, and `typographyEmphasis.test.cjs` fails if the count grows or
if a `body`/`caption` emphasis ever comes back.

**A test had to change, and that is the interesting part.** `typographyScale.test.cjs` asserted
*exactly one* body role. The decision makes that false, so the test now asserts exactly two that differ
only in weight and tracking — the guarantee survives the change instead of being deleted with it.

**Evidence.**

| Check | Result |
|---|---|
| `tests/typographyEmphasis.test.cjs` (new) | 3 tests: no hand-composed body emphasis, residue ≤ 92, both roles exported |
| `tests/typographyScale.test.cjs` | two body roles that differ only in weight |
| Client suite | 676 tests, 103 test files |
| `client:typecheck`, `client:lint` | clean |

## P20 — The web build was broken, and nobody could have known

**Item:** P-02, its first blocker. Starting the Playwright harness meant producing a web export to drive,
and the export failed:

```
Unable to resolve module ../assets/fonts-web/Manrope_500.woff2
       from /workspace/wt/p1/admin-crm/constants/fontAssets.web.ts
```

`assets/fonts-web/` has never existed in this repository. The only font files are `assets/fonts/*.ttf`.
So `expo export -p web` — and therefore the web target, and therefore any browser-driven end-to-end
test — could not build. Nothing inside the app imports `fontAssets.web.ts` on the native path, and the
typecheck only needs the module to exist, so no existing gate could have noticed.

**Fixed the way the file intended.** The comment on `fontAssets.web.ts` says the woff2 faces are
"generated before each production web export" — and no generator existed, which is how the directory
went missing. `admin-crm/scripts/build-web-fonts.py` now converts the eight bundled `.ttf` faces to woff2
(fontTools), the results are committed, and `admin-crm/tests/webAssets.test.cjs` asserts that every
`require`d asset exists. `npx expo export -p web` prints `Exported: dist` and exits 0.

**Not done here.** The Playwright flow itself. The harness needs the UI's real selectors, which means
walking login → sale invoice → dispatch → payment → P&L in a browser and naming what each step sees.
That is the next session's work, and it now starts from a build that exists.

## P21 — A licence gate that installs what it reads, a release test with its own identity, four alerts closed

**Item:** the run at `06d18040` (2026-12-27), the first push to `main` after the P1–P20 stack landed.
`main` was green at `a508f905` on 2026-12-25 and has been red since. Five jobs failed for four
different reasons: two gates that cannot pass on a clean runner, one test that read the machine's git
identity, and four CodeQL alerts in a query filter, a documentation escaper and the render harness.
None of them broke a screen or an endpoint, which is why nobody noticed for two days.

**The licence inventory could never pass on a runner.** `scripts/third-party-licences.cjs` reads each
licence out of `node_modules/<dep>/package.json` and writes `not installed here` when the package is
absent — and the job that ran `--check` was the `docs` job, which installs nothing. The committed
document was generated where the tree existed, so the check disagreed with it on all 44 rows. A clean
`npm ci` of both trees makes the committed document current, which is the proof that the document was
right and the job was wrong. The check now runs in its own `licences` job, after installing both
trees; the alternative — teaching the generator to fall back to the lockfile — lost the licence for 25
of the 44 rows, so it would have reported something it had not read.

**The release-tag test read the machine's git identity.** `release()` spawns its own `git`, and the
test only gave an identity to the `git` it spawns itself, so `git tag -a` failed on a runner with no
`~/.gitconfig` and passed on every developer machine. `release()` now takes the environment it should
tag with, and the test passes the same `GIT_*` variables it commits with. Verified by running the
suite with `GIT_CONFIG_GLOBAL=/dev/null` and no home directory, which is the runner's situation.

**Four CodeQL alerts were open against a zero-tolerance gate.** `js/sql-injection` on the erasure
queue's status filter (the value was allow-listed, but what reached the query was the request's own
string), `js/incomplete-sanitization` on the documentation index's pipe escaping (a backslash in a
document's first paragraph was not escaped before the pipe was), and two on the render harness's
`textOf` (`&amp;` was decoded first, so `&amp;lt;` came out as a tag, and one tag-stripping pass left
a tag that the strip itself had uncovered). The queue now maps the status to a literal, the index
escapes backslashes first, and `textOf` strips to a fixed point and decodes every entity in one pass.

**Evidence.**

| Check | Result |
|---|---|
| `server/__tests__/releaseTag.test.js`, no home, no global git config | 7 tests pass (fails before the change) |
| `server/__tests__/erasureRequests.test.js` | 10 tests, including an unlisted `?status=` returning the whole queue |
| `admin-crm/tests/renderHarness.test.cjs` (new) | 4 tests: one decode, strip to a fixed point, the renderer's entities, rendered text |
| `node scripts/third-party-licences.cjs --check` after `npm ci` in both trees | current |
| `node scripts/docs-index.cjs --check` | current after the escaping change |

**Not done here.** The release tag itself. `Release tag closes the changelog` is red because no
`vX.Y.Z` tag has ever been cut, and the newest changelog entry predates this stack; that is a version
number and a moment, which belongs to the maintainer, not to a fix (`docs/RELEASES.md`).

---

## H — the consistency programme

**Goal.** The same fact was written down in more than one place, in more than one way: two total
calculators, three roundings of a paisa, a state list that disagreed with itself across the client,
a home state defaulted to Uttar Pradesh in nine places, a delete guard that read a failed count as
permission. This workstream made each fact have one home, and made the remaining drift a number a
command prints rather than a claim in a document.

`docs/CONSISTENCY_BASELINE.md` is the measurement before it started. `docs/CONSISTENCY.md` is
regenerated by `node scripts/consistency-report.js --write`, and
`server/__tests__/consistencyReport.test.js` fails when the committed page and the tree disagree.

### H1 — one money module, and three readers that rounded their own way

`server/utils/money.js` holds `toMinor` exactly as `ledgerService` defined it, plus `fromMinor`,
`sumMinor`, `mulMinor`, `splitTaxMinor` and a re-exported `roundMoney`. `gstReturnService`,
`netSalesReconciliation` and `ledgerReconciliationService` each keep their own non-finite rule and
delegate the rounding. The parity test fails against the old code by one paisa on six of nine edge
values, which is the drift the task exists to remove.

### H2 — the posting paths round the way everything else does now

Seven rounding expressions across four posting services call the shared module: two in bank
reconciliation, the GRN accrual, the opening-balance rupee alias, three in production posting. No
logic, account code or flag changed. The thirteen suites that pin these figures read 116 tests
before and 116 after.

### H3a — a totals engine that reproduces both calculators, wired to nothing

`calculateDocumentTotals` takes the lines, the supply type and a mode, and returns what either
calculator returns today: `'line'` reproduces the utility, `'document'` the invoice service.
Thirty-five tests hold it to both on six baskets in both supply types. `DOCUMENT_TOTALS_MODE`
defaults to `shadow`: the engine computes, the old number is what is written. Nothing imports it.

`docs/TOTALS_DESIGN.md` records what decides a total today — a dead utility, a demo-only function,
an inline third variant in the challan route, and a browser form whose number the server trusts —
and leaves **D-A** open.

### H4 — the supply type comes from the firm, not from a defaulted Uttar Pradesh

Three routes guessed: the buyer's GSTIN prefix `09` was read as though it were the seller's, and
when nothing was known the answer was Uttar Pradesh. A firm outside UP selling to a UP buyer was
charged CGST and SGST on an inter-state supply. `server/utils/supplyType.js` resolves both sides —
seller from the firm, buyer from GSTIN, then place of supply, then state — and returns intra, inter
or unknown *with the reason*. An unknown supply is charged as before unless `SUPPLY_TYPE_STRICT` is
on, which charges IGST and cannot under-collect.

A second commit closed `js/polynomial-redos` on the dashed state form: the parse is slices behind an
anchored two-character test, input bounded to 120 characters, with five thousand separators fed
through it in a test.

### H5a — every route accepts `from`, `to` and `search`, and keeps the names it had

`readSearch` is one reader for three parameter families. Routes that called their parameter
`q`, `query`, `term` or `searchText` still accept it; seven route files now go through the reader.

### H5b — a scanner for verbs, envelopes and status words, with the debt written down

`apiConventions.test.js` holds three absolute rules and three ratchets. The absolute rule: every
`authorize()` name is `resource:action`, 119 names, 0 exceptions. The ratchets record what exists
today in `apiConventionsBaseline.json` — routes off the proposed verb, bare list responses, status
words — and fail both when a new deviation appears and when one disappears without being
re-recorded. **D-E** (envelopes) and **D-C** (vocabulary) stay open.

### H6a — one generated state list, and one money format on the ageing page

The client kept 37 state codes in two hand-written copies against the server's 40. Not cosmetic:
`25` Daman and Diu and `99` Centre Jurisdiction were absent, `26` was one merged entity on the
client and two codes on the server, and `01` was "Jammu & Kashmir" against "Jammu and Kashmir".
`admin-crm/scripts/sync-indian-states.js` writes `admin-crm/constants/indianStates.ts` from
`server/constants/indianStates.js` and resolves typed aliases *by asking the server* rather than
copying its table.

Uttar Pradesh was the client's default in nine places, including a **saved** `stateOfSupply`. It is
one exported `HOME_STATE` plus `isIntraStateSupply(state, homeState)` now. The ageing page, which
printed three different ways after `Math.round`, prints one way.

### H7a — party deletes fail closed, one escapeRegex, one lookup that carries the firm

`escapeRegex` had nine definitions, eight of them copies; the eight import the shared helper and a
scan fails on a ninth.

`countLegacyDebitNotes` answered `0` when the collection could not be read — and the delete handlers
read a zero as permission. It throws `ReferenceCountUnavailable` now, so a failed count refuses the
delete.

Of the four raw pipeline sites, two were already firm-scoped (`partyLedgerPipeline`, both
`inventoryReconciliation` unions) and are now *proved* scoped by tests. The analytics product
`$lookup` was not: `localField`/`foreignField` runs outside the tenant plugin and `Product` carries a
`firmId`. It is the pipeline form, matching id and firm.

### H8 — staging parity, measured

Nineteen environment keys separate production from staging: sixteen credentials staging must not
hold, and three — `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL_DAYS`, `WORKER_POLL_MS` — that are parity
only because production declares the code's own defaults. The blueprint test now asserts that
equality and names the key when it stops being true. **D-F answered: leave `render.yaml` alone.**
`docs/STAGING_PARITY.md` records the rest, including the one deploy step staging skips.

`engines` declared `npm >=11 <12`, which excluded the npm that ships with Node 24.22 while the whole
gate set passed on it. It is `>=11 <13`, and a test holds the image major, every CI job's major and
the declared range together.

The note and the baseline had drifted while nothing read the note: it said 15 bare lists against
its own table's 13, and 28 responses opening with `{ items` against today's 31. Both are corrected,
and `apiConventions.test.js` now reads `docs/API_CONVENTIONS.md` and fails when any of its seven
counts (route files, both envelope counts, verb debt, bare-response files, vocabulary, enumerations)
stops matching what the scanner measured.

### Decisions

| Decision | Question | State |
|---|---|---|
| D-A | which mode the totals engine runs in | open — `docs/TOTALS_DESIGN.md`; blocks H3b |
| D-B / D-D | which fact decides the buyer's state | open — `docs/SUPPLY_TYPE.md`; one function, one line |
| D-C | the status vocabulary, before any rename | open — `docs/STATUS_VOCABULARY.md`; blocks H6b |
| D-E | the response envelopes and verbs | open — `docs/API_CONVENTIONS.md` |
| D-F | whether staging declares the three behaviour keys | answered: it does not; the equality is tested |

### What is still inconsistent, on purpose

| Thing | Why it stays |
|---|---|
| The totals engine is not wired | D-A is the owner's; shadow mode already computes the answer beside the old one |
| Status words are still many | D-C is the owner's; the vocabulary is recorded, not invented |
| 8 routes are off the proposed verb, 13 lists return a bare array | D-E is the owner's; the ratchet holds them at today's count |
| The supply-state order is GSTIN → place of supply → state | D-B/D-D; it is one line and its tests, once somebody decides |

## I — route triage: the landing screen stops reading the masters

Roadmap item 8 asks for all 269 unconsumed routes to be triaged. The triage starts where the
biggest read was, not at the top of the alphabetical list: `GET /api/dashboard/stats` was already
called, `GET /api/dashboard/activities` has a client method, and `GET /api/dashboard/summary` was
the one route in that router with no caller — while `app/index.tsx` read ten unbounded collections
to compute what it answers.

The screen now asks the server. `GET /api/dashboard/summary` returns the five counts
(contacts, customers, vendors, products, challans), the party balances as one `$sum` over
`regularBalance + cashBalance`, and at most 20 rows at or below reorder level, already sorted.
Each block is answered only for a caller holding the permission the screen gated it with, and a
hidden block is `null`, not `0`, so the client can tell "nothing to show" from "not yours to see".

What the screen still reads is the two invoice books and the credit notes, because the revenue KPI
and the twelve-month chart are computed from them. That is the next aggregate, not a cap: capping
an invoice list a screen sums returns a smaller, correct-looking, wrong number.

| | Before | After |
|---|---|---|
| Collections the landing screen reads whole | 10 | 5 (`/dashboard/summary` answers 6 of the 10) |
| `find()` calls in `routes/analytics/dashboard.js` | 2 | 3, each with an explicit `limit` |
| Dashboard routes with no client caller | 1 | 0 (`docs/API_ROUTE_COVERAGE.md`: `dashboard` 3/3 reached) |
| Client test that pinned the client-side sum | `dashboardDrilldowns` | now asserts the server sums the same two fields and that neither side reads `pakkaBalance` |

## J — the first end-to-end flow, and the two defects it found before it asserted anything

P-02 was recorded as "blocked on nothing". It was blocked on a driver decision, and the
decision was Playwright: the export ships a DOM, and Playwright addresses that DOM's accessible
names, while Maestro's web support does not. The flows are text and `aria-label` assertions
against `admin-crm/dist`, so a font rebuild cannot flip them.

Standing the runtime up was the work. A real `mongod`, `npm run seed:demo`, `bootstrap:admin`,
an Expo web export and a static server are enough to sign in — and signing in found two things
that every static gate in this repository had passed.

| | Before | After |
|---|---|---|
| Seeded firm's dashboard | 53 invoices, `₹0` revenue, `₹0` receivables | `₹4,73,892` revenue, `₹5,75,368.55` receivables |
| Cause | the demo dataset wrote invoices without `isFinalized` and never applied the balances they imply; `adjustPartyBalance` is the only writer of `regularBalance`/`cashBalance` and the seed never called it | the seed calls the same function the posting services call, and finalizes what it writes |
| First paint after the seed fix | revenue `₹0`, receivables `₹5,75,368.55` | both correct on the first paint |
| Cause | both dashboard queries were keyed by a literal, and their loaders read `can*` permissions that arrive after the first render; a retained query only re-runs when its key moves, so the empty answer was kept for the session | `utils/dashboardQueryKeys.ts` puts the permission status in the key, so the arriving answer starts a new question |

The second one is the reason the flow exists. A test that asserted "the tile is visible" passed
through it; the flow reads the tile's `aria-label` and requires a number greater than zero.

The demo dataset still writes no journals, so P&L and trial balance read zero on demo data. That
is a property of the fixture, not of the books, and it is stated in `e2e/README.md` rather than
papered over: the flow that would assert a profit figure needs an invoice created through the UI,
which posts through `documentPostingService` on the way.

| | Value |
|---|---|
| Flows | 2 (`e2e/tests/01-dashboard.spec.ts`, `02-sales-invoices.spec.ts`) |
| Runtime | Playwright 1.49.1, Chromium, `e2e/scripts/serve-export.cjs` on `127.0.0.1:12001` |
| CI | `e2e` job in `quality.yml`: `mongo:7` service, `seed-e2e.js`, API health gate, export server, trace upload on failure |
| Server suite | 463 suites / 3,235 tests, green |
| Client suite | 107 files, green |

## K — one endpoint that both lists and totals, moved in one piece

`GET /api/sample-conversions` returned every sample record the firm had ever recorded and reduced
that array into four numbers. The screen drew the array inside a `ScrollView`, so the list grew with
the firm's sample history and so did the four numbers' denominator.

Paging it alone would have been the wrong half of the fix. The conversion rate is
`converted / total`, so a page of two rows would have reported "1 of 2 converted" while the real
answer was "25 of 80" — a correct-looking number that changes as the reader scrolls. Both halves
moved together:

| | Before | After |
|---|---|---|
| The list | `find(filter).sort({ givenDate: -1 })` | `readListWindow` (default 50, max 200), `sort({ givenDate: -1, _id: -1 })`, `skip`, `limit` |
| The summary | `records.reduce(...)` over whatever was read | one `$group` over the same filter, in the same `Promise.all` |
| The rate's denominator | `records.length` | `total`, which the route now sends |
| `headline()` | "1 of 2 converted" on a page of two | "25 of 80 converted", whatever page is drawn |
| `X-Total-Count` | absent | the true count |
| `unbounded Model.find` pin | 155 of 261 | 154 of 261 |

Verified against a real `mongod`, not only a mock: 80 records for the firm under test and 10 for a
second firm — the tenant plugin scoped both the `find` and the `aggregate`, so `total` read 80 and
`totalSamplesGiven` 160 rather than 90/180. `?page=1&limit=2` drew two rows and still reported
31.3% of 80; `?page=2&limit=50` drew 30 with `hasMore: false`; `?status=converted` reported 25 at
100%; `?limit=0` answered `400 INVALID_PAGINATION`.

`__tests__/sampleConversionsWindow.test.js` holds the shape with the model mocked (7 tests), and
`tests/sampleConversions.test.cjs` holds the denominator rule on the client, where a second test
now fails if the rate is ever computed from `records.length`.

What is left in item 7 is unchanged in kind and smaller in count: 154 unbounded `find` calls, two
of them totals reads on hot collections (`routes/finance/payments.js`, `routes/sales/salesFlex.js`,
both already paged with `eachPage` and marked `totals-ok`), and six sites in
`docs/LIST_WINDOW_AUDIT.md` that still ask for every row.

## L — the dashboard stops downloading the invoice book

The landing screen asked for both invoice books by name — `getSaleInvoices('', 'all')`,
`getPurchaseInvoices('', 'all')` — plus every credit note, and reduced all three in the browser.
Three customer-facing figures came out of it: the revenue tile, the twelve monthly bars, and a
stock-value estimate that had already been retired from one tile. On a firm with two years of
trade the first paint carried thousands of documents, each with its line items, to draw one tile,
twelve bars and one estimate.

The fix is one endpoint, `GET /api/dashboard/financials?range=&fy=`, because the three answers
belong to the same question and splitting them would have made three round trips out of one.

| | Before | After |
|---|---|---|
| Revenue | `getFinalizedSalesRevenue(periodSales) - notes + notes`, client-side | `$group` over `{type:'sale', isFinalized}` in the period, less customer credit notes, plus customer debit notes, in one `Promise.all` |
| Monthly bars | `getMonthlySalesByFinancialYear(sales, startYear)` over the book | `$group` by `$dateToString('%m', {timezone:'Asia/Kolkata'})`, mapped April-first |
| Stock-value estimate | `Math.max(0, purchaseSum - getFinalizedSalesCostEstimate(sales, purchs))` in the screen | the same rule over `_id`-cursor pages, both passes in the service |
| Chart years | derived on the client from every finalized sale's local `getMonth()` | `$group` by `$dateToString('%Y-%m')`, current year always offered |
| Period bounds | `new Date(year, month, 1)` — the browser's local month | `utils/istDate` month bounds, IST |
| Reads on the screen | 3 unbounded (`sales`, `purchases`, `creditNotes`) | 0 |
| Client modules | `dashboardFinancials.ts`, `dashboardFinancialSummary.ts`, `dashboardCostEstimate.ts`, `dashboardValuation.ts` | deleted, with their four tests |

The estimate is the one that could not become an aggregate: it prices every sale line at the most
recent purchase rate on or before the sale, an as-of join on `(date, createdAt)` per product.
`$lookup` per sale line would express it and be far harder to keep equal to the rule, so the
reduction stayed in JS over cursor pages — peak memory is one page of 500 documents, not the book.

**Parity, not confidence.** The rules were frozen before deletion: the fixture
(`__tests__/fixtures/dashboardFinancials.fixture.js`) holds a finalized sale, an unfinalized one,
`baseAmount` present and absent, a null `date` with a `createdAt` fallback, an earlier financial
year, items whose `qty` does and does not equal `boxes * packing`, a product bought after the sale
it would have to price, a product never bought, and every credit/debit-note variant. The expected
numbers in `__tests__/dashboardFinancialsParity.test.js` were produced by running the four retired
client helpers over that fixture — 940 / 550 / 1840 revenue by period, `[0,0,0,0,0,0,350,500,1000,0,0,0]`
for FY 2026-27, 2315 purchase value, 970 sold cost, 1345 net. The server answers all of them, and
a second firm's documents change nothing (the tenant plugin scopes the aggregate and the paged
`find`).

The first run caught a real defect: `monthStartIST` took a 0-based month while its callers passed
1-12, so "this quarter" started on 1 November and dropped October. `1840` came back as `1490`. The
fixture had a document in each month of the quarter, which is why it was visible at all.

**The boundary moved on purpose.** The retired rule used the browser's local month. For an operator
whose browser ran in UTC, an invoice at 00:30 IST on the 1st landed in the previous month. Period
bounds are now IST calendar months, and a test pins the 00:30 case.

Also in this pass, the incoming-QC raw-material picker stopped reading the whole material master to
fill one `SearchableSelect` — it asks for a 50-row page and sends the typed name as `search`.

Two gates noticed the change before the tests did: `queryInputScan` counted a `Number(req.query.fy)`
as a hand parse (now `readInt`), and the client's route-coverage document was rebuilt with the new
operation. The full server suite is 466 suites / 3,258 tests, green once `mongodb-memory-server` is
given the unpacked binary; the client suite is 682 tests, green.

**Checked against the shipped artefact.** The fixture proves the rules; it does not prove the
wiring. On the seeded demo firm the endpoint answered `473892` for December, which an independent
pass over the 53 finalized sales reproduced, and the twelve-month series matched element for
element. A probe credit note of 500 moved revenue to `473392` and left the chart untouched — the
asymmetry above, seen on real data. A probe purchase pointed at a sold product gave
`salesCostEstimate` 672 pieces × 100 = `67200`, clamped `netPurchaseCostEstimate` to zero, and
contributed nothing until its line carried the model's `productId` rather than `product`, which is
the join failing closed. Both probe documents were then deleted and the figures returned to their
baseline. The three Playwright flows pass against the web export, `01-dashboard` among them; the
period switch reads 2,10,676 for "last month" and 8,93,664 for "this quarter", the October to
December sum of the same series.

## M — two registers that counted a page, and the ratchet that noticed

The dashboard's invoice book was the largest read in the tree, but it was not the one that lied.
`GET /api/doctors/:id/calls` answered a doctor's whole visit history, the MR workspace read all of
it and drew "Calls: 200" from `visits.length` — a number that meant "we stopped at 200" and would
have kept meaning that as the history grew. The screen now reads 50 visits at a time with a "Load
more" that says "142 of 387", and the totals (calls, orders, value, last call) come from one
`$group` over the whole history, so the tiles hold still while the list pages.

The five manufacturing registers were the other half. Four of them were capped at 100 rows in the
wrong place: `Recall.find(filter)` had no `limit()` at all and answered a recall register that only
grows, while stability, supplier qualification and quality specifications each capped at 100 and
silently dropped the rest — no count, no "more", nothing a reader could see. All four now go through
`readListWindow`/`sendList`: an unpaged caller still receives the array it always did (capped where
it was capped), and a paged one receives the page, the `total` and `X-Total-Count`. The compliance
screen asks for 50 rows of each register, prints the register's own count on its card, and the
detail modal says "Newest 50 of 412 records" rather than implying the register ends at 50.

**Four gates read the shape of the change.** `queryBoundsRatchet` failed first, in the direction
that is easy to miss: the count fell from 154 to 153 because the recalls read is now windowed, and
a paydown that is not written into the constant is a paydown that comes back. The bare-list
baseline had recorded `stabilityStudies` and `vendorQualifications` at one bare response each; both
now answer through `sendList`, so the entries were removed (`docs/CONSISTENCY.md` 15 → 13).
`docs/PERFORMANCE_QUERY_INVENTORY.md` regenerated at 108 with `limit()` — I had first written the
page and the count into one `Promise.all`, which hides the `find` from a scanner that looks for
`await Model.find(`, so the two statements are sequential and visible instead. The OpenAPI summary
for the calls route was the fifth thing to move: only the line directly above a `router.<verb>` is
read, and a two-paragraph comment above it put "was promised last time without leaving the record"
into the spec.

The counts now: 153 of 261 `find` calls have no `limit()`, two of them on hot collections and both
totals reads — the party-balance reconciliation and the MR commission ledger, where a cap would
return a smaller, correct-looking, wrong number. The list-window audit is 24 sites and 3 unbounded:
the dashboard's campaign and expiry registers and `getUsers()` in RBAC and Sales CRM. Full server
suite 466 suites / 3,264 tests, green; client suite 682, green; `eslint` clean.

## N — the two expiry registers, and a cap that is not a lie

The expiry card on the dashboard read every finished-goods batch the firm had ever made
(`InventoryEntry.find({ qtyBoxes: { $gt: 0 } })`, no `limit`, filtered in JS) and then counted the
result twice to fill `expiredCount` and `expiringSoonCount`. Those two numbers were the page — there
was no page, so they were true, and they would have stayed true only as long as nobody capped the
read. It now `$group`s the two counts over the collection and returns the 200 soonest-expiring
batches beside them, and the card prints "Newest 200 of N batches with a date inside the window"
when the register is larger than the page.

The raw-material register had the mirror-image defect: `GET /raw-materials/expiry-alerts` answered a
bare array of every batch expiring within 90 days, unbounded, and two surfaces read it. It now goes
through `readListWindow`/`sendList` like the manufacturing registers — 500 by default, `X-Total-Count`
on every answer, an envelope when a page is asked for — so the unpaged callers keep the array they
already handle while the number it was cut from stops being invisible.

**A cap is only honest if it is stated.** `getUsers()` was on the list as the last unbounded read,
and reading it again it is not one: `GET /auth/users` caps at `MAX_USERS_PER_FIRM` (1,000) before it
answers, which makes a firm's staff a licence-seat master with a ceiling rather than a register that
grows with every transaction. Paging it would also break the two consumers that need the whole list —
the CRM picker and the MR hierarchy tree. So the audit rules it bounded, names the cap, and says what
would change the answer: page it when a firm's seat count makes 1,000 a real number, and add `search`
then.

What is left in `docs/LIST_WINDOW_AUDIT.md` is one read, the dashboard's marketing tab, and it needs
a decision rather than an edit: the tab is gated on `campaign:view`, the totals endpoint
(`GET /campaigns/analytics`, a `$group` over every campaign) requires `campaign:analytics`, so
switching the source changes who sees the tab. The tiles cannot simply read a page — the tab sums
budget, spend, leads and revenue over the array it is given.

The counts: 151 of 261 `find` calls without `limit()` (down from 153), the same two hot-collection
totals reads, and one list-window site. Full server suite 467 suites / 3,270 tests green; client suite
682 green; `eslint` clean; `docs/openapi.json`, `docs/CONSISTENCY.md`, the query inventory and the
README counts regenerated in the same commit.

## O — a receipt, and the three screens it has to move

The roadmap's item 5 said the chain stopped at the invoice. It now stops one document later:
`e2e/tests/04-receipt-and-books.spec.ts` signs in, records a ₹100 receipt from the Payments screen,
and holds three separate readers to the same number.

The payment list is the easy one — the new row is the newest, and the screen's `TOTAL RECEIVED`
tile moves by exactly 100. The dashboard is the interesting one: `COLLECTIONS` must rise by 100 and
`RECEIVABLES` must fall by the same 100, which cannot both happen unless the mutation invalidated
the retained query. That is the same class of failure as the original `₹0` revenue — a tile reading
a cached answer after the thing it counts has changed — and a test that only checked the payment
list would have missed it. The third reader is the trial balance: total debit and total credit each
rise by 100 and still agree, which is what proves the receipt posted a balanced journal
(`Dr Cash in hand / Cr Sundry debtors`) rather than only writing a row.

Every assertion is a delta measured in the same session, so reseeding the fixture moves the
baseline and not the expectation.

Two things the flow will not assert, both recorded rather than worked around. The P&L: the seeded
invoices are written straight into the database and post nothing, so trial balance and P&L start at
zero, and a profit figure would be asserted against zero. And the invoice's own journal: **Create
invoice** on a finalized challan saves a *draft*, and only `finalizeSaleInvoice` posts — so the
sale half needs a flow that opens the row menu, picks `Finalize invoice`, and then reads revenue off
the P&L. That is the next slice, not a defect: a draft is a reviewable document, and auto-finalizing
on create would post a journal for every mis-click.

The environment earned its keep in the writing: the rupee glyph in a regex did not match the glyph
the page paints, and `₹0` has no decimals, so the totals are parsed with `\D*([\d,]+(?:\.\d{1,2})?)`.
`PLAYWRIGHT_BROWSERS_PATH=/workspace/.qa/pw` is what a reaped `/home/openhands/.cache` needs.

All four flows pass against the current export: 4 passed (34.8s).

## P — the invoice book was hiding the invoices the app had just written

Writing flow 04 turned up something a unit test could not: after a quick sale, the Sales invoices
screen showed `50 of 53 results` while the database held **55** sale invoices. The two missing ones
were the drafts the previous flows had created, and the reason was one line:

```ts
const modeFilter = 'regular';
```

The list asked the server for `mode=regular`. An invoice raised from a challan inherits the
challan's mode, and a quick sale is `pakka`, so **every invoice the application itself produces was
absent from the screen that lists invoices**. The row is also the only route to the detail dialog,
and the dialog owns the one *Finalize invoice* control — so a challan-created invoice could not be
finalized, printed, shared or paid from the app at all. It posts nothing until it is finalized,
which is why the ledger looked like it had simply stopped at the challan: nothing had ever reached
the finalize step. The dashboard's sales tile read 53 because it sums the same list.

The fix is the filter the endpoint already supported: the screen now starts at `All types` and
offers Regular, Pakka, Cash and Non-GST beside the financial-year chip, remembering the choice in
`useListState` like every other list filter. `admin-crm/tests/invoiceTypeFilter.test.cjs` holds the
default and the option list, and the reason is written above the assertion so nobody re-pins it to
one mode as an optimisation.

Flow 03 now carries the chain to its end, which is what makes the fix provable: after *Create
invoice* it opens the invoice book, asserts the invoice is there as a `DRAFT`, finalizes it from the
dialog, waits for the row to read `FINALIZED`, and only then reads the P&L — income must rise, by
no more than the invoice's gross (revenue books net of GST), and the `Sales - goods` account has to
appear. Flow 02 stopped asserting "every row is finalized" — that was true only while the book was
filtered — and asserts what actually matters instead: the type chip reads `All types`, and every row
carries one of `FINALIZED`, `DRAFT` or `CANCELLED`.

Four flows, green twice: 4 passed (40.7s) on a fresh seed and (40.3s) on the database the first run
left behind, which is the state an operator's machine is in.

## Q — the purchase path, where the destination was never a warehouse

Every flow so far wrote sales. Purchasing had no flow, and the reason turned out to be that it
could not finish: a bill created in the app was a draft that could never be finalized.

The form's destination field offers a **manufacturing unit** — that is what a purchase bill
is filed against in this business — and the payload put that unit's `_id` in `warehouseId`.
Finalization resolves `warehouseId` to a warehouse, found a unit, and answered
`404 WAREHOUSE_NOT_FOUND: Receiving warehouse not found`. Nothing reached stock or the ledger,
and the message named neither the bill nor the fix.

The seeded dataset could not show this because it had no unit, no vendor and no raw material:
the picker was empty, so the form could not be filled at all. `services/demoDataset.js` now
seeds two vendors, four raw materials (`DEMO-RM-001..004`) and one manufacturing unit with its
production house, and the reset removes them in the same order it creates them.
`services/manufacturingUnitSetupService.js` creates that pair in a transaction, so the seed
writes the two documents directly — a seed cannot borrow the request path it is meant to test.

The fix has two halves, and both are needed:

- `utils/purchaseDestination.ts` resolves the picker's choice. A unit becomes its production
  house (`warehouse.manufacturingUnitId === unit._id`), a warehouse stays itself, and a unit
  with no production house is refused at save with a sentence that names the unit and where to
  add one — rather than a draft that dies later with "warehouse not found".
- `resolvePurchaseWarehouse` falls back to the same production house when `warehouseId` names
  a unit. That is not a convenience: every bill already written by the app is in that state,
  and the repair is what makes them finalizable instead of permanently stuck.

`__tests__/invoicePosting.test.js` holds both cases (a unit id finalizes into its production
house and lands the stock there; a unit without one answers `WAREHOUSE_NOT_FOUND` naming it),
and `admin-crm/tests/purchaseDestination.test.cjs` holds the four resolutions.

Flow 05 is the proof that the two halves meet: it signs in, records a bill from the Purchasing
screen against the seeded vendor and material, watches the row arrive as a `DRAFT`, finalizes
it from the detail dialog, and asserts the trial balance rose by exactly the row's amount on
both sides. Five flows, green twice: 5 passed (54.1s) on a fresh seed and (53.7s) on the
database the first run left behind.

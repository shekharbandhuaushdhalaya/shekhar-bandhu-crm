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

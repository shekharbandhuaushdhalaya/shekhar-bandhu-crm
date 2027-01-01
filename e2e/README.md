# End-to-end flows

Playwright drives the Expo **web export** against a real API and a real database. This is the
only suite in the repository that asks the shipped artefact what it shows: every other gate
reads source.

It exists because the dashboard once painted `₹0` revenue beside `₹5,75,368.55` of
receivables, on the first paint, for the whole session. The cause was a retained query keyed
by a literal: it read `invoice:view` before the permission answer arrived, cached the empty
invoice book, and never asked again. `tests/dashboardQueryKeys.test.cjs` now pins the key; the
flow below is what would have caught the symptom.

## What runs

| File | Asserts |
| --- | --- |
| `tests/01-dashboard.spec.ts` | Sign-in lands on the dashboard and the Sales revenue, Receivables and Collections tiles read numbers greater than zero. |
| `tests/02-sales-invoices.spec.ts` | The Sales invoice list pages (`n of n results`), the type chip reads `All types` (the book is the whole book, not one invoice mode), every row carries a document status, and amounts render with the rupee sign and two decimals. |
| `tests/03-quick-sale.spec.ts` | A quick sale from the Sales workspace creates a draft challan, the challan appears in the Challans tab without a reload, **Finalize** posts it (stock and ledger in one transaction), **Create Invoice** turns it into `INV-…`, that invoice is in the invoice book as a `DRAFT`, and **Finalize invoice** on it makes the row `FINALIZED` and books revenue — the P&L's income rises by no more than the gross, net of tax, and the `Sales - goods` account appears. |
| `tests/04-receipt-and-books.spec.ts` | A receipt of ₹100 recorded from the Payments screen appears as the newest row, moves the Payments total by exactly 100, moves the dashboard's Collections and Receivables tiles by 100 each way, and is in the trial balance: total debit and total credit both rise by 100 and still agree. |
| `tests/05-purchase-bill.spec.ts` | A purchase bill recorded from the Purchasing screen (supplier, manufacturing unit, raw material, quantity and rate) appears as a `DRAFT` row, **Finalize invoice** posts it, and the trial balance rises by exactly the row's amount on both sides. This is the flow that would have caught the destination bug: the form sent the unit's id where a warehouse id belongs, so every bill it wrote failed finalization with `WAREHOUSE_NOT_FOUND`. |

Reaching a screen mid-flow is always a click, never `page.goto`: the web build keeps the
access token in memory, so a hard load lands on the sign-in form. That is real behaviour, not
a test limitation — an operator who pastes a URL sees the same thing.

## Running it locally

```bash
# 1. a loopback database, as a single-node replica set (see below)
mongod --dbpath /workspace/.qa/data --port 27017 --replSet rs0 --fork --logpath /workspace/.qa/mongod.log
mongosh --quiet --eval 'rs.initiate({_id: "rs0", members: [{_id: 0, host: "127.0.0.1:27017"}]})'

# 2. seed the demo firm and a known E2E user (refuses anything but loopback)
cd server && MONGODB_URI=mongodb://127.0.0.1:27017/sb_crm_e2e node scripts/seed-e2e.js

# 3. the API, with the export's origin allowed
cd server && NODE_ENV=development PORT=5000 \
  ALLOWED_ORIGINS=http://127.0.0.1:12001,http://localhost:12001 node server.js

# 4. the export
cd admin-crm && npm run build
node e2e/scripts/serve-export.cjs 12001

# 5. the flows
cd e2e && npm ci && npx playwright install chromium && npx playwright test
```

`npm run e2e` from the repository root is `node e2e/scripts/run-local.cjs`: it runs steps 2–5 as
one command — it seeds, starts the API and the export server on ports it owns (5000 and 12001),
runs the flows and kills both. It refuses to start if either port is busy, so stop your dev API
first, and it says which piece of the environment is missing rather than letting five flows fail
on `ERR_CONNECTION_REFUSED`. It also refuses to start when Playwright cannot launch chromium, so a
reaped browser cache names the one command that fixes it instead of failing five flows.

The seed replaces the demo dataset (`--force`) on every run. The flows read *this* month — the
dashboard's revenue tile and the sales list both open on it — so a dataset left over from an
earlier month made the gate depend on the calendar. The generator fills the month it is seeded in,
and `server/__tests__/demoDataset.test.js` holds that on the first of a month. Pass `--no-seed` to
reuse the database as it is (and accept that its dates are as old as they are), and a spec path to
run one flow (`npm run e2e -- tests/03-quick-sale.spec.ts`).

Running step 5 on its own (`cd e2e && npx playwright test`) is still how CI does it, with steps
1–4 started by the workflow.

The mongod must be a replica set even though it is one node. Finalizing a challan posts the
stock movement, the ledger entry and the invoice link inside one transaction, and a standalone
mongod refuses transaction numbers with `Transaction numbers are only allowed on a replica set
member or mongos` — the dispatch answers `500` and the flow stops at the step that matters.
`run-local.cjs` checks `hello.setName` before it starts anything and says so rather than letting
the flow fail three minutes later. CI's `mongo:7` service carries `--replSet rs0` and initiates
the set in its own step.

The API base the export talks to comes from `location.origin` (`admin-crm/utils/api/core.ts`):
served on `127.0.0.1:12001` it calls `http://localhost:5000/api`, which is why `ALLOWED_ORIGINS`
must name the export's origin and not the API's.

## What it does not cover yet

- **The seeded invoices.** They are written straight into the database and post nothing, so P&L
  and trial balance start at zero on a fresh fixture — a property of the demo dataset, not a bug in
  the books. That is why flow 03 measures revenue as a delta across the invoice it finalizes, and
  flow 04 measures the trial balance the same way.
- **Expense and purchase posting.** The chain is covered on the sales side. A purchase invoice's
  finalize, a payment run and a credit note each post through their own service and none is driven
  by a flow yet.
- **The GST returns, ageing and reconciliation tabs.** They read the same ledger and are not
  asserted.

## In CI

`.github/workflows/quality.yml` job `e2e` starts a `mongo:7` service, seeds, starts the API and
the export server, runs the flows, and uploads `e2e/test-results` plus both server logs when a
flow fails.

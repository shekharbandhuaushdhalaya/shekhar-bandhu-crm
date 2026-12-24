# Automation rules

Five rules can raise work on their own. Each one is created **disabled**, runs once a day at
02:30 server time for every firm that has it switched on, and raises its items through the
queue (`automation.run`) so a slow rule cannot hold the scheduler and a failing one is
retried.

Every rule asks under a policy: a request that lands in an approval queue with no policy
behind it has nobody to approve it. The exception is licence renewal, which creates a task
rather than a request.

The screen at **Automation** shows each rule's switch, its settings, what it raises, and
the prerequisites below. The copy comes from the rule module itself
(`server/services/rules/*.js`), not from the screen, so the two cannot drift.

## What the prerequisites are, and what they are not

The prerequisites are **declared, not computed**. Checking them would mean a query per rule
on every load of the screen — a lot with no expiry date, an invoice with no due date, an
active policy — and a green tick that is wrong is worse than a sentence a person can judge
for themselves. They are statements of what the rule reads and what it assumes, written
next to the code that does the reading.

Each rule module exports `RAISES`, `WHEN_IT_RUNS` and `PREREQUISITES`; the registry passes
them through `listRules()` and `updateRule()`.

## The five rules

### Lots nearing expiry — `expiry_watch`

**Raises** a stock disposal request. **Subject type** `stock_disposal`.

Reads every lot inside the warning window, sums quantity from the stock entries, and
raises one disposal request per lot so an expiring batch has an owner.

| Assumes | Breaks without it |
| --- | --- |
| Lot expiry dates entered on every stock entry | A lot with no expiry date is invisible to the rule. |
| Quantities kept on the stock entries | The rule sums the lots; an aggregate stock field is not read. |
| An active policy for stock disposal | A request with no policy has nobody to approve it. |
| A warning window the firm can act in | Too narrow, and the lot is already expired when it appears. |

Settings: warning window in days (default 90), included quality statuses (default
`approved`), minimum quantity (default 1).

### Overdue customer invoices — `dunning`

**Raises** a collection request. **Subject type** `dunning`.

Reads finalized sale invoices past the grace period and raises one request per invoice, in
the same ageing bands the ageing report uses, so a conversation about a customer and a
report about a customer describe the same thing.

| Assumes | Breaks without it |
| --- | --- |
| Due dates on finalized sale invoices | The due date is what the rule measures lateness from. |
| Customer credit terms that set those due dates | A term nobody recorded produces an invoice the rule cannot read. |
| An active policy for collection requests | A request with no policy has nobody to approve it. |
| A grace period that matches how the firm collects | A short grace period asks for a call before anyone would have chased. |

Settings: grace days (default 15), minimum balance (default ₹1,000).

### Stock below its reorder point — `reorder`

**Raises** a purchase request. **Subject type** `reorder`.

Reads approved stock, compares it with each item's own reorder point, and raises one
request per item at or below it, with the shortfall and a suggested order quantity.

| Assumes | Breaks without it |
| --- | --- |
| A reorder point on every material and product | An item with no reorder point is never at or below it. |
| Stock entered as lots with a quality status | The rule adds up approved lots; an aggregate stock field is not read. |
| An active policy for purchase requests | A request with no policy has nobody to approve it. |

Settings: order up to a multiple of the minimum (default 2).

### Drug licences nearing expiry — `licence_renewal`

**Raises** a licence renewal task. **Subject type** `drug_licence`.

Reads drug licences inside the reminder windows and raises one task per licence per
window, due on the expiry date. Idempotent by (licence, window). An expired licence gets
one task, ever, and it stays open until somebody renews.

| Assumes | Breaks without it |
| --- | --- |
| Every drug licence recorded with its expiry date | A licence that was never entered cannot lapse loudly. |
| Someone who owns renewal tasks | The task is created unassigned, so it lands in the general list. |
| Reminder windows the paperwork can meet | Three months out is enough time to file; two weeks is not. |

Settings: reminder windows in days (default 90, 60, 30), urgent inside this many days
(default 7).

This rule is the one that raises tasks, not requests, so it names no policy.

### Vendor bills coming due — `payment_run`

**Raises** a payment request. **Subject type** `payment_run`.

Reads finalized purchase invoices falling due inside the horizon and raises one request
per vendor — a payment run is one instruction to the bank, not twenty questions — with the
bills and totals attached.

| Assumes | Breaks without it |
| --- | --- |
| Vendor bills entered with their due dates | A bill with no due date is outside every horizon. |
| Vendor bank details recorded | A payment request the firm cannot pay is a question with no answer. |
| An active policy for payment requests | A request with no policy has nobody to approve it. |
| Payment runs switched on for the deployment | The rule raises the request; `PAYMENT_RUN_ENABLED` is what lets it be paid. |

Settings: horizon in days (default 7), minimum run amount (default 0).

## Running one by hand

`POST /api/automation/rules/:type/run` runs a rule even when it is switched off, because an
owner checking the effect before enabling it is the point. `?dryRun=1` answers the same
question and writes nothing — and does not move `lastRunAt`, so the console never reports a
run that did not happen.

# Phase 3 read back

Ten weeks of work, read against the code rather than against the plans. What follows is what the
code actually does, then what is still thin, then what was fixed in this pass and what was left.

## What exists

Nine decision types are raised by something in the server:

| Type | Raised by | Carried out by | Screen |
| --- | --- | --- | --- |
| `purchase_requisition` | `services/requisitionApproval.js` | requisition screens | yes |
| `purchase_order` | `services/purchaseOrderApproval.js` | PO screens | yes |
| `supplier_return` | `services/supplierReturnApproval.js` | supplier returns | yes |
| `credit_release` | `routes/sales/orders.js` | order release | order screen |
| `stock_disposal` | `services/rules/expiryWatch.js` | `services/stockDisposal.js` | write-offs |
| `reorder` | `services/rules/reorder.js` | nothing | inbox |
| `dunning` | `services/rules/dunning.js` | nothing (a reminder is the action) | inbox |
| `payment_run` | `services/rules/paymentRun.js` | nothing | inbox |
| `reconciliation` | `services/reconciliationJob.js` | nothing (the run itself is the record) | inbox |

Escalation runs every fifteen minutes under a scheduler lease, with a role per policy.
Auto-approve is audited (W13). Disposal is executed and recorded (W14). Policies are editable in
the console, including bands, ceilings, escalation and delegations.

## What was thin

**1. Nothing ended.** `expired` and `cancelled` were in the status enum and the log enum from the
first week. Nothing ever wrote them. An unanswered request escalated forever — one more step
every window, for as long as the firm existed — and a request whose subject had been dealt with
elsewhere (requisition filled, invoice paid, lot written off by hand) stayed pending, in the
inbox, permanently. A queue that only grows is a queue nobody reads.

**2. Five of nine types had no screen.** `reorder`, `dunning`, `payment_run`, `credit_release`
and stock `reconciliation` requests were reachable only by calling the API. The approval centre
lists module queues, not engine decisions, so a storekeeper whose reorder request was waiting had
nowhere to look.

**3. `Product.stockLevel` moves in boxes.** The legacy aggregate is incremented by a box delta
here, while `baseQtyOf` computes pieces. Either the field means boxes or it means pieces; right
now it means whatever the last caller assumed. Deferred deliberately — see below.

**4. Expiry-watch decisions do not know about each other's outcome.** A lot rejected for disposal
will be raised again on the next run, because the open-check only skips `pending` and
`auto_approved`. That is arguably correct (a rejection is not a disposal, so the lot is still
expiring) but it means a firm that rejects the same lot weekly gets a request weekly. Left as is,
and named here so it is a decision rather than an oversight.

## What this pass fixed

**A decision lifecycle with two ends.** `decisionService.cancel()` withdraws a pending request
with a reason that goes into the log; a decided request cannot be withdrawn, because withdrawing
is not deciding and a signature that can be undone is not a signature.
`decisionService.expireExhausted()` ends a request nobody answered: after
`policy.escalation.maxEscalations` escalations (default 3) it becomes `expired` with a log entry
saying how many times it was chased. `escalateOverdue` stops escalating at the same ceiling, so
the two halves agree. The cron runs both under the one lease.

Route: `POST /api/decisions/:id/cancel`, `decision:manage`, reason required (3–500 characters).

**A decision inbox.** `app/approval-centre/decisions.tsx` — every type, four tabs (waiting,
approved, rejected, expired), approve, reject and withdraw. It uses the generic
`/api/decisions` endpoints, so a decision type added tomorrow appears without a new screen.
`GET /api/decisions?type=` filters by type (added in W14) for the write-off screen's narrower view.

**The write-offs screen shows the whole loop**: waiting, approved but still on the books, and
written off — because the third list is what tells you the second one is shrinking.

## What is still thin, deliberately

**`Product.stockLevel`.** Fixing the unit means deciding what the field means, migrating
historical values, and re-running reconciliation to prove nothing moved. That is a phase of its
own, and doing it inside a write-off or an adjustment would hide it.

**No per-type consequence for `reorder`, `payment_run`, `reconciliation`.** Approving a reorder
request records that somebody agreed stock should be ordered; it does not create a purchase
requisition. Whether it should is a product decision — an approval that silently creates a
document is a different feature from one that records a judgement — and the screens say what
they do rather than implying more.

**Delegations are read, never written.** `policy.delegations` is enforced by `canAct` and there is
no UI to add one; they have to be set through the policy API.

## Numbers

Server suite **2206 pass in 372 suites** (W14: 2197 in 371). Client 350 pass, `tsc --noEmit` and
`eslint` clean, `openapi.json` current.

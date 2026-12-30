# Reads that grow with the business

`server/scripts/measure-unbounded-reads.js` counts `find()` calls on collections that gain
a row with every sale, payment or visit, and fails the build when the count rises. Run it
with `--list` to see the sites.

The count is split in two because the two fixes are not interchangeable.

| Bucket | What it is | The fix | What a cap does |
|---|---|---|---|
| **list** | the rows become a response | `.limit()` or a window parameter | shortens the page — correct |
| **totals** | the rows are summed, compared or reconciled | read every row, but not all at once | returns a smaller, **wrong** number, with no error |

A list read is at zero and the ratchet holds it there: `unboundedReadRatchet.test.js` fails
on any new one. A totals read cannot reach zero — a reconciliation has to see every
movement, and a commission ledger has to cover every order — so each one carries
`// totals-ok: <reason>` on the line above, and the ratchet fails if the reason is missing.

## The hot-collection reads, and how each is bounded

`measure-unbounded-reads.js` reports **2** of them today, both in the totals bucket — the
allocation reconciliation and the commission ledger — because their bound is the caller's
date range rather than a `.limit()` on the statement. The two party-balance reads stream
through `utils/pageThrough.js`, which the detector recognises. The list bucket is zero.

| Site | Why it reads everything | Bounded how |
|---|---|---|
| `routes/finance/payments.js` — party balances, invoices | a stored balance is only checkable against every movement behind it | **paged**, 1000 at a time (`utils/pageThrough.js`) |
| `routes/finance/payments.js` — party balances, payments | same | **paged** |
| `routes/finance/payments.js` — allocation reconciliation | allocated within the requested date range | bounded by the caller's dates |
| `routes/sales/salesFlex.js` — commission ledger | every order in the period, because per-person slab rates need the whole period | bounded by the caller's dates |

The first two used to load the firm's entire invoice and payment history into memory on
every call. They now stream it a page at a time through `createPartyBalanceReconciler`,
which holds one running total per party instead of one object per movement. The answer is
unchanged: `partyBalanceReconciliation.test.js` has a case that feeds the movements in
pieces and asserts the result equals the single-pass result.

## Why the paging is on `_id` and not `skip`

`skip` makes the database walk every row before the page, so the last page of a large
collection is the slowest — the read would get slower as the business grows, which is the
problem the ratchet exists to prevent. `_id: { $gt: lastId }` is an index seek.

## The trap this avoided

The obvious way to stream is `Query.cursor()`. It does not work on these models: every
tenant-scoped model is built on `utils/tenantPlugin.js`, which adds the firm filter in a
`pre('find')` hook, and Mongoose does not support cursors on queries with middleware. The
workaround — `Model.collection.find()` — bypasses the hook and would have dropped the
tenant filter, which is a data leak, not a slow page. Paging through ordinary queries keeps
the hook. `__tests__/pageThrough.test.js` asserts that every row a page returns belongs to
the firm the page was opened for.

## When to move a totals read into the database

Paging bounds memory; it does not bound time. A reconciliation that must scan a million
documents is still a slow request. The next step for such a site is `$group` in an
aggregation — tenant scoping survives because `tenantPlugin` also hooks `aggregate` — which
turns the scan into a database-side sum. That changes the service contract, so it belongs
in its own change with the reconciliation tests as the guard, not folded into a paging fix.

The trigger: when the party-balance reconciliation takes longer than a second on the
production data, or when the invoice collection passes a few hundred thousand rows.

# Party statements read the whole payment history

The customer and vendor statements showed the right rows and the wrong balance for busy
parties. This is what was wrong, what now happens, and what is still open.

## What was wrong

`GET /api/payments` answers with at most one page. `readListWindow` gives it a default
limit of 50 and a ceiling of 100, and when the caller does not ask for a page it still
returns the limited array rather than the whole set:

```js
const window = readListWindow(req, res, { defaultLimit: 50, maxLimit: 100 });
...
if (!window.paginated) return res.json(items);
```

The statement asked for a party's payments with no page:

```ts
api.getPayments(customer._id, 'all', 'Customer')
```

So it received the newest 50 payments and nothing said so. That alone would only lose
rows. The damage comes from the next line, which derives the opening balance by
subtracting what it has from the balance stored on the party:

```ts
const totalAmountChange = items.reduce((sum, item) => sum + item.amount, 0);
const startBalance = currentTotalBalance - totalAmountChange;
```

With 300 payments, the first 50 are subtracted from a balance that reflects all 300. The
opening balance, every running balance and the closing balance are then wrong by the sum
of the 250 payments that were never loaded. The printed statement carries those numbers.

Invoices were read without a window, so this only bit payments — which is why it went
unnoticed: a party with fewer than 50 payments showed a correct statement.

## What now happens

`api.getPartyPayments(partyId, partyType)` walks the pages until the statement is
complete, 100 rows at a time, and stops at ten pages. Both statements use it.

Above 1,000 payments the statement says so instead of quietly printing a balance:

> This party has more payments than one statement can show. Balances below cover the most
> recent ones only.

That is a stop-gap, not a fix. See below.

## What is still open

The real fix is the endpoint that already exists and nothing calls:
`GET /api/payments/ledger/:partyType/:partyId?from&to&page&limit`. It is backed by
`services/partyLedgerService.js`, which computes the opening balance, the period debit and
credit, and the closing balance in the database, with pagination and tests
(`partyLedgerApi`, `partyLedgerCharacterisation`, `partyLedgerPipelineParity`). It also
covers credit and debit notes, which the statements do not read today at all.

Adopting it removes the three-list merge, the client-side running balance, the 1,000-row
cap and this class of bug. It is a change to two 500-line screens that print money, so it
needs its own task with before/after figures on a party that has both payments and notes.

## The guard

`admin-crm/tests/partyLedgerPaging.test.cjs` fails if either statement goes back to a
single page of payments, if the paging loop loses its cap, or if the truncation warning is
dropped.

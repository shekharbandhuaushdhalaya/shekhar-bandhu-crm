# Credit control at dispatch

Credit control stops a sale leaving the gate when the party is a credit risk. It is built
and tested, and **switched off** until the questions at the end of this page are answered
by the accountant and the drug-licence consultant.

## What is checked, and when

Three moments in the sales flow look at the same three facts:

1. **Preparing a challan** — `POST /api/sales-workflow/orders/:id/fulfill` and
   `POST /api/challans`. The operator is told before any paperwork exists.
2. **Finalizing a challan** — `PATCH /api/challans/:id/finalize`. This is the moment stock
   leaves, so the check runs again: the party's position can change between draft and
   dispatch.
3. **Raising a release** — `POST /api/orders/:id/credit-release`. This is not a check; it
   is how a blocked order is handed to the owner for a decision.

The facts, read at the moment of the check:

| Fact | Source |
|------|--------|
| Money already owed | finalized sale invoices with an open balance |
| Credit limit | `Customer.creditLimit` — `0` means "no limit set", not "no credit" |
| Days past due | the oldest overdue open invoice |
| Drug licence expiry | `Customer.drugLicenseExpiry` |
| Party on hold | `Customer.creditRiskStatus` |

Every reason a dispatch is held is returned together, not one at a time, so the operator
fixes the whole list in one visit.

## Modes

`CREDIT_CONTROL_MODE` in the server environment:

| Value | Effect |
|-------|--------|
| `off` (default) | nothing is checked; nothing is recorded |
| `warn` | the assessment is recorded on the challan, the dispatch proceeds |
| `block` | the dispatch is refused with `409 CREDIT_BLOCKED` and a list of reasons |

Only an exact match enables a mode, so a typo in the environment leaves credit control
off rather than half on.

Policy knobs live in `SystemSettings.salesPolicy`:

- `blockOverdueDays` — days past due before the party is held; `0` switches the overdue
  check off. Range 0–365.

## The release

A person who cannot dispatch an order does not need to phone the owner. The order screen
offers **Ask to release this order**, which raises a decision in the existing Approval
Centre. The person who raised it cannot approve it; a second person decides. The decision
and its reason are stored on the challan, so the paperwork shows why the party was let
through.

## Questions for the accountant

These change behaviour, so the answers decide the default mode for go-live.

1. Is the limit on **outstanding invoices** or on **invoices plus undelivered orders**?
   The build uses outstanding invoices only.
2. Does the limit include **credit notes**? The build ignores them: it counts open sale
   invoices only, so a party with an unadjusted credit note looks worse than it is.
3. Which ageing date is used — **invoice date + credit days**, or the **due date printed on
   the invoice**? The build uses the due date.
4. Is a **part payment** treated as reducing the overdue amount, or does any unpaid rupee
   on an old invoice hold the party? The build holds the party for the unpaid balance only.
5. Do **cash parties** have a limit of zero (blocked from credit) or no limit (unlimited)?
   The build treats `0` as unlimited, which is the safer of the two for a live system but
   the wrong default for a cash-only party.

## Questions for the drug-licence consultant

1. Is dispatch legal when the **customer's** retail licence has expired, or only when the
   **manufacturer's** licence has? The build checks the customer's.
2. How many days before expiry should the system warn, rather than block? The build blocks
   only after expiry; nothing warns in advance yet.
3. Is a **wholesale** licence valid for a retail buyer, and the reverse? The build does not
   distinguish licence types.

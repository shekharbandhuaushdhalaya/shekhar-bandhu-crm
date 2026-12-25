# Support matrix: who to call, in what order, for what

The names and numbers below are **placeholders**. Only the owner can fill them, and an unfilled
row is an unsupported path — that is the point of writing it down. Fill every row before go-live
and delete this paragraph.

## 1. Tiers

| Tier | Handles | Who | Contact |
|---|---|---|---|
| 1 | "It is not working" — cannot log in, cannot invoice, cannot see stock | the firm's first responder | _to be filled_ |
| 2 | "It is working but wrong" — a wrong amount, a missing document, a stuck batch | the engineer on call | _to be filled_ |
| 3 | "It is wrong in the books" — a journal, a reconciliation, a GST figure | the accountant, with the engineer | _to be filled_ |
| 4 | "The system is down" — the service is unreachable or the database is lost | the owner, then the hosting provider | _to be filled_ |

## 2. What to send with a report

1. What you were doing, and on which screen.
2. The document number, batch number or invoice number you were on.
3. The time, to the minute.
4. A screenshot if the screen shows an error.

The audit log (`/api/audit`, screen `/audit`) records who did what and when, so a report with a
document number and a time is usually enough to find the event.

## 3. Severity

| Severity | Definition | Response |
|---|---|---|
| 1 | Nobody can invoice, or the books are wrong and growing | tier 4, immediately, plus the accountant |
| 2 | One workflow is blocked (a batch cannot be released, a stocktake cannot be completed) | tier 2 within business hours |
| 3 | A screen is confusing, or a number is slow to load | tier 1, next working day |
| 4 | A request for a change | the roadmap, not support |

## 4. What support does not do

- Support does not edit the database to make a number right. A wrong number is corrected by a
  reversal, so the correction is visible in the books.
- Support does not turn a ledger flag on. That is the accountant's sign-off in
  `SIGN_OFF_MATRIX.md`.
- Support does not restore a single document from a backup. A restore is all-or-nothing, at the
  recovery point in `SLA.md`.

# Personal data: what is held, for how long, and how it is erased

This is how the application behaves today. It is not legal advice: an owner still has to
decide, with their adviser, whether the windows below fit their business.

The policy lives in code — `server/services/retentionPolicy.js` — so the purge job, the report
and the tests cannot drift apart. `npm run purge:retention -- --policy` prints it from the
running code, which is the copy to trust if this page and the code ever disagree.

## The data map

Every collection that holds something about a person, what it holds, why, how long, and what
acts on it.

| Collection | Personal data | Why it is held | Window | Action |
|---|---|---|---|---|
| `customers` | name, company, contact person, phone, email, GSTIN, PAN, billing and shipping address | billing, delivery, GST returns, statements | while the account is live, then the financial window below | erased on request by `npm run erase:personal-data` |
| `vendors` | name, contact person, phone, email, GSTIN | purchase orders, payments, input credit | as above | erased on request by the same script |
| `doctors` | name, clinic, phone, email, address, birthday, anniversary | field work, sample allocation, visit planning | while the doctor is on the list | erased on request by the same script |
| `medicalrepresentatives` | name, phone, email, address | visits, expenses, targets | while employed or contracted | erased on request by the same script |
| `leads` | prospect name, phone, email, free-text notes | pipeline, follow-up | 730 days after the lead is won or lost | anonymised by `npm run purge:retention -- --apply` |
| `contacts` | name, company, phone, email, city, area, coordinates, free-text interaction notes | who to call about what | while the business relationship lasts | erased on request by the same script (entity `contact`) |
| `emaillogs` | recipient address, subject, delivery status | did the invoice reach the customer | 180 days (`RETENTION_EMAIL_LOG_DAYS`) | deleted by the purge |
| `auditlogs` | user name, user email, IP address, device string | who changed what, and from where | 365 days (`RETENTION_AUDIT_LOG_DAYS`) | deleted by the purge |
| `otps` | phone number, code or code hash | one-time sign-in | until expiry | deleted by Mongo's TTL index, and by the purge as a second pass |
| `idempotencykeys` | request fingerprint, stored response body | a retried write must not post twice | 30 days | deleted by the purge |
| `consents` | phone number, channel, consent wording, timestamp | proof that a message was allowed | as long as the proof is needed | never purged: a consent that has expired is still evidence |
| `invoices`, `payments`, `creditnotes`, `ledgerentries` | the party name and address **as printed at the time** | GST and accounting records | statutory period, with margin | never purged, never editable; the identity can be erased from the party record, and the printed copy stays with the document |

## The financial window

The GST rules require records to be kept for 72 months from the due date of the annual return
for the year the document belongs to. The application does not purge invoices, payments, credit
notes or ledger entries at all — they are the books. An erasure request clears the person from
`customers`; the invoice keeps the name it printed, because the tax record is not the shop's to
delete.

## Erasure, in practice

Someone asks the shop to forget them.

```bash
npm run erase:personal-data -- --entity customer --id <id>          # what would be cleared
npm run erase:personal-data -- --entity customer --id <id> --apply  # clear it
```

The dry run is the default because the first answer to a request is usually "which record?".
Applying the erasure clears name, company, contact person, phone, email, GSTIN, PAN and both
addresses, keeps balances and history, and writes an `PERSONAL_DATA_ERASED` row to the audit
log naming only the identifier and the reason — no copy of the erased values. Entities:
`customer`, `vendor`, `doctor`, `medicalRepresentative`, `contact`, `lead`.

A `contact` is a sales-CRM record rather than a customer: it carries no customer reference, so
there is nothing to cascade into and nothing to leave behind. Erasing one clears the name,
company, phone, email, city, area and coordinates, and the free-text interaction notes — a line
like "met him at the clinic" is about the person, not the deal — while the stage, the deal value,
the lead source and the dates stay, so the pipeline still adds up.

In production the script also needs `ALLOW_DESTRUCTIVE_DATA_SCRIPT=YES`, so a copied `.env`
cannot erase a customer on its own.

## The purge job

```bash
npm run purge:retention             # report only: what is past its window, nothing changes
npm run purge:retention -- --apply  # delete or anonymise
npm run purge:retention -- --policy # print the windows from the code
```

The dry run is the default here too. Each rule reports `matched` and `changed`, so a scheduled
run leaves a line that says what it did. There is no endpoint, so nothing on the internet can
trigger it.

The schedule lives in `render.yaml`: a `cron` service (`shekhar-bandhu-crm-retention-purge`) runs
`node scripts/purge-expired-data.js --apply` at 03:30 IST every Sunday, and nothing else in the
blueprint deletes. The job needs `ALLOW_DESTRUCTIVE_DATA_SCRIPT=YES`, which the blueprint sets
explicitly, so a copied environment cannot start erasing on its own.

A schedule nobody watches is a schedule that stops quietly, so every `--apply` run writes one
`ScheduledJobRun` row — the job name, when it started and finished, whether it succeeded, and the
per-collection counts. It never records which records were touched: a log of erased identifiers
would undo the erasure. `/api/ready` reports the job under `schedulers` and marks it `late` once
its newest row is older than two intervals (fourteen days); one missed week is information, not an
alarm. Render's own notification on a failed cron run covers the other half.

## What the app tells the user

- The consent capture flow records the channel, the wording and the time, and a message is only
  sent on a channel with a live consent (`consents`, `consentchecks`).
- A customer can ask to be erased from the portal (`POST /api/portal/erasure-request`). The
  request is recorded with the name it arrived with, a thirty-day deadline, and the requester's
  own words; it erases nothing by itself. A second person approves it in the queue at
  `/privacy/erasure-requests`, and only an approved request can be carried out. The request row
  survives the erasure — it is the evidence that the erasure was asked for, by whom, and with
  whose agreement.
- Withdrawing consent says what it does before it does it: messages stop on that channel, and the
  record of what was agreed to stays as evidence. The screen says both, the confirmation asks
  before acting, and the audit trail records the withdrawal as an event naming the purposes it
  ended and the wording version it kept.
- A customer's own portal shows their invoices, not their stored profile fields.
- Nothing in the interface asks for data it does not use: the customer form is a billing form,
  the doctor form is a visit form.

## The DPDP Act 2023, in plain terms

| The Act asks for | Where it is answered |
|---|---|
| Notice of what is collected and why | the consent wording recorded per channel, and this page |
| Purpose limitation | each collection has one job; the data map above is the list |
| Data minimisation | the forms ask for billing and delivery details, not more |
| Consent, specific and withdrawable | `consents` and the consent check on every outbound message; withdrawal names what stops and what is kept on screen, and lands in the audit trail as an event |
| Erasure on request | `npm run erase:personal-data -- --apply` |
| Correction | the customer, vendor and doctor forms edit the record in place |
| Breach intimation | `docs/OPERATIONS.md` and the health alerts; the audit log is the record of what happened |
| Grievance | the owner is the contact; the application has no consumer-facing grievance channel |

## Known gaps

These are written down rather than implied, and each has a home in
`docs/PROFESSIONALISATION.md`.


# Debit notes: one representation

Debit adjustments have a single home: `CreditNote` with `type: 'debit_note'`, at
`/api/credit-notes`. The separate `DebitNote` model and `/api/debit-notes` router are gone.

## What was removed

| Removed | Why it was safe |
| --- | --- |
| `server/models/DebitNote.js` | Nothing read it. The ledger (`partyLedgerPipeline.js`), GST table 9B (`gstReturnService.js`) and the dashboard COGS summary all read `CreditNote` |
| `server/routes/finance/debitNotes.js` and its mount | Seven routes, none called by the app. Writes already answered `410 LEGACY_DEBIT_NOTE_RETIRED`; only two reads survived |
| `server/__tests__/debitNotesPagination.test.js` | Tested the removed router |
| the `DebitNote` case in `server/__tests__/backlogPhaseA.test.js` | Rewritten against `CreditNote` with `type: 'debit_note'` |
| the two `DebitNote` counters in `utils/partyReferenceCounts.js` | Replaced with a count of the legacy collection (below) |

The client never called `/api/debit-notes`, so no screen changed.

## What is left in the database

The `debitnotes` collection is untouched. Documents written before the router's writes
were retired still exist, still name a party, and nothing in the application reads them.
Two things keep them from becoming silent orphans:

- `utils/partyReferenceCounts.js` counts the collection directly, so deleting a customer
  or vendor still fails while a legacy debit note points at it.
- `node server/scripts/legacy-debit-notes-report.js` reports what is there — counts by
  status and party type, the total, and the newest twenty documents. `--json` for
  scripting. It reads only.

## Why nothing converts them automatically

The old document carries `subTotal`, `taxTotal` and `totalAmount`. The unified model
carries `baseAmount`, `gstRate`, `cgst`, `sgst` and `igst`. A conversion has to decide how
`taxTotal` splits between CGST/SGST and IGST, and that depends on the place of supply of
each original document — which the old schema never recorded. A script that guesses would
put invented numbers into GST table 9B, which is worse than leaving the rows unread.

If the report shows documents worth keeping, the conversion needs, per document: the
place of supply, or the buyer's state code, to choose intra-state versus inter-state.
That is a data question for the owner, not a code change.

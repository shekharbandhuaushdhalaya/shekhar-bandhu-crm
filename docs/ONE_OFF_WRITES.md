# One-off writes: every place stock moves outside a receipt, and the record it leaves

A "one-off write" is a stock quantity moved by a handler rather than by a document that names
an actor and a reason. D2a asked for the list; D2b asked for the ones that leave no record to
be closed. This is the list as the tree stands, produced by a scan that runs in the gates.

```
node scripts/one-off-writes.cjs           # the table below
node scripts/one-off-writes.cjs --check   # fails if the set changes or a site loses its record
node scripts/one-off-writes.cjs --write   # rewrite the baseline after reviewing a change
```

The scan is a ratchet, not a proof. It finds the two mutators the code has — the lot write
(`InventoryEntry.create|updateOne|updateMany|findOneAndUpdate|deleteOne|deleteMany`) and the
cache write (`applyProductStockDelta`) — and reports the nearest document write in the same
file. A reviewer confirms each row. What the check guarantees is that a new stock write appears
in the diff with a record beside it, or the build stops.

## Stock: 11 sites, 0 without a record

| Site | Mutator | Record |
| --- | --- | --- |
| `server/routes/inventory/compliance.js:109` | `applyProductStockDelta` | `StockLedger` row `WRITE-OFF`, with the reason in the note and COGS posted when the flag is on |
| `server/routes/inventory/inventory-entries.js:254` | `applyProductStockDelta` | `StockLedger` row plus `INVENTORY_RECEIPT_CREATED` in the audit log |
| `server/routes/inventory/inventory-entries.js:298` | `applyProductStockDelta` | `StockLedger` row plus `INVENTORY_ENTRY_ADJUSTED` in the audit log |
| `server/routes/manufacturing/batchProductions/qcRelease.js:569` | `InventoryEntry.updateMany` | `BatchProduction.releasedBy/releasedAt` on the same transaction |
| `server/routes/manufacturing/packSerialisation.js:52` | `InventoryEntry.updateMany` | audit log; the backfill only links a receipt to its batch |
| `server/routes/manufacturing/recalls.js:194` | `InventoryEntry.updateMany` | `Recall` document; the write only withdraws the market release |
| `server/routes/procurement/purchaseOrderGoodsReceived.js:135` | `InventoryEntry.findOneAndUpdate` | `Grn` document plus `GRN_GATE_ENTRY_RECORDED` |
| `server/routes/procurement/purchaseOrderGoodsReceived.js:148` | `applyProductStockDelta` | same `Grn` transaction |
| `server/services/challanInventoryService.js:224` | `InventoryEntry.findOneAndUpdate` | `Challan` document; the lot is consumed by a finalised challan |
| `server/services/challanInventoryService.js:529` | `applyProductStockDelta` | same `Challan` transaction |
| `server/services/stockDisposal.js:52` | `applyProductStockDelta` | `StockLedger` row plus `DecisionLog`; only an approved `Decision` reaches it |

The two writes that are *state* rather than *quantity* — a batch release and a recall hold —
are in the list because they change what can be sold. Both name the person who did it.

Excluded from the scan on purpose: `services/productStockService.js` (the definition of the
cache mutator) and `services/demoDataset.js` (the demo seed, which is deleted wholesale).

## Money: one writer

`JournalEntry` is created and updated in `services/ledgerService.js` only:

```
$ grep -rn "JournalEntry\.\(create\|insertMany\|updateOne\|findOneAndUpdate\)" server/routes server/services --include=*.js
services/ledgerService.js:172
services/ledgerService.js:237
```

Every document reaches it through `services/documentPostingService.js`, and
`services/ledgerReconciliationService.js` reads each measure twice to prove the two agree.

## What is still open

Nothing in the stock or money path leaves no record today. The remaining D2 work is not a
write: it is the accountant's three decisions (`docs/IMPLEMENTATION_PLAN.md` section 3), which
decide *which* of the flag-gated postings become the live ones.

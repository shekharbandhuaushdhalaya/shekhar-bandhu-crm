# MR Sample Return — Quality Disposition

## Workflow

1. The MR or authorised warehouse operator records a batch-specific return. The transaction decrements only the MR field-bag balance and creates a return record with status `quarantined`. New field-bag allocations retain the exact source inventory-entry and warehouse references, source batch, packing, expiry, manufacturing and cost evidence. Doctor handovers consume and preserve the same source-allocation split.
2. The return remains outside saleable warehouse inventory. It is visible in the quality queue:
   `GET /api/manufacturing/quarantine/mr-sample-returns`
3. A user with `quality:approve` may record one terminal disposition:
   `PATCH /api/manufacturing/quarantine/mr-sample-returns/:id/disposition`
   - `outcome: destroyed` records witnessed destruction; `outcome: returned_to_warehouse` is available only for sealed stock with complete original source-entry lineage and independent QC reinspection.
   - Re-entry posts an IN ledger movement to the exact original inventory entry/warehouse and updates product stock in the same transaction. It is blocked for recalled/expired lots, unapproved or unreleased source stock, or manufacturing batches without current release evidence.
4. The disposition requires:
   - a different approver from the original return recorder;
   - a third person who is an active member of the same firm as the request;
   - an approved method (`incineration`, `authorized_waste_contractor`, `other`, or `independent_qc_reinspection` for warehouse re-entry);
   - a substantive reason and an evidence reference.
5. The transition is transactional and optimistic-concurrency guarded. The record stores the approver, witness, names, timestamp, method, reason and evidence reference, and an audit event is written.

## API contract

Queue query parameters:
- `status`: `quarantined` (default), `disposed`, or `all`.
- `page`: positive integer, default 1.
- `limit`: positive integer, default 25, maximum 100.
- `search`: optional bounded search across return number and batch number.

Disposition body for witnessed destruction:

```json
{
  "outcome": "destroyed",
  "witnessId": "24-character-user-object-id",
  "method": "authorized_waste_contractor",
  "reason": "Returned promotional stock is not eligible for reuse.",
  "evidenceRef": "WASTE-MANIFEST-2026-0042"
}
```

## Safety boundaries

- No returned unit is reintroduced into saleable inventory unless the explicit `returned_to_warehouse` outcome passes every source-lot and independent-QC gate.
- The terminal outcomes are witnessed destruction or a controlled return to the exact original lot after independent QC reinspection.
- Legacy field-bag quantities without a complete source-allocation breakdown remain blocked from reusable returns and require controlled physical/source-document reconciliation.
- Expired, recalled or damaged product handling must also follow the organisation's approved quality, recall and waste-disposal procedures. This software workflow is not a compliance certification.
- Production use requires the organisation's quality owner to approve both destruction and warehouse-re-entry SOPs, then verify physical inspection, evidence retention and stock-ledger reconciliation in staging.


For a sealed return that passes independent reinspection, submit `outcome: returned_to_warehouse` and `method: independent_qc_reinspection` with the same witness and evidence fields. The system posts the receipt against the original stock entry and warehouse; it does not create a new batch or infer a missing source lot.

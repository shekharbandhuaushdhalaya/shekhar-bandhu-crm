# Migrations

One file per change, run by `scripts/run-migrations.js`.

```js
// migrations/0007-add-uom-to-stock.js
module.exports = {
  id: '0007-add-uom-to-stock',
  description: 'Backfill baseQty and uomId on inventory entries',
  async up({ mongoose, log }) {
    const entries = mongoose.connection.db.collection('inventoryentries');
    // ...
    log('backfilled 12,431 entries');
  },
};
```

Rules:

- The id is the filename without `.js`. Number it with four digits and never reuse one.
- `up` must be idempotent: a re-run after a partial failure must not double-apply.
- `down` is optional; a migration that cannot be reversed says so in its description.
- Never edit a migration that has run. The runner stores a checksum and refuses a changed
  file, because a silently edited migration means the database and the code disagree.
- Batch by cursor, never load a whole collection into memory.
- Anything that changes the meaning of stored numbers (units, rounding, currency) ships in
  the same change as the code that reads them, behind a read-through shim.

```bash
node scripts/run-migrations.js --list
node scripts/run-migrations.js --dry-run
node scripts/run-migrations.js --apply
node scripts/run-migrations.js --apply --to 0007-add-uom-to-stock
```

Applied ids live in the `migrations` collection with `appliedAt`, `durationMs` and the
file checksum. The runner takes a lock so two deploys cannot run at once.

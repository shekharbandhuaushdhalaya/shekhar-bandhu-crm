# Restore drill

The backup workflow (`encrypted-database-backup.yml`) runs daily at 02:17 UTC,
verifies the archive, replicates it encrypted, and keeps 30 copies. Nothing in
it proves that a backup can be put back. This is the drill that does, and the
numbers it establishes.

Run it once a quarter, and after any change to `restore-database.js`,
`restoreSafety.js`, `restoreExecution.js` or the backup workflow.

## Targets

| Measure | Target | Why this number |
|---|---|---|
| RPO (data at risk) | 24 h | The backup is nightly. A tighter number needs oplog or Atlas continuous backup, which is a spend decision. |
| RTO (time to service) | 2 h | Restore into a fresh cluster, verify, repoint `MONGODB_URI`, redeploy. Measured by this drill, not assumed. |

Both are targets until a drill records a measurement. Write the measurement in
the log below.

## Procedure

Use a scratch cluster. The restore refuses to run without the confirmation
variables, which exist so that this cannot be pointed at production by accident.

### Fast path: `npm run drill:restore`

`npm run drill:restore` does steps 1 to 4 on one machine and prints the log row.
It refuses any host that is not `127.0.0.1`, `localhost` or `[::1]`, creates a
throwaway database (`restore_drill_<timestamp>`) on that host, and never touches
the database named by `MONGODB_URI`.

```
# newest archive in ./backups (or pass one explicitly)
DRILL_CONFIRM=restore_drill_<timestamp> npm run drill:restore

# with a counts export taken from the source, so the drill compares rather than prints
npm run drill:restore -- ./backups/x.archive.gz --expected counts.json --tolerance 0.02
```

The typed confirmation is the scratch database name it prints; in a
non-interactive shell the same value comes from `DRILL_CONFIRM`. Exit 0 means the
archive restored, every declared index exists, and (when `--expected` is given)
every count is within tolerance. Anything else prints the reason and the log row
records it.

`counts.json` is a flat map of collection to count exported from the source
database; without it the drill prints counts for the log but cannot call them
right or wrong, which is why the row says "counts not compared".

The manual procedure below is what the fast path automates, and is still the
route when the scratch database must live somewhere other than this machine.

1. **Pick an archive.** From the backup storage, take the most recent encrypted
   archive and its `.sha256` sidecar. Decrypt with the current key.
2. **Check integrity before restoring.** `node scripts/verify-backup-integrity.js <archive>`
   must exit 0. A sidecar mismatch stops here.
3. **Restore into the scratch cluster.**
   ```
   MONGODB_URI='mongodb+srv://…/sb_restore_drill' \
   RESTORE_TARGET_ACK=YES RESTORE_CONFIRM=YES \
   node scripts/restore-database.js /path/to/archive.gz
   ```
   `RESTORE_TARGET_DATABASE` must equal the database named in the URI; the
   script refuses anything else.
4. **Verify the data, not the exit code.** Against the restored database:
   - `node scripts/verify-indexes.js` — every declared index exists.
   - `npm run migrate:production` — reports zero pending migrations.
   - Counts within the expected delta of the source: invoices, challans,
     stock entries, payments, users. A table short by more than a day of
     trading is a failed drill.
   - One spot check that crosses collections: a finalized invoice has its
     payment records and its stock ledger entries.
5. **Start the API against it** and confirm `/api/ready` returns ready, then
   load the dashboard and one invoice detail screen.
6. **Record the numbers** below: archive timestamp, restore start and finish,
   total elapsed, and anything that had to be fixed by hand.

## Log

| Date | Archive | Restore took | RTO met | Notes |
|---|---|---|---|---|
| _not yet run_ | | | | |

## Known gaps

- The drill is manual. Automating it needs a scratch cluster that the workflow
  may write to, which is a spend decision.
- Restoring is only half the recovery: repointing `MONGODB_URI` and redeploying
  is the other half, and it is timed by hand during the drill.

# Database backup and restore runbook

This runbook describes the repository scripts and a controlled recovery workflow. A successful backup command is not proof of recoverability: a restore drill into an isolated database and application-level validation are required before production sign-off.

## What the repository currently provides

- `npm run backup:database` invokes `mongodump --archive --gzip`, writes under `BACKUP_DIR` (default `./backups`), enforces owner-only (`0700`) permissions on the backup directory even when it already exists, rejects a `BACKUP_DIR` symbolic link or non-directory, and chmods the completed archive and its SHA-256 sidecar to `0600`. The directory must be a dedicated real directory owned by the backup operator.
- The dump is written to a `.partial` file. The script waits for the `mongodump` child process to close successfully before finalizing a non-empty archive. A non-zero exit, process-start failure, or signal interruption removes the partial file and returns a failure status. Only a successful dump is published under its archive filename. A checksum sidecar named `<archive>.sha256` is created from a streaming SHA-256 calculation.
- When `NODE_ENV=production`, backup requires `BACKUP_CONFIRM=YES`.
- Before invoking `mongorestore`, the restore script requires the archive's `<archive>.sha256` sidecar, validates its format and filename, and recomputes SHA-256 over the archive. A missing, malformed, mismatched or empty archive is rejected before the destructive command starts.
- Restore then uses `mongorestore --archive --gzip --drop`. The `--drop` option replaces collections present in the archive in the target database; this is destructive. The sidecar detects accidental corruption or transfer damage; keep the recorded checksum in a separate trusted backup inventory because an archive and sidecar altered together cannot authenticate provenance.
- Restore now requires all three explicit target guards in every environment: `RESTORE_TARGET_DATABASE` must match the database name in `MONGODB_URI`, `RESTORE_TARGET_ACK=YES` confirms the operator checked the target cluster/database, and `RESTORE_CONFIRM=YES` confirms the destructive restore. Production uses the same explicit confirmation rather than a weaker path.
- Production data migrations also require `MIGRATION_CONFIRM=YES`; some migration paths require additional explicit firm selection/creation flags. Take and verify a backup before any migration.

## Backup procedure

1. Confirm the intended environment and database using the approved secret manager; do not paste the URI or credentials into terminal transcripts, tickets or chat.
2. Ensure MongoDB Database Tools (`mongodump`, `mongorestore`) are installed and compatible with the server version.
3. Set a protected backup destination, preferably encrypted storage outside the application host, and restrict access to the service/operator identity.
4. Run from `server/`:
   ```sh
   BACKUP_DIR=/secure/backup/location BACKUP_CONFIRM=YES NODE_ENV=production npm run backup:database
   ```
5. Confirm the command exits successfully and both the archive and matching `.sha256` sidecar exist. Verify the archive with the repository verifier before copying or restoring:
   ```sh
   npm run verify:backup -- /secure/backup/location/backup.archive.gz
   ```
   The verifier checks the non-empty archive, sidecar format, recorded archive filename and streaming SHA-256 digest without connecting to MongoDB or modifying either file. You can also use the platform `sha256sum -c` command independently.
   Confirm the archive is non-empty and both files have owner-only permissions. Record timestamp, environment, database identifier (not credentials), archive size and checksum in the backup inventory.
6. Copy the archive and its checksum sidecar to a separate failure domain with encryption in transit and at rest. Do not treat a copy on the same host or volume as off-host backup. Verify the checksum again after transfer.
7. Retain backups according to the approved retention policy. Periodically test that the off-host copy can be retrieved and its checksum matches. A stale `.partial` file is an incomplete backup, not a recovery point; remove it only after confirming no backup process is active.

## Restore drill — isolated environment only

1. Obtain an approved archive and its `.sha256` sidecar. Verify the checksum against the trusted backup inventory and confirm the archive and sidecar were transferred together. The restore command independently repeats the checksum verification and refuses to proceed if the sidecar is absent or does not match. Legacy archives without a sidecar require an owner-approved recovery process and independently trusted checksum; do not create a new checksum and treat it as historical proof.
2. Provision a disposable MongoDB cluster/database isolated from production and any customer traffic. Use a dedicated URI with an explicit database path, e.g. `mongodb+srv://…/crm_restore_drill`.
3. Verify the target cluster hostname and database name independently. Never point a restore drill at the production URI.
4. From `server/`, set `MONGODB_URI` to the isolated target URI and run:
   ```sh
   RESTORE_TARGET_DATABASE=crm_restore_drill \
   RESTORE_TARGET_ACK=YES \
   RESTORE_CONFIRM=YES \
   npm run restore:database -- /secure/backup/location/backup.archive.gz
   ```
5. Review the `mongorestore` output and exit status. Preserve the logs with secrets redacted.
6. Run the application against the restored database in an isolated environment. Verify login, tenant boundaries, key collections/counts, representative invoices/payments, inventory balances/ledger consistency, audit records, and manufacturing batch genealogy. Run `npm run verify:indexes` against that isolated restored database.
7. Record the archive checksum, source backup time, target environment, tool versions, duration, restore exit status, validation evidence, gaps and reviewer sign-off. Destroy the disposable target only under the environment's approved cleanup procedure.

## Production recovery — approval required

Do not execute production restore as a routine deployment or migration step. Before any live recovery:
- Declare an incident and obtain explicit approval from the incident commander, database owner and business/data owner.
- Establish the recovery point (backup timestamp) and recovery time objective; determine and document data loss since that point.
- Stop application writers and background workers using the approved maintenance procedure. Confirm no other service is writing to the target.
- Take a separate pre-restore snapshot/backup of the current production state if technically possible and preserve it.
- Independently verify cluster, database, archive checksum and restore scope with a second operator.
- Execute only the approved recovery command in the approved maintenance window; never copy a production URI into a shared terminal or chat.
- Validate tenant isolation, financial ledgers, stock, audit trail, QC disposition and manufacturing genealogy before reopening traffic.
- Reconcile post-backup transactions using approved business procedures. Do not manually fabricate or edit financial/quality records.
- Record approvers, timestamps, source/target identifiers, commands, tool versions, evidence and final decision.

## Recovery objectives and outstanding evidence

The repository does not establish the actual hosting backup schedule, point-in-time recovery configuration, off-site replication, encryption/key ownership, retention period, RPO, RTO, restore-drill cadence or named approvers. These are deployment-level decisions and must be filled in by the service/database owners. Use [the backup and restore evidence record](./operations/backup-restore-evidence-template.md) to capture each exercise. Mark P3 complete only after an isolated restore drill succeeds and evidence is attached to the release record.

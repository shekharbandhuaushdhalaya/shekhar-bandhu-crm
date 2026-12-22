# Database Backup and Recovery Operations

This runbook documents the repository's MongoDB backup and restore scripts. It does **not** configure a scheduler or off-site storage; the deployment operator must provision those independently.

## More than one instance

The deployment today is one process. Running two is not a configuration change: four things
change behaviour, and three of them break silently.

| What | What happens at two instances | What has to change first |
|---|---|---|
| Rate limiting (`express-rate-limit` in `src/app.js`, `middleware/authenticateJWT.js`) | The default store is per-process memory, so each instance counts requests on its own. Two instances double every limit: 300 a minute at the edge becomes 600, and 240 a minute per signed-in user becomes 480. Nothing errors; the limit simply stops being the limit | A shared store (Redis, or a Mongo store) so all instances count the same requests. Until then, treat the configured number as the per-instance number and divide it by the instance count |
| Socket.IO (`createSocket` in `server.js`, `req.io.emit()` in routes) | The default adapter is in-process. A notification emitted by the instance that handled the request reaches only the clients connected to that instance; the other half of the firm's screens never see it | A cross-instance adapter (`@socket.io/redis-adapter` or the Mongo adapter) and, if long-polling is enabled, sticky sessions at the proxy |
| Scheduled work (`withSchedulerLock`, `utils/schedulerLock.js`) | Correct but slower to recover: the lease is a Mongo row with a 30–60 minute TTL, so a job does not run twice, but a lease held by an instance that died stays held until it expires, and every instance still wakes its own timers to find the lease taken | Decide the lease TTL from the restart time that is acceptable: the TTL is the worst-case delay before another instance takes over. Shorten it before adding instances, not after |
| Background jobs (`services/jobQueue.js`) | Safe: `Job.findOneAndUpdate` claims one job atomically, so two workers never take the same job. Throughput doubles and ordering between jobs is no longer guaranteed | Nothing mandatory. Watch `workload.queuedJobs` and `deadJobs` in `/api/ready` (see `docs/operations-health-monitoring-runbook.md`) |

Two smaller consequences: each instance reports its own `/api/health` and `/api/ready`, so the
probe must be per instance rather than one URL behind the load balancer, and a graceful restart
now has to be rolled instance by instance, because the scheduler lease and the in-flight jobs
live on whichever process holds them.

## Responsibilities and minimum schedule

For a production deployment, configure an external scheduler (cloud scheduler, managed platform job, or host cron) to run a full backup at least once every 24 hours. Keep at least 30 daily restore points, subject to the organisation's retention and regulatory requirements. Store copies outside the application host and MongoDB failure domain, encrypt them at rest and in transit, and restrict access to the backup operator role.

The repository includes a guarded retention command for local verified archives, but it does not configure an automated backup schedule, remote-storage integration, or backup-age alert. Configure an external scheduler and approved off-site storage, then alert if no successful off-site backup has been uploaded within 25 hours. Alert on job failure, checksum failure, insufficient storage, and failed restore drills. Do not treat a local archive alone as a completed off-site backup.

## Prerequisites

### Scheduled encrypted off-site backup workflow

The repository includes `.github/workflows/encrypted-database-backup.yml`. After it is merged to `main`, it runs daily at 02:17 UTC and can be dispatched manually from `main`. It intentionally targets a dedicated self-hosted Linux runner labelled `backup`; the runner must have `mongodump` and `rclone`, network access to the production MongoDB and approved backup storage, and an ephemeral/isolated execution environment.

Configure these GitHub repository secrets and variable before enabling the workflow:

- Secret `MONGODB_URI`: least-privilege MongoDB backup connection URI.
- Secret `RCLONE_CONFIG_BASE64`: base64-encoded rclone config with a `[backup-crypt]` remote whose `type = crypt`; its underlying remote must point to approved encrypted off-site storage. Keep all backend credentials inside this secret.
- Variable `RCLONE_REMOTE_PATH`: relative destination path using letters, digits, slash, underscore and hyphen only.

The workflow refuses to run without these settings or if the configured remote is not an rclone crypt remote. It creates and checksum-verifies the archive, copies the archive and sidecar to the crypt remote, checks the uploaded copies, retains 30 verified local archives and applies a 45-day remote age-based retention policy. A failed run opens a deduplicated GitHub issue; a subsequent verified success closes it. Subscribe the named backup/on-call owner to repository issue notifications. The runner label, secrets, variable, storage lifecycle/access policy and notification delivery are deployment configuration and must be verified by the operator. Do not place production MongoDB credentials on a general-purpose runner.


- Node.js dependencies installed in `server/`.
- MongoDB Database Tools installed and `mongodump` / `mongorestore` available on the job runner's PATH.
- A dedicated MongoDB credential with the minimum privileges required for backup or restore.
- `MONGODB_URI` set in the job environment; do not place credentials in command-line arguments, scripts, logs, or this document.
- A protected backup directory with adequate capacity. The script creates it with owner-only permissions (`0700`) and writes archives/checksums with owner-only permissions (`0600`).

## Create a backup

Run from the `server/` directory:

```sh
BACKUP_CONFIRM=YES BACKUP_DIR=/secure/backup/path npm run backup:database
```

In production, `BACKUP_CONFIRM=YES` is mandatory. The script writes a timestamped compressed MongoDB archive and a matching `.sha256` sidecar. It creates the archive as a temporary `.partial` file and publishes it only after successful completion and checksum generation.

A successful process exit is necessary but not sufficient: copy both the archive and its `.sha256` file to approved off-site storage, verify the uploaded copy, and record the backup timestamp, size, checksum, destination, and job result in the organisation's operational monitoring.

## Retain verified local backups

After a successful backup and after confirming that the archive and checksum have been copied to approved off-site storage, prune the local backup directory to the newest 30 integrity-verified archives:

```sh
BACKUP_DIR=/secure/backup/path npm run prune:backups
```

Set `BACKUP_RETENTION_COUNT` to a reviewed integer from 1 to 3650 to override the default. In production, the command requires `BACKUP_PRUNE_CONFIRM=YES`. It only considers files matching the backup script's timestamped archive naming convention, verifies each archive against its checksum sidecar before considering it for deletion, removes the archive and sidecar together, and preserves invalid/unverifiable archives for operator review. It does not enforce off-site retention; apply the organisation's approved retention policy at the storage provider as well.

## Verify a backup

Run:

```sh
npm run verify:backup -- /secure/backup/path/backup.archive.gz
```

The verifier requires the adjacent `.sha256` sidecar, checks that it names the selected archive, and recomputes SHA-256. Run verification after upload as well as before any restore. A checksum detects corruption; it does not prove that the database can be restored.

## Restore procedure — destructive

A restore uses `mongorestore --drop` and replaces collections in the target database. Treat this as a destructive production operation.

1. Obtain incident/change approval and identify the exact MongoDB cluster and database.
2. Prefer restoring into an isolated staging cluster first. Confirm application compatibility and data integrity before production recovery.
3. Download the archive and checksum from off-site storage and run the verification command above.
4. Set `MONGODB_URI` to the intended target URI, and set all three explicit safeguards:
   - `RESTORE_TARGET_DATABASE` must exactly match the database name in the URI.
   - `RESTORE_TARGET_ACK=YES` confirms the operator checked the target cluster/database.
   - `RESTORE_CONFIRM=YES` confirms the destructive restore.
5. Run from `server/`:

```sh
RESTORE_TARGET_DATABASE=your_database \
RESTORE_TARGET_ACK=YES \
RESTORE_CONFIRM=YES \
npm run restore:database -- /secure/backup/path/backup.archive.gz
```

6. Keep the application in maintenance mode as appropriate, inspect restore output, run application smoke tests, verify critical collections and tenant boundaries, then return traffic.
7. Record the restored backup timestamp/checksum, target, approval, operator, validation results, and recovery duration.

Never set the restore confirmation flags in a general application environment or unattended routine. Do not run a restore against production merely to test a backup.

## Restore drills and monitoring

- Perform a documented restore drill at least quarterly and after material changes to backup tooling or MongoDB topology.
- Measure and record achieved recovery point objective (RPO) and recovery time objective (RTO); set approved targets with the business owner rather than assuming this runbook establishes them.
- Alert when the latest successful off-site backup is older than 25 hours, when a scheduled job fails, when checksum verification fails, or when storage approaches its configured capacity threshold.
- Periodically test access to the off-site copy using the credentials and process available during an actual incident.
- Retain logs without exposing MongoDB URIs, passwords, archive contents, or customer data.

## Implementation status

The repository provides backup creation, SHA-256 sidecar generation, integrity verification, guarded restore scripts, and an opt-in local retention-pruning command for verified archives. Scheduling, off-site replication, provider-side retention, backup-age alert delivery, and routine restore drills remain deployment responsibilities and are not claimed as configured.

## Dependency and vulnerability review

Dependabot version updates are switched off (`.github/dependabot.yml` sets
`open-pull-requests-limit: 0` for every ecosystem). Dependabot *security* updates are
also off; that is a repository setting under Settings → Code security, not a file in the
repo, so it cannot be reviewed here.

Two things replace them:

- `.github/workflows/security-audit.yml` runs `npm audit --audit-level=high` for
  `server/` and `admin-crm/` on every push and pull request, and weekly on a schedule
  (Mondays 06:00 UTC). A high or critical advisory fails the job.
- A manual review once a month. Open the Security → Dependabot alerts tab, read every
  high and critical advisory, and either upgrade the package in a dedicated pull request
  or record here why it does not apply. Do the same for
  `npm audit` output on both workspaces if the workflow has been red for more than a
  week.

Upgrades are deliberately not automatic: this project pins a working set, and an
unreviewed bump to Expo, Mongoose or Express has broken the build before. A dependency
change is a normal pull request that must pass the same gates as any other.

Record each review in the table below so the next person can see when it last happened.

| Date | Reviewer | Advisories found | Action taken |
| --- | --- | --- | --- |
| _(none recorded yet)_ | | | |

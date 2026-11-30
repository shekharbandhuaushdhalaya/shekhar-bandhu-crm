# Backup and restore evidence record

Use one copy of this record for each scheduled recovery exercise and retain it with the release/operations evidence. Complete it with the database owner and business/data owner. Do not include credentials, connection strings, customer-identifying data or unredacted logs.

## Exercise details

| Field | Record |
|---|---|
| Exercise ID | `[ticket / change ID]` |
| Date and timezone | `[YYYY-MM-DD, timezone]` |
| Facilitator / operator | `[name or role]` |
| Independent reviewer | `[name or role]` |
| Application release SHA | `[commit SHA]` |
| MongoDB source version / tools | `[versions]` |
| Source environment identifier | `[non-secret environment/cluster label]` |
| Isolated target identifier | `[disposable cluster/database label]` |
| Result | `[PASS / FAIL / BLOCKED]` |

## Backup and off-host evidence

| Check | Evidence / value | Result |
|---|---|---|
| Backup timestamp and timezone | `[value]` | `[PASS/FAIL]` |
| Backup archive filename and size | `[value]` | `[PASS/FAIL]` |
| SHA-256 digest | `[digest]` | `[PASS/FAIL]` |
| Sidecar verification using `npm run verify:backup -- <archive>` | `[command result / log reference]` | `[PASS/FAIL]` |
| Off-host destination / failure domain | `[provider and non-secret location label]` | `[PASS/FAIL]` |
| Encryption at rest and in transit | `[mechanism and key owner; no key material]` | `[PASS/FAIL]` |
| Checksum re-verified after off-host transfer | `[digest and evidence reference]` | `[PASS/FAIL]` |
| Retention policy and expiry | `[policy reference]` | `[PASS/FAIL]` |
| Backup schedule / last successful run | `[schedule and monitoring evidence]` | `[PASS/FAIL]` |

## Isolated restore drill

Confirm the target is disposable, isolated from production and not receiving customer traffic before running any restore command.

| Check | Evidence / value | Result |
|---|---|---|
| Target cluster/database independently verified by second operator | `[review reference]` | `[PASS/FAIL]` |
| Source archive digest matches trusted backup inventory | `[inventory reference]` | `[PASS/FAIL]` |
| Restore command exit status | `[status and redacted log reference]` | `[PASS/FAIL]` |
| Restore duration | `[elapsed time]` | `[PASS/FAIL]` |
| Application starts against restored database | `[test/build evidence]` | `[PASS/FAIL]` |
| Login and tenant-isolation checks | `[test evidence]` | `[PASS/FAIL]` |
| Key collections and representative record counts | `[expected vs actual; no personal data]` | `[PASS/FAIL]` |
| Invoice/payment and financial-ledger consistency | `[validation evidence]` | `[PASS/FAIL]` |
| Inventory balance / ledger consistency | `[validation evidence]` | `[PASS/FAIL]` |
| Audit trail and manufacturing genealogy | `[validation evidence]` | `[PASS/FAIL]` |
| Index verification (`npm run verify:indexes`) | `[command result]` | `[PASS/FAIL]` |
| Cleanup of disposable target | `[approved cleanup reference]` | `[PASS/FAIL]` |

## Recovery objectives and operational ownership

| Item | Approved value / owner | Evidence or approval reference |
|---|---|---|
| Recovery Point Objective (RPO) | `[duration]` | `[approval]` |
| Recovery Time Objective (RTO) | `[duration]` | `[approval]` |
| Measured recovery point / data loss window | `[duration and source timestamp]` | `[calculation]` |
| Measured end-to-end recovery time | `[duration]` | `[timestamps]` |
| Backup frequency and retention | `[policy]` | `[policy reference]` |
| Point-in-time recovery / oplog coverage | `[enabled state and tested window, or N/A with rationale]` | `[provider evidence]` |
| Encryption and key custody owner | `[role/team; no secrets]` | `[policy reference]` |
| Monitoring and backup-failure alert owner | `[role/team]` | `[alert/test reference]` |
| Restore authorization / incident commander | `[role/team]` | `[approval reference]` |

## Findings and sign-off

- Deviations, missing evidence and risks: `[record]`
- Corrective actions, owners and due dates: `[record]`
- Evidence bundle location (access-controlled): `[link or record ID]`

| Sign-off | Name / role | Decision | Date |
|---|---|---|---|
| Database/service owner | `[value]` | `[approve/reject]` | `[date]` |
| Business/data owner | `[value]` | `[approve/reject]` | `[date]` |
| Independent reviewer | `[value]` | `[approve/reject]` | `[date]` |

## P3 acceptance criteria

P3 may be marked complete only when all of the following are evidenced:

1. A backup is successfully created, checksum-verified, copied to a separate failure domain and verified again after transfer.
2. A restore drill from that off-host copy succeeds in an isolated environment.
3. Application-level validation passes for tenant isolation, financial records, inventory, audit trail and manufacturing genealogy.
4. RPO, RTO, schedule, retention, point-in-time recovery posture, encryption/key ownership and operational approvers are documented and approved.
5. The completed evidence record and supporting logs/reports are retained in the approved access-controlled location.

A green CI run validates repository automation and tests; it does not satisfy these operational acceptance criteria. Never run a destructive restore against production as part of this exercise.

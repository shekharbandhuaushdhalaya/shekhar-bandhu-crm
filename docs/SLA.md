# SLA: availability, recovery and what happens when it breaks

These are **proposed commitments**. They are written from what the deployment can actually do
today, and each one is signed or changed by the owner in `SIGN_OFF_MATRIX.md` before go-live. A
target nobody signed is not an SLA.

## 1. Basis

- Two Render services: the API and the worker, both from `render.yaml`.
- Health check: `/api/ready` on both. A deploy that fails it is rolled back by Render.
- The API service has `autoDeployTrigger: "off"`; the worker deploys on checks passing. A change
  reaches production through a merged pull request, not through a push to a branch.
- Database: MongoDB. Backups are handled by the provider plan; the repository carries
  `server/scripts/drill-restore.js` to prove a restore works, and `server/scripts/prune-backups.js`
  to keep the backup set bounded.

## 2. Proposed commitments

| Commitment | Proposed | How it is measured |
|---|---|---|
| Monthly availability, business hours (09:00–21:00 IST) | 99.5% | Render's uptime view for `/api/ready` |
| Monthly availability, all hours | 99.0% | the same |
| Time to acknowledge a severity 1 (nobody can invoice) | 30 minutes | the support log in `SUPPORT_MATRIX.md` |
| Time to restore service after a severity 1 | 4 hours | the incident record |
| Recovery point (data lost at worst) | 24 hours | the last successful provider backup |
| Recovery time from a full database restore | 4 hours | a drill with `server/scripts/drill-restore.js` |
| Planned maintenance | outside 09:00–21:00 IST, announced 48 hours ahead | the release note |

## 3. What voids the commitment

- A change deployed outside the pull-request path.
- A ledger flag turned on without the accountant's sign-off on `CHARTERED_ACCOUNTS.md`.
- An incident caused by a device or network the firm controls (a shop's internet, a phone with no
  data).

## 4. What the firm promises in return

- Someone answers the support line in `SUPPORT_MATRIX.md` during business hours.
- Every severity 1 gets a written record of what happened and what changed, within five working
  days.
- No data is deleted to fix a problem. Corrections are reversals, and reversals are visible.

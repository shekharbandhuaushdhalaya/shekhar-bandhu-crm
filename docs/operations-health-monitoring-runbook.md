# Operations runbook: health, readiness and application signals

This runbook describes the signals currently exposed by the application. It is an operator aid, not proof that an external monitoring service, paging route or production alert has been configured.

## Health and readiness probes

| Probe | Expected response | Meaning | Suggested use |
|---|---|---|---|
| `GET /api/health` | HTTP 200 while the process can answer | Process liveness; includes database state, uptime, `version`, `commit` and request ID | Liveness probe and diagnostic dashboard |
| `GET /api/ready` | HTTP 200 when MongoDB is connected; HTTP 503 otherwise | Whether the instance can accept application traffic, plus the `workload` block below | Load-balancer/orchestrator readiness probe |

`commit` is `RENDER_GIT_COMMIT` (or `GIT_COMMIT`) and is the only answer to "which
build is answering?" that a person can trust; `version` is a hand-maintained
string.

When the database is connected, `/api/ready` also answers `workload`:

| Field | Meaning | Suggested alert |
|---|---|---|
| `lastAutomationRunAt` | newest `AutomationRule.lastRunAt` | — |
| `automationAgeMinutes` | minutes since that run | above 26 hours for the daily rules, if any rule is enabled |
| `deadJobs` | jobs that used every attempt | any increase; the event already reached the error sink |
| `queuedJobs` | jobs waiting | sustained growth means the worker is behind |

The `workload` queries are capped at 1.5 seconds each and their failure is reported
as `workload: { error }` without changing the 200/503 answer: the probe promises
that the database is reachable, not that the queue is empty.

The same response answers `schedulers`, one entry per scheduled job: every automation rule
type, the six-hourly expiry sweep and the daily digest.

| Field | Meaning |
|---|---|
| `name` | `automation:<rule type>`, `expiry-watch` or `daily-digest` |
| `lastRunAt` | the newest run this deployment recorded, or `null` |
| `ageSeconds` | seconds since that run, or `null` |
| `status` | `late` when the age is more than twice the job's interval, otherwise `ok` |

`late` never changes the readiness status code: the instance is ready, and a stale scheduler
is an alert for a person, not a reason to take it out of service. `lastRunAt` is `null` for the
expiry sweep and the digest because neither records a run time today — nothing persists it
after the scheduler lock is released — so a `null` there means "no record", not "never ran".
A scheduler that has never recorded a run is reported `ok`, because a fresh deployment has
not run anything yet and must not page on its first day.

The health endpoint deliberately remains HTTP 200 when MongoDB is disconnected so an orchestrator does not restart a live process solely because its dependency is temporarily unavailable. Readiness is the dependency-aware signal and must be used to keep an unready instance out of service.

Both endpoints are registered under `/api`. They are not authentication-protected in the current server configuration. Keep their response limited to operational metadata; do not add credentials, connection strings, tenant data or internal topology.

## Structured application logs

HTTP requests are emitted as one JSON object per line with:
- `timestamp`, `level`, `event`
- HTTP `method`, query-free `path`, `status`, `responseTimeMs`
- `requestId` for correlation with the response `X-Request-ID` header

Application error logs include request ID, method and path. Avoid logging authorization headers, cookies, raw request bodies, query strings, OTPs, tokens, patient/customer information or other personal data. Treat log storage and access as production-sensitive.

Forward stdout/stderr to the platform log collector. Retain logs according to the organization's approved retention and access policy. Alerting and log aggregation must be configured in the hosting/monitoring platform; the application repository does not itself provision those services.

## Suggested alert conditions

Nothing below has been agreed with the owner yet. These are suggested starting numbers,
each marked **owner confirms**, chosen so a normal busy day for one firm does not page anybody:

- Readiness returns 503 for more than 2 consecutive probe intervals or for 1 minute.
- Health endpoint is unreachable from the monitoring network.
- HTTP 5xx rate above **2%** for 5 minutes (**owner confirms**).
- p95 request latency above **1.5 s** for 10 minutes (**owner confirms**).
- Any scheduler reporting `late` for 15 minutes (**owner confirms**).
- Dead-letter jobs above **0** for 15 minutes (**owner confirms**).
- Database size above **80%** of the plan (**owner confirms**).
- Tracker events above 20 per minute for 5 minutes (**owner confirms**).
- Process restarts, fatal process events, or graceful-shutdown timeouts occur unexpectedly.
- MongoDB connection failures or repeated readiness flaps occur.

A single transient 503 should be visible but need not automatically page. Route critical alerts to the on-call owner with service, environment, build version, timestamp and request/correlation IDs where available.

### Error-rate alert

`utils/errorTracking.js` ships one JSON event per unhandled error to
`ERROR_TRACKING_WEBHOOK` — every 500 from the central error handler, plus every
`unhandledRejection` and `uncaughtException` — capped at 20 events a minute so an
error storm cannot become a webhook storm. That cap is the reason this alert is
counted on the collector, not on the sender.

A repeated signature is sent once per minute: the last-seen time per fingerprint is
kept in the shared store (`REDIS_URL`), so two instances do not alert twice for the
same crash. Without `REDIS_URL` the window is per process, which is the same
single-instance assumption the server refuses above one worker.

Configure one alert on the collector that receives those events:

| Field | Value |
|---|---|
| Condition | Count of `level: "error"` events, grouped by `release`, exceeds 20 in any 5-minute window |
| Secondary condition | Any event with `event: "unhandled_rejection"` or `event: "uncaught_exception"`, which means the process died or was about to |
| Group by | `release`, `path`, `name` |
| Notify | the on-call owner, with `requestId` and `release` in the payload |
| Silence | a deploy that changes `release` starts a clean window; do not silence across releases |

Two things the alert must not do. It must not fire on the 20-events-a-minute cap
being reached — that means the tracker dropped events, and the correct response is
to read the process log for `[error-tracking] event budget exhausted`, not to page
twice for the same storm. And it must not treat a missing webhook as zero errors:
when `ERROR_TRACKING_WEBHOOK` is unset, `reportError` returns before sending, so
the collector sees nothing and an absence of events proves nothing. Confirm the
webhook is set in the environment before trusting a quiet graph.

Set `APP_VERSION` (or leave it empty and let Render's `RENDER_GIT_COMMIT` fill
`release`) so the alert can be pinned to a build.

### What reaches the sink, and from where

| Source | Event | Added by |
|---|---|---|
| Any 5xx through the central error handler | `method` = the request's method | `src/errorMiddleware.js` |
| A job that used every attempt | `name: "JobFailure"`, `requestId: "job:<id>"` | `services/jobQueue.js` |
| `unhandledRejection`, `uncaughtException` | `event` names the hook | `utils/processErrorHandlers.js` |
| A crashed screen in the app | `method: "CLIENT"`, plus `screen`, `platform`, `appVersion`, `componentStack` | `POST /api/client-errors`, sent by `admin-crm/utils/crashReporter.ts` |

The screen-report route is unauthenticated by design, because a crash can happen on
the login screen before a token exists. It is rate limited to 30 a minute per
address, capped at 16 kB, and accepts only the seven fields in
`clientErrorSchema`; nothing from the request is stored.

### Proving the alert path end to end

1. Set `ERROR_TEST_ENDPOINT=true` on one service and redeploy.
2. Sign in as an owner, open the browser console, and run
   `fetch('/api/system/diagnostics/test-error', { method: 'POST', headers: { Authorization: 'Bearer ' + <token>, 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: 'raise-a-500' }) })`.
   Without that body the route answers 400 and raises nothing, so a stale tab or a
   repeated request cannot put a fake 500 in the sink and page whoever is on call.
3. Confirm the 500, the log line, the event at the collector, and the alert.
4. Set `ERROR_TEST_ENDPOINT=false` and redeploy. The route then answers 404, and
   `observabilityWiring.test.js` asserts that it does.

### Suggested thresholds (owner confirms)

The bullets above say "agreed"; nothing has been agreed yet. These are starting numbers for a
single-instance deployment serving one firm, chosen so that a normal busy day does not page
anybody. **Owner confirms** each one before the monitor is switched on, and the numbers are
revisited after the first month of real traffic.

| Signal | Suggested threshold | Why this number | Owner confirms |
|---|---|---|---|
| HTTP 5xx rate | more than 2% of requests over 5 minutes | Low enough that a broken release pages, high enough that one firm's morning does not | ☐ |
| p95 latency, `GET /api/health` and `/api/ready` | above 300 ms for 5 minutes | These handlers touch the database once; anything slower is the database, not the route | ☐ |
| p95 latency, list endpoints | above 800 ms for 10 minutes | The paging caps keep these queries small; 800 ms means an index is missing | ☐ |
| p95 latency, all requests | above 1.5 s for 10 minutes | Above this the app reads as broken to a counter user | ☐ |
| p95 latency, dashboard and reports | above 1,500 ms for 10 minutes | These aggregate several collections; slower than this reads as "the app is broken" | ☐ |
| Latency drift | p95 above twice the same hour yesterday, for 10 minutes | Catches a regression that is still under the absolute number | ☐ |
| Job lag | any scheduler `late` for 15 minutes | `late` already means older than twice the interval, so this is two missed runs, not one | ☐ |
| Dead-letter count | more than 0 for 15 minutes | One dead job is a bug; a queue of them is an outage | ☐ |
| Job failure rate | more than 3 failures of the same job name in an hour | Distinguishes a broken job from a flaky one | ☐ |
| Readiness | 503 on two consecutive probes | Matches the probe interval; one 503 is a deploy | ☐ |
| Process restarts | more than 1 in an hour, or any `uncaught_exception` event | Render restarts are rare; a loop of them hides a crash | ☐ |
| Database size | above 80% of the plan limit, or growth above 10% in a week | Buying headroom after the disk is full is not a plan | ☐ |
| Memory | above 85% of the instance for 10 minutes | The heap flag is 5 GB on a 2 GB instance in staging; watch it before production | ☐ |
| Error-tracking silence | no events for 24 hours while traffic continues | When `ERROR_TRACKING_WEBHOOK` is unset the collector sees nothing, and silence looks like health | ☐ |
| Tracker events | above 20 per minute for 5 minutes | The sender caps itself at 20 a minute, so a sustained 20 means the cap is being hit | ☐ |

The error-tracking silence row is the one that matters most and is easiest to forget: a quiet
error graph is evidence only after the webhook is known to be set.

## Startup and shutdown behavior

1. Production configuration is validated before the server starts; missing required configuration causes startup failure.
2. The application connects to MongoDB before listening for HTTP traffic. In production, an initial connection failure exits the process with a non-zero status. The platform should restart it according to the deployment policy.
3. After a successful connection, the application initializes scheduled tasks and starts listening; the worker starts with the application.
4. `SIGTERM` and `SIGINT` stop the worker, close the HTTP listener, and close the MongoDB connection. A 10-second shutdown deadline forces a non-zero exit if graceful shutdown stalls.
5. An unhandled promise rejection is logged as a fatal structured event and initiates graceful shutdown. An uncaught exception is logged and exits immediately with status 1. The process supervisor should restart the instance and alert the operator.

Do not use application startup as a substitute for controlled production migrations. Keep `RUN_STARTUP_MIGRATIONS` disabled in production and run approved migrations as a separately reviewed release step.

## First-response checklist

1. Check the hosting provider's deployment state, instance restart history and recent release SHA.
2. Compare `/api/health` and `/api/ready`; capture response status, `version`, uptime and request ID.
3. Inspect structured logs around the first failure using timestamp, request ID and build version. Redact sensitive values before sharing logs.
4. Check MongoDB provider status, network access, connection limits and credentials through the approved secret manager; never paste secrets into tickets or chat.
5. If a new release correlates with the incident, follow the approved rollback procedure and verify readiness after rollback.
6. Escalate data-integrity, tenant-isolation, financial posting, QC or manufacturing genealogy issues to the designated domain owner. Do not manually edit production records to restore service.

## Automated production deployment alerts

The repository workflow `.github/workflows/production-health-alerts.yml` provides an automated baseline:

- Runs every 5 minutes after the workflow is merged to the default branch, and supports manual runs. It does not run production probes from feature-branch pushes.
- Checks API liveness (`/api/health`), API readiness/MongoDB (`/api/ready`), the admin frontend, and the public website.
- Retries each endpoint up to three times before declaring it unhealthy.
- Opens one deduplicated GitHub issue labelled `production-alert` when any probe remains unhealthy; it comments on and closes that issue after all probes recover.
- Watches `Project quality checks`, `Dependency and secret security checks`, and `CodeQL security analysis` on `main`. A failed release-gate workflow opens a deployment-blocked alert; a later successful run resolves it. Production deploys are promoted by hand (`autoDeployTrigger: "off"`), so a green quality gate is a prerequisite for a release rather than the release itself; staging is the only service that deploys automatically. See `docs/RELEASE_AND_ROLLBACK.md`.

The monitor defaults to the backend service hostname declared by the Render blueprint (`shekhar-bandhu-crm-api`) and the admin frontend URL recorded in the repository's environment examples. The public website probe is opt-in because the configured custom hostname did not resolve from the GitHub-hosted monitor during the pre-release smoke test. Set repository variables to override defaults or enable the public-site probe without changing source:

| Repository variable | Default |
|---|---|
| `PRODUCTION_API_BASE_URL` | `https://shekhar-bandhu-crm-api.onrender.com/api` |
| `PRODUCTION_ADMIN_URL` | `https://shekhar-bandhu-crm.vercel.app` |
| `PRODUCTION_PUBLIC_SITE_URL` | Optional; set only to the confirmed live public-site URL |

GitHub issue notifications are the configured alert destination in this implementation. Ensure the production operator/on-call account is subscribed to repository issue notifications and that repository notification delivery is enabled. The monitor does not send email, SMS or phone pages, and it does not query the Render control-plane API; configure Render's native deploy notifications separately if those are required. A health probe detects an unhealthy deployed service, while the quality-workflow alert detects a release blocked before deployment.

## Configuration and ownership still required

Before release, confirm the repository variables match the active production URLs, verify the on-call account receives GitHub issue notifications, record the named alert owner and rollback owner, and configure any required Render-native email/pager notifications. The repository workflow is an automated health/deployment-gate alert baseline, not a substitute for named human ownership or a separately managed paging service.

Before release, record the actual hosting platform, probe paths/intervals/timeouts, restart policy, log destination/retention, alert thresholds, on-call contacts, incident channel and rollback owner in the deployment record. Those environment-specific settings are intentionally not guessed here.

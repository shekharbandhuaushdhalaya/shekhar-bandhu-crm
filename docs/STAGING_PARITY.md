# Staging parity

Staging exists to rehearse production, not to be a second development environment. It runs the same
image, the same `NODE_ENV=production` code path and the same migrations, against a database that may
be reset. A config mistake should fail there before it fails in front of the office.

That claim is only worth as much as the differences are known. This page records them.

## What was measured

```
$ python3 - <<'PY'   # render.yaml, both web services, env vars by key
production keys: 54    staging keys: 35
keys only production declares: 19
keys only staging declares: 0
keys both declare with different values: 0
PY
```

Nineteen differences, in three groups.

### 1. Sixteen credentials and sender identities (deliberate)

`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_NUMBER`, `RESEND_API_KEY`, `EMAIL_FROM`,
`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `COURIER_WEBHOOK_SECRET`,
`GEMINI_API_KEY`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`,
`META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI`.

Staging must not send a real message, take a real payment or write to the production media account.
A staging deploy holding these would be a way to bill a customer from a test.

The consequence is stated plainly: **staging does not rehearse the send paths**. It rehearses
everything that leads up to them, and the four modes that decide whether a send is refused
(`CONSENT_ENFORCEMENT`, `DLT_TEMPLATE_MODE`, `MFA_ENFORCEMENT`, `CREDIT_CONTROL_MODE`) are declared
in both services with the same value, so a mode that is wrong fails identically in both.

### 2. Three behaviour keys (parity today, by coincidence)

`ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL_DAYS`, `WORKER_POLL_MS` — production declares them, staging
does not.

This looks like a drift and is not one *yet*, because production declares the values the code already
defaults to:

| Key | Production | Code default (`server/src/config.js`) |
|---|---|---|
| `ACCESS_TOKEN_TTL` | `30m` | `process.env.ACCESS_TOKEN_TTL \|\| '30m'` |
| `REFRESH_TOKEN_TTL_DAYS` | `30` | `positiveInt('REFRESH_TOKEN_TTL_DAYS', 30)` |
| `WORKER_POLL_MS` | `2000` | `positiveInt('WORKER_POLL_MS', 2000)` |

So staging runs a 30-minute access token, a 30-day refresh token and a 2-second worker poll today.
The first time production is tuned — a shorter access token, a slower poll — staging silently keeps
the default and stops rehearsing production.

That is the whole of decision **D-F**, and it is answered by making the coincidence a test rather
than a paragraph: `server/__tests__/renderBlueprint.test.js` asserts each production value equals the
code default that staging inherits. When someone tunes production, that test fails and names the
key. The answer then is either to declare the key in staging too, or to accept the divergence in
this table — but it cannot happen unnoticed.

**D-F: leave `render.yaml` alone.** The three keys are equal by value today; declaring them in
staging would duplicate a number that has one source. The test holds the equality instead.

### 3. The pre-deploy guard (a real difference)

| Service | `preDeployCommand` |
|---|---|
| production | `node scripts/pre-deploy-guard.js && npm run migrate:production && npm run verify:indexes` |
| staging | `npm run migrate:production && npm run verify:indexes` |

Staging skips `pre-deploy-guard.js`, which checks that a recent backup exists before migrating. The
guard is a no-op unless `REQUIRE_RECENT_BACKUP=true`, and staging has no backup schedule to point it
at, so running it there would rehearse a check that cannot fire.

What that costs: the guard's own behaviour is covered by `server/__tests__/preDeployGuard.test.js`,
not by a staging deploy. What it does not cost: the migration and index steps, which are the parts
that can actually break a deploy, run in both.

## What staging does not rehearse

Written down so nobody assumes otherwise:

- **Real sends.** No SMS, email, payment, courier callback or Meta call (see §1).
- **The backup guard.** See §3.
- **The retention purge.** It is a cron on `branch: main` with its own service; staging has no
  equivalent, so a purge that deletes too much is found in production or not at all. The script
  demands `ALLOW_DESTRUCTIVE_DATA_SCRIPT=YES` and writes a `ScheduledJobRun` row per run.
- **Production volume.** Query plans that are fine on a staging copy are not evidence about
  production. `docs/PERFORMANCE_QUERY_INVENTORY.md` records the queries; only production measures
  them.

## Deploy triggers

| Service | Trigger | Why |
|---|---|---|
| production | `off` | A green pipeline says the commit compiles, not that the release was approved. See `docs/RELEASE_AND_ROLLBACK.md`. |
| staging | `checksPass` | Staging is the one service that may deploy on green: it exists to be broken. |

## Runtime metadata

The runtime is named in three places and all three agree on Node 24:

```
server/Dockerfile   FROM node:24-alpine@sha256:0b019592...
.github/workflows   node-version: 24 (six jobs)
server/package.json "engines": { "node": ">=24 <25", "npm": ">=11 <13" }
admin-crm/package.json  the same range
```

`engines` used to read `"npm": ">=11 <12"`. The npm that ships with Node 24.22 is 12.x, so a
developer on a current Node was outside the declared support while the full gate set passed on that
npm. The range now names both ends that are actually exercised: npm 11 in CI, npm 12 in the
development container. The lockfile is version 3, which both write and read.

`scripts/check-package-manager.cjs` reads this range rather than comparing majors with the
`packageManager` pin, which is what made a supported npm 12 fail the check while the declared
support said it was fine. The pin names the npm that wrote the lockfile and is printed when it
differs; the range is the contract and is what the check enforces, in both packages and at the
root. When the range moved to `<13` the two lockfile mirror entries did not move with it
(`admin-crm` still said `<12`, `server` had no entry at all), so a `--package-lock-only` run under
npm 12 rewrote them; the diff was the engines block and nothing else, which is the evidence that
the two npm majors resolve the same tree.

`renderBlueprint.test.js` holds this: the image major, every CI job's major and the declared range
must agree, and both packages must declare the same range.

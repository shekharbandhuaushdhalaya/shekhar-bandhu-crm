# Load test

Nine flows the counter and the field force use, driven against a local server, with p50/p95/p99
and an error rate for each. It exists so that "the app feels slow" becomes a number with a date
on it, and so a query that starts scanning a collection is caught by a person before it is caught
by a customer.

Nothing here runs against a real deployment. `scripts/seed-load.js` refuses any database that is
not localhost, 127.0.0.1, ::1 or an in-memory server it starts itself, and `scripts/loadtest.js`
refuses any base URL that is not localhost, 127.0.0.1 or ::1. Neither guard has an off switch,
because a load test pointed at production is an outage with a stopwatch attached.

## How to run it

Two terminals, from `server/`.

```sh
# 1. A database with data, and the credentials the test signs in with.
node scripts/seed-load.js --memory --replset --hold
#    prints {"mongoUri": ..., "mrId": ..., "email": ..., "password": ...} and stays alive

# 2. The server, pointed at that database.
MONGODB_URI="<mongoUri>" PORT=4055 \
  API_RATE_LIMIT_PER_MINUTE=100000 \
  AUTHENTICATED_USER_RATE_LIMIT_PER_MINUTE=100000 \
  node server.js

# 3. The test.
npm run loadtest -- --base-url http://127.0.0.1:4055 --mr-id <mrId> --rate 5 --duration 25 --connections 2
```

`--replset` is not optional if the MR visit scenario is wanted: that route opens a transaction,
and a standalone `mongod` has none. The in-memory replica set of one is the smallest local
database that can run every measured flow.

The two rate limits are raised because they are configuration, not code: at the defaults
(300 a minute at the edge, 240 a minute per signed-in user) a single-client load test measures the
limiter. The firm limiter is hard-coded at 600 a minute, so `--rate 5` is chosen to stay under it;
`--rate 20` would measure 429s instead.

`npm run loadtest` prints JSON and nothing else, so a run can be saved and compared:

```sh
npm run loadtest -- --base-url http://127.0.0.1:4055 --mr-id <mrId> --rate 5 --duration 25 > /tmp/loadtest.json
node scripts/check-perf-budget.js --results /tmp/loadtest.json
```

`--only <scenario>` runs one scenario. `--count <n>` sends a fixed number of requests instead of
running for a duration, which is the only way to measure a route behind a limiter:

```sh
# 4. Login. Twenty a minute is hard-coded, so a timed run measures the limiter.
npm run loadtest -- --base-url http://127.0.0.1:4055 --only login --count 20 --rate 1
```

## Machine and dataset

Both fields are part of the result. A p95 without them is a rumour.

| Field | Value |
|---|---|
| Machine | 4 vCPU AMD EPYC 9B14, 15 GB RAM, container |
| Node | v24.22.3 |
| Database | `mongodb-memory-server` replica set of one (wiredTiger), in-process, on the same host |
| Dataset | 40 customers, 60 items, 400 sale invoices, 200 MR visits over 60 days |
| Load | 5 requests a second, 2 connections, 25 seconds per scenario (125 samples each) |
| Server | `node server.js`, `NODE_ENV=development`, edge and per-user limiters raised |

The dataset is smaller than the defaults in `scripts/seed-load.js` (400 customers, 800 items,
12,000 invoices, 6,000 visits, 365 days) because a full-size seed on a 4 vCPU container spends
more time seeding than testing. The consequence is stated where it matters: the list endpoints
below read a small collection, so their numbers are the route's fixed cost, not the cost of
scanning a year of invoices.

## Results

Measured on the machine above, with the dataset above. `errorRate` is the share of responses with
a status of 400 or worse, including connection errors and timeouts.

| Scenario | Request | p50 (ms) | p95 (ms) | p99 (ms) | Error rate | Samples |
|---|---|---|---|---|---|---|
| `order-list` | `GET /api/orders` | 2.46 | 4.77 | 11.02 | 0 | 125 |
| `invoice-create` | `POST /api/invoices/purchases` | 8.70 | 11.88 | 24.61 | 0 | 125 |
| `stock-list` | `GET /api/inventories` | 1.68 | 3.54 | 5.11 | 0 | 125 |
| `trial-balance` | `GET /api/accounting/trial-balance` | 2.04 | 4.08 | 5.39 | 0 | 125 |
| `mr-visit-log` | `POST /api/medical-reps/:mrId/visits` | 6.03 | 9.67 | 19.13 | 0 | 125 |
| `dashboard` | `GET /api/dashboard/stats` | 3.39 | 5.79 | 8.42 | 0 | 125 |
| `reports` | `GET /api/analytics/digests/daily-sales` | 3.51 | 5.58 | 9.20 | 0 | 125 |
| `consent-shadow-report` | `GET /api/consents/shadow-report` | 1.78 | 3.54 | 5.09 | 0 | 125 |
| `login` | `POST /api/auth/login` | 85.15 | 104.45 | 110.08 | 0 | 20 |

**Why login is measured in count mode.** `authLimiter` is hard-coded at 20 requests a minute, so
at any rate a timed run can produce, the 21st request in a minute is a 429: the 174.6 ms p95 the
first run reported was the limiter's answer time, not the route's. `--count 20 --rate 1` sends
exactly twenty, one a second, and every sample is the route. One a second is also autocannon's
minimum pace, which happens to be the limiter's own rate — twenty requests in twenty seconds.

Measured 2026-12-10: p50 85.15, p95 104.45, p99 110.08, error rate 0 over 20 samples. The same
command with `--count 25` returns five 429s (error rate 0.20), which is the limiter working, not
a slow route.

Eighty-five milliseconds is bcrypt, not the database. The route hashes the supplied password
before it looks at anything, and that is the cost of the security posture — now a number with a
ceiling instead of a note.

**What the empty collections mean.** The seed writes customers, items, invoices and visits, and
nothing else. `order-list` and `stock-list` therefore read an empty collection, and `dashboard`
and `trial-balance` aggregate over mostly empty ones. Their numbers are the floor a route costs
before any data, which is why the budgets below are tight: a regression that adds a query will
break them, but a slow scan over a year of data will not show up here until the seed grows.

## Query plans

`explain('executionStats')` on the two reads that dominate the slowest flows, run against the
same database after the load test.

| Flow | Query | Plan | Docs / keys examined | Reading |
|---|---|---|---|---|
| `invoice-create` | `find({type:'purchase', invoiceNo, supplierName})` — removed by T3 | `FETCH` over `IXSCAN` on `type_1_date_-1` | 0 returned, 127 examined at seed size; 4,000 examined at 12,000 invoices | Index scan, not a collection scan, but not selective: the invoice number and supplier are not in the index that was chosen, so every purchase invoice of the firm is walked to answer "does this one exist". The partial unique index `(firmId, invoiceNo, supplierName)` could not be chosen: the tenant plugin's partial filter says `firmId: {$type:'objectId'}`, which `firmId: <id>` does not syntactically imply. The query is gone — the insert is now the check, and the duplicate returns as `E11000` from the index that already enforced it |
| `mr-visit-log` | `find({name: /Load Doctor 0001/i})` | `COLLSCAN` | 2 returned, 2 examined | A collection scan, but the collection holds 2 documents in this dataset. The query is an unanchored, case-insensitive regex, which no index can serve — an index on `name` would not be chosen for it. Fixing it means changing the match (anchored, or an exact normalised key), which is a product decision |
| `dashboard` | `aggregate([{$group: {_id:'$stage', ...}}])` | `COLLSCAN` | 0 documents | The contacts collection is empty in this dataset, so the plan says nothing about production. Not measured, not fixed |

No index was added. The scan that remains is a two-document collection and an empty one, and the
index scan is gone because the query behind it is gone. What the T3 change shows is that a
missing index was not the problem: the index was there, the planner could not prove the query
matched its partial filter, and the cheapest correct fix was to stop asking the question twice.

## Budget

`server/perf-budget.json` holds one p95 ceiling per measured scenario, set to the measurement
rounded up to the next whole millisecond. The one exception is `login`, which is bcrypt-bound and
moves with the scheduler: 104.45 measured, 120 budgeted, because a ceiling that fails on noise
teaches people to ignore ceilings.

An entry may carry `"mode": "count"`. The checker compares a measurement only against a budget of
the same mode, because a timed run of `login` measures the limiter and would fail such a budget
every time for a reason that is not the route's speed. `scripts/check-perf-budget.js --results <file>` compares
a run against it and exits 1 on a breach.

Each entry also records the `samples` its ceiling was cut from, and the file records the shape of
the whole baseline run (`baselineRun`: 25 seconds, 2 connections, 5 a second, 9 scenarios). A
report that does not match is **reported as not judged and does not fail**: exit 0, every row
`"not judged"`, and a `notComparable` line saying why — a 10s run, or 2 of 9 scenarios. The output
always carries `judged` and `notJudged` counts, so a run that judged nothing cannot read as a pass.

Why the length is part of the number: a p95 is a position in a sorted list. With 125 samples it is
the seventh-worst; with 50 it is the third-worst. A ten-second run therefore reports breaches that a
longer run of the same route does not, and the ceiling gets blamed for the run's length. Measured on
2026-12-23, same server, same seed, one run after the other:

| Run | `stock-list` p95 | `mr-visit-log` p95 | Verdict |
|---|---|---|---|
| 10s, 50 samples | 4.74 | 23.42 | 6 breaches |
| 25s, 125 samples | 3.57 | 8.85 | 2 breaches |

The routes did not change between those rows. Two of the six breaches disappeared because the run
got longer, which is the whole argument for refusing to judge a short one. `--only` runs are for
exploring for the same reason: in a full run `invoice-create` measured 15.83 and 11.65; run alone it
measured 11.35, 11.20 and 10.34. The sequence is part of the measurement.

The rule: a budget may be lowered whenever a measurement beats it, and raised only with
`raisedBecause` filled in. The checker enforces that — a `p95Ms` above `previousP95Ms` with an
empty reason fails — because a ceiling that drifts upward records nothing.

One ceiling was raised on 2026-12-23, and it is the only one: `dashboard` from 6ms to 8ms, with the
reason in the file. Five measurements on the same machine spec bracketed it at 5.96 to 6.94
(two in a full sequence, three alone), so a 6ms ceiling failed about half the time for a reason that
is not a regression. Eight keeps one whole band of headroom and still catches a scan, which costs
tens of milliseconds. Nothing else moved: the other eight ceilings held.

### Rechecked on 2026-12-23

The kit was run again on the machine in the table above (4 vCPU AMD EPYC 9B14, 15 GB, Node v24.22.3),
same seed, same flags, two full 25-second runs:

| Scenario | Budget | Run A | Run B |
|---|---|---|---|
| `order-list` | 5 | 4.00 | 4.26 |
| `invoice-create` | 12 | 15.83 | 11.65 |
| `stock-list` | 4 | 3.57 | 3.89 |
| `trial-balance` | 5 | 4.72 | 3.88 |
| `mr-visit-log` | 10 | 8.85 | 11.94 |
| `dashboard` | 8 (was 6) | 6.15 | 6.11 |
| `reports` | 6 | 5.55 | 5.45 |
| `consent-shadow-report` | 4 | 3.42 | 3.47 |
| `login` | 120 (count) | not judged | not judged |

Across the two runs, `invoice-create` breached once and `mr-visit-log` once, and neither breach
repeated: the isolated repeats put `invoice-create` at 10.34–11.35 and `mr-visit-log` at 8.50–8.72.
A ceiling that one run misses and the next meets is measuring the sequence, not the route, and
raising one on that evidence would record nothing. So those two stayed where they were, and what
changed was the checker, not the number.

It is deliberately not a CI gate. A shared runner's timing is not the machine's timing, and a
budget that fails on a busy build machine is a budget people learn to ignore.

#!/usr/bin/env node
/**
 * Drives the nine flows the counter and the field force use, against a local server, and
 * prints p50/p95/p99 and the error rate for each as JSON.
 *
 *   node scripts/loadtest.js --base-url http://127.0.0.1:4000
 *   node scripts/loadtest.js --base-url http://127.0.0.1:4000 --duration 30 --connections 20
 *   node scripts/loadtest.js --base-url http://127.0.0.1:4000 --only login --count 20 --rate 0.3
 *
 * `--count` sends a fixed number of requests instead of running for a duration. A route behind
 * a limiter — /api/auth allows 20 a minute — cannot be measured by a timed run: every sample
 * after the twentieth is the limiter's answer time, not the route's. Send twenty, paced.
 *
 * It refuses any base URL that is not localhost, 127.0.0.1 or ::1. A load test pointed at
 * a real deployment is an outage with a stopwatch attached.
 *
 * The percentiles are computed from the response times autocannon reports for every
 * response, because autocannon's own summary offers p97.5 and not p95.
 */
const { URL } = require('node:url');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
const DEFAULT_BASE_URL = 'http://127.0.0.1:4000';
const DEFAULT_EMAIL = 'loadtest@example.test';
const DEFAULT_PASSWORD = 'LoadTest-Password-1';

function assertLocalBaseUrl(baseUrl) {
  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new Error(`refusing "${baseUrl}": not a URL. Nothing was sent.`);
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `refusing ${host}: a load test only runs against localhost, 127.0.0.1 or ::1. ` +
        'Point it at a local server, or measure the real one with its own monitoring. Nothing was sent.'
    );
  }
  return parsed;
}

function parseArgs(argv) {
  const options = {
    baseUrl: DEFAULT_BASE_URL,
    duration: 10,
    connections: 10,
    email: DEFAULT_EMAIL,
    password: DEFAULT_PASSWORD,
    mrId: '',
    only: '',
    rate: 0,
    count: 0,
    token: '',
  };
  const valueFlags = {
    '--base-url': 'baseUrl',
    '--email': 'email',
    '--password': 'password',
    '--mr-id': 'mrId',
    '--only': 'only',
    '--token': 'token',
  };
  const numberFlags = {
    '--duration': 'duration',
    '--connections': 'connections',
    '--rate': 'rate',
    '--count': 'count',
  };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (valueFlags[flag]) {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) throw new Error(`${flag} needs a value`);
      options[valueFlags[flag]] = value;
      index += 1;
      continue;
    }
    if (numberFlags[flag]) {
      const parsed = Number(argv[index + 1]);
      if (!Number.isFinite(parsed) || parsed <= 0) throw new Error(`${flag} needs a positive number`);
      options[numberFlags[flag]] = parsed;
      index += 1;
      continue;
    }
    throw new Error(`unknown argument ${flag}`);
  }
  return options;
}

function scenarios(options) {
  const visitBody = {
    doctorName: 'Load Doctor 0001',
    clinicName: 'Load Clinic',
    city: 'Load City',
    purpose: 'promotion',
    visitType: 'doctor',
    outcome: 'interested',
    notes: 'load test visit',
  };
  return [
    {
      name: 'login',
      method: 'POST',
      path: '/api/auth/login',
      body: { email: options.email, password: options.password },
      anonymous: true,
    },
    { name: 'order-list', method: 'GET', path: '/api/orders' },
    {
      name: 'invoice-create',
      method: 'POST',
      path: '/api/invoices/purchases',
      body: {
        type: 'purchase',
        supplierName: 'Load Supplier',
        amount: 1500,
        items: [{ name: 'Load Product 0001', qty: 10, boxes: 1, packing: 10, rate: 150 }],
      },
    },
    { name: 'stock-list', method: 'GET', path: '/api/inventories' },
    { name: 'trial-balance', method: 'GET', path: '/api/accounting/trial-balance' },
    {
      name: 'mr-visit-log',
      method: 'POST',
      path: `/api/medical-reps/${options.mrId}/visits`,
      body: visitBody,
      needs: 'mrId',
    },
    { name: 'dashboard', method: 'GET', path: '/api/dashboard/stats' },
    { name: 'reports', method: 'GET', path: '/api/analytics/digests/daily-sales' },
    { name: 'consent-shadow-report', method: 'GET', path: '/api/consents/shadow-report' },
  ];
}

function percentile(sorted, fraction) {
  if (!sorted.length) return null;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return sorted[index];
}

function summarise(times, failures) {
  const sorted = [...times].sort((a, b) => a - b);
  const total = times.length;
  return {
    requests: total,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99),
    errorRate: total ? Number((failures / total).toFixed(4)) : null,
  };
}

async function signIn(baseUrl, email, password) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.token) {
    throw new Error(`could not sign in as ${email}: ${res.status} ${body.error || ''}`.trim());
  }
  return body.token;
}

async function runScenario(autocannon, baseUrl, scenario, { token, duration, connections, rate, count }) {
  const headers = { 'content-type': 'application/json' };
  if (!scenario.anonymous) headers.authorization = `Bearer ${token}`;

  const times = [];
  let failures = 0;
  const result = await new Promise((resolve, reject) => {
    const instance = autocannon(
      {
        url: `${baseUrl}${scenario.path}`,
        method: scenario.method,
        headers,
        body: scenario.body ? JSON.stringify(scenario.body) : undefined,
        connections,
        ...(count ? { amount: count } : { duration }),
        ...(rate ? { overallRate: rate } : {}),
      },
      (err, summary) => (err ? reject(err) : resolve(summary))
    );
    // autocannon 9 dropped the per-run onResponse option; the instance event carries the
    // same response time for every response, which is what the percentiles are cut from.
    instance.on('response', (_client, statusCode, _resBytes, responseTime) => {
      times.push(responseTime);
      if (statusCode >= 400) failures += 1;
    });
  });
  failures += (result.errors || 0) + (result.timeouts || 0);
  const summary = summarise(times, failures);
  return count ? { ...summary, mode: 'count', amount: count } : summary;
}

async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  assertLocalBaseUrl(options.baseUrl);
  const autocannon = require('autocannon');

  const selected = scenarios(options).filter((scenario) => !options.only || scenario.name === options.only);
  // Signing in is itself a request to /api/auth, and in count mode against the login route that
  // request would be one of the twenty the limiter allows.
  const needsToken = selected.some((scenario) => !scenario.anonymous && !(scenario.needs && !options[scenario.needs]));
  const token = needsToken ? options.token || (await signIn(options.baseUrl, options.email, options.password)) : '';
  const report = {
    baseUrl: options.baseUrl,
    durationSeconds: options.duration,
    connections: options.connections,
    ratePerSecond: options.rate || null,
    countMode: options.count || null,
    scenarios: {},
  };

  for (const scenario of selected) {
    if (scenario.needs && !options[scenario.needs]) {
      report.scenarios[scenario.name] = { skipped: `no --${scenario.needs.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)} given` };
      continue;
    }
    report.scenarios[scenario.name] = await runScenario(autocannon, options.baseUrl, scenario, {
      token,
      duration: options.duration,
      connections: options.connections,
      rate: options.rate,
      count: options.count,
    });
  }

  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  return report;
}

if (require.main === module) {
  main().catch((err) => {
    process.stderr.write(`${err.message}\n`);
    process.exit(1);
  });
}

module.exports = { assertLocalBaseUrl, parseArgs, scenarios, percentile, summarise, main, LOCAL_HOSTS };

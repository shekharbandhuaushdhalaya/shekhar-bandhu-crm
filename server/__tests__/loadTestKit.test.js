const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const { DEFAULTS, assertLocalUri, parseArgs, parseMongoUri } = require('../scripts/seed-load');
const { assertLocalBaseUrl, percentile, summarise, parseArgs: parseLoadtestArgs } = require('../scripts/loadtest');
const { checkBudgetShape, comparability, compare } = require('../scripts/check-perf-budget');

const SERVER_DIR = path.join(__dirname, '..');

function run(script, args) {
  return spawnSync(process.execPath, [path.join('scripts', script), ...args], {
    cwd: SERVER_DIR,
    encoding: 'utf8',
    timeout: 20000,
  });
}

describe('the seed refuses anything that is not a local database', () => {
  test.each([
    'mongodb://localhost:27017/loadtest',
    'mongodb://127.0.0.1:27017/loadtest',
    'mongodb://[::1]:27017/loadtest',
    'mongodb://user:password@127.0.0.1:27017/loadtest',
    'mongodb://127.0.0.1:27017/loadtest?replicaSet=testset',
  ])('accepts %s', (uri) => {
    expect(assertLocalUri(uri).host).toBe(parseMongoUri(uri).host);
  });

  test('refuses a remote host and says which one', () => {
    expect(() => assertLocalUri('mongodb://db.prod.example.com:27017/crm')).toThrow(/refusing to seed db\.prod\.example\.com/);
  });

  test('refuses a remote host given as a replica set', () => {
    expect(() => assertLocalUri('mongodb+srv://cluster0.mongodb.net/crm')).toThrow(/refusing/);
  });

  test('refuses credentials aimed at a remote host without repeating the password', () => {
    let message = '';
    try {
      assertLocalUri('mongodb://admin:s3cret-password@db.prod.example.com:27017/crm');
    } catch (err) {
      message = err.message;
    }
    expect(message).toMatch(/refusing to seed db\.prod\.example\.com/);
    expect(message).not.toContain('s3cret-password');
  });

  test.each(['', 'not-a-uri', 'http://127.0.0.1:27017/loadtest', 'postgres://127.0.0.1/crm'])(
    'refuses %p without echoing it',
    (uri) => {
      let message = '';
      try {
        assertLocalUri(uri);
      } catch (err) {
        message = err.message;
      }
      expect(message).toMatch(/not a mongodb:\/\//);
      if (uri) expect(message).not.toContain(uri);
    }
  );
});

describe('the seed command line', () => {
  test('exits 1 before connecting when the host is not local', () => {
    const result = run('seed-load.js', ['--uri', 'mongodb://db.prod.example.com:27017/crm']);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/refusing to seed db\.prod\.example\.com/);
    expect(result.stdout).toBe('');
  });

  test('defaults describe one year of a mid-size distributor', () => {
    const options = parseArgs([]);
    expect(options.counts).toEqual(DEFAULTS);
    expect(options.uri).toBe('mongodb://127.0.0.1:27017/loadtest');
    expect(options.memory).toBe(false);
  });

  test('takes every count from the command line', () => {
    const options = parseArgs(['--customers', '10', '--items', '20', '--invoices', '30', '--visits', '40', '--days', '5']);
    expect(options.counts).toEqual({ customers: 10, items: 20, invoices: 30, visits: 40, days: 5 });
  });

  test('refuses a count that is not a whole number', () => {
    expect(() => parseArgs(['--customers', 'ten'])).toThrow(/whole number/);
  });

  test('refuses an unknown flag', () => {
    expect(() => parseArgs(['--turbo'])).toThrow(/unknown argument/);
  });

  test('refuses --memory together with --uri', () => {
    expect(() => parseArgs(['--memory', '--uri', 'mongodb://127.0.0.1/x'])).toThrow(/alternatives/);
  });
});

describe('the load test refuses anything that is not a local server', () => {
  test.each(['http://localhost:4000', 'http://127.0.0.1:4000', 'http://[::1]:4000'])('accepts %s', (url) => {
    expect(assertLocalBaseUrl(url).port).toBe('4000');
  });

  test('refuses a remote host and says which one', () => {
    expect(() => assertLocalBaseUrl('https://app.shekhar-bandhu.example')).toThrow(/refusing app\.shekhar-bandhu\.example/);
  });

  test('refuses a string that is not a URL', () => {
    expect(() => assertLocalBaseUrl('app.example.com')).toThrow(/not a URL/);
  });

  test('exits 1 before sending anything when the base URL is remote', () => {
    const result = run('loadtest.js', ['--base-url', 'https://app.shekhar-bandhu.example']);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/refusing/);
    expect(result.stdout).toBe('');
  });

  test('defaults to a local server and ten seconds a scenario', () => {
    const options = parseLoadtestArgs([]);
    expect(options.baseUrl).toBe('http://127.0.0.1:4000');
    expect(options.duration).toBe(10);
    expect(options.rate).toBe(0);
  });

  test('refuses a duration that is not a positive number', () => {
    expect(() => parseLoadtestArgs(['--duration', '0'])).toThrow(/positive number/);
  });

  test('takes a request count instead of a duration', () => {
    const options = parseLoadtestArgs(['--only', 'login', '--count', '20', '--rate', '0.3']);
    expect(options.count).toBe(20);
    expect(options.only).toBe('login');
  });

  test('refuses a count that is not a positive number', () => {
    expect(() => parseLoadtestArgs(['--count', '0'])).toThrow(/positive number/);
    expect(() => parseLoadtestArgs(['--count', 'twenty'])).toThrow(/positive number/);
  });
});

describe('the percentiles come from the responses, not from a summary', () => {
  test('p95 of one hundred samples is the ninety-fifth', () => {
    const sorted = Array.from({ length: 100 }, (_, index) => index + 1);
    expect(percentile(sorted, 0.5)).toBe(50);
    expect(percentile(sorted, 0.95)).toBe(95);
    expect(percentile(sorted, 0.99)).toBe(99);
  });

  test('an empty run reports nulls rather than zero', () => {
    expect(summarise([], 0)).toEqual({ requests: 0, p50: null, p95: null, p99: null, errorRate: null });
  });

  test('the error rate counts failures against responses', () => {
    expect(summarise([1, 2, 3, 4], 1).errorRate).toBe(0.25);
  });
});

describe('the budget only ever tightens', () => {
  test('a budget raised without a reason is a problem', () => {
    const problems = checkBudgetShape({ scenarios: { 'order-list': { p95Ms: 20, previousP95Ms: 5, raisedBecause: '' } } });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/loosened from 5ms to 20ms/);
  });

  test('a budget raised with a reason is allowed', () => {
    const problems = checkBudgetShape({
      scenarios: { 'order-list': { p95Ms: 20, previousP95Ms: 5, raisedBecause: 'the list endpoint gained a second aggregate' } },
    });
    expect(problems).toEqual([]);
  });

  test('a budget that is not a positive number is a problem', () => {
    expect(checkBudgetShape({ scenarios: { 'order-list': { p95Ms: 0 } } })).toHaveLength(1);
  });

  test('a measurement over budget fails, under budget passes', () => {
    const budget = { scenarios: { 'order-list': { p95Ms: 5 } } };
    expect(compare(budget, { scenarios: { 'order-list': { p95: 4 } } }).failures).toEqual([]);
    const over = compare(budget, { scenarios: { 'order-list': { p95: 6 } } });
    expect(over.failures).toHaveLength(1);
    expect(over.rows[0].verdict).toBe('over');
  });

  test('a scenario with no budget is reported, not failed', () => {
    const result = compare({ scenarios: {} }, { scenarios: { login: { p95: 900 } } });
    expect(result.failures).toEqual([]);
    expect(result.rows[0].verdict).toBe('no budget');
  });

  test('a count-mode measurement is not compared against a timed budget', () => {
    const budget = { scenarios: { login: { p95Ms: 50 } } };
    const result = compare(budget, { scenarios: { login: { p95: 900, mode: 'count' } } });
    expect(result.failures).toEqual([]);
    expect(result.rows[0].verdict).toBe('measured in count mode, budget is timed');
  });

  test('a count-mode budget is compared against a count-mode measurement', () => {
    const budget = { scenarios: { login: { p95Ms: 50, mode: 'count' } } };
    expect(compare(budget, { scenarios: { login: { p95: 40, mode: 'count' } } }).failures).toEqual([]);
    const over = compare(budget, { scenarios: { login: { p95: 60, mode: 'count' } } });
    expect(over.failures).toHaveLength(1);
  });

  test('a mode that is neither timed nor count is a problem', () => {
    const problems = checkBudgetShape({ scenarios: { login: { p95Ms: 50, mode: 'burst' } } });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/mode must be/);
  });

  test('the committed budget file is well formed', () => {
    const file = JSON.parse(fs.readFileSync(path.join(SERVER_DIR, 'perf-budget.json'), 'utf8'));
    expect(checkBudgetShape(file)).toEqual([]);
    expect(Object.keys(file.scenarios).length).toBeGreaterThan(0);
    expect(file.baselineRun.durationSeconds).toBe(25);
    for (const entry of Object.values(file.scenarios)) {
      expect(Number.isInteger(entry.samples)).toBe(true);
    }
  });
});

describe('a report is judged only when it was run like the ceilings', () => {
  const budget = {
    baselineRun: { durationSeconds: 25, connections: 2, ratePerSecond: 5, scenarios: 1 },
    scenarios: { 'order-list': { p95Ms: 5, samples: 125 } },
  };
  const report = (overrides) => ({
    durationSeconds: 25,
    scenarios: { 'order-list': { p95: 4, requests: 125 } },
    ...overrides,
  });

  test('a run of the recorded duration over the recorded samples is judged', () => {
    expect(comparability(budget, report())).toBeNull();
    expect(compare(budget, report()).failures).toEqual([]);
  });

  test('a shorter run is not judged, and says both durations', () => {
    const short = report({ durationSeconds: 10, scenarios: { 'order-list': { p95: 9, requests: 50 } } });
    const why = comparability(budget, short);
    expect(why).toMatch(/a 10s run/);
    expect(why).toMatch(/over 25s/);
    const result = compare(budget, short);
    expect(result.failures).toEqual([]);
    expect(result.rows.map((row) => row.verdict)).toEqual(['not judged']);
    expect(result.notComparable).toBe(why);
  });

  test('a run that skipped scenarios is not judged', () => {
    const full = { ...budget, baselineRun: { ...budget.baselineRun, scenarios: 9 } };
    const partial = report({ scenarios: { 'order-list': { p95: 4, requests: 125 }, 'stock-list': { p95: 4, requests: 125 } } });
    expect(comparability(full, partial)).toMatch(/2 of 9 scenarios/);
    expect(compare(full, partial).failures).toEqual([]);
  });

  test('a scenario measured over fewer samples than its budget is not judged', () => {
    const result = compare(budget, report({ scenarios: { 'order-list': { p95: 9, requests: 50 } } }));
    expect(result.failures).toEqual([]);
    expect(result.rows[0].verdict).toBe('measured over 50 samples, budget over 125');
  });

  test('a budget with no recorded run shape judges as it always did', () => {
    const bare = { scenarios: { 'order-list': { p95Ms: 5 } } };
    expect(comparability(bare, { durationSeconds: 3, scenarios: {} })).toBeNull();
    expect(compare(bare, { scenarios: { 'order-list': { p95: 9 } } }).failures).toHaveLength(1);
  });

  test('a baseline that is not four positive numbers is a problem', () => {
    const problems = checkBudgetShape({ baselineRun: { durationSeconds: 0, scenarios: 9 }, scenarios: {} });
    expect(problems).toContain('baselineRun.durationSeconds must be a positive number');
    expect(problems).toContain('baselineRun.connections must be a positive number');
  });

  test('samples that are not a positive whole number are a problem', () => {
    const problems = checkBudgetShape({ scenarios: { 'order-list': { p95Ms: 5, samples: 0 } } });
    expect(problems[0]).toMatch(/samples must be a positive whole number/);
  });
});

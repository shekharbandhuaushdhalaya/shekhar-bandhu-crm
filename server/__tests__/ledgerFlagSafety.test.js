const fs = require('fs');
const path = require('path');
const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));

const accountingRoutes = require('../routes/accounting/index');
const { ledgerSafety } = require('../utils/featureFlags');
const { validateEnvironment } = require('../scripts/production-preflight');

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = { id: 'actor', role: 'admin' }; next(); });
app.use('/api/accounting', accountingRoutes);

const PRODUCTION_ENV = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb://example.invalid/crm',
  JWT_SECRET: 'a'.repeat(40),
  ALLOWED_ORIGINS: 'https://crm.example.com',
  PUBLIC_FIRM_ID: 'a'.repeat(24),
};

function withEnv(values, fn) {
  const previous = {};
  for (const key of Object.keys(values)) {
    previous[key] = process.env[key];
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key];
  }
  const restore = () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
  return Promise.resolve().then(fn).finally(restore);
}

describe('ledger safety verdict', () => {
  test('both flags off is safe', () => {
    expect(ledgerSafety({})).toMatchObject({ safe: true, verdict: 'ok' });
  });

  test('cost of sales without production posting is unsafe', () => {
    const verdict = ledgerSafety({ LEDGER_COGS_ENABLED: 'true' });
    expect(verdict.safe).toBe(false);
    expect(verdict.verdict).toBe('unsafe: production posting off');
    expect(verdict.reason).toMatch(/1230/);
  });

  test('both flags on is safe', () => {
    expect(ledgerSafety({ LEDGER_COGS_ENABLED: 'true', LEDGER_PRODUCTION_POSTING_ENABLED: 'true' }))
      .toMatchObject({ safe: true, verdict: 'ok' });
  });

  test('production posting without cost of sales is safe', () => {
    expect(ledgerSafety({ LEDGER_PRODUCTION_POSTING_ENABLED: 'true' }))
      .toMatchObject({ safe: true, verdict: 'ok' });
  });

  test('a value that is not exactly true leaves the flag off', () => {
    expect(ledgerSafety({ LEDGER_COGS_ENABLED: 'yes', LEDGER_PRODUCTION_POSTING_ENABLED: 'TRUE ' }))
      .toMatchObject({ cogs: false, production: true, safe: true });
  });
});

describe('the status endpoint reports the verdict', () => {
  test('cogs on with production off says unsafe', async () => {
    await withEnv({ LEDGER_COGS_ENABLED: 'true', LEDGER_PRODUCTION_POSTING_ENABLED: undefined }, async () => {
      const res = await request(app).get('/api/accounting/cogs/status');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        enabled: true,
        productionPostingEnabled: false,
        safety: 'unsafe: production posting off',
        safe: false,
      });
      expect(res.body.safetyReason).toMatch(/production/i);
    });
  });

  test('production status mirrors the same verdict', async () => {
    await withEnv({ LEDGER_COGS_ENABLED: 'true', LEDGER_PRODUCTION_POSTING_ENABLED: undefined }, async () => {
      const res = await request(app).get('/api/accounting/production/status');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        enabled: false,
        flag: 'LEDGER_PRODUCTION_POSTING_ENABLED',
        cogsEnabled: true,
        safe: false,
      });
    });
  });

  test('both on reports safe', async () => {
    await withEnv({ LEDGER_COGS_ENABLED: 'true', LEDGER_PRODUCTION_POSTING_ENABLED: 'true' }, async () => {
      const res = await request(app).get('/api/accounting/cogs/status');
      expect(res.body).toMatchObject({ safety: 'ok', safe: true });
    });
  });
});

describe('the production preflight', () => {
  test('fails the release when cost of sales is on and production posting is off', () => {
    const { failures } = validateEnvironment({ ...PRODUCTION_ENV, LEDGER_COGS_ENABLED: 'true' });
    expect(failures.join('\n')).toMatch(/LEDGER_PRODUCTION_POSTING_ENABLED/);
  });

  test('passes when both are on', () => {
    const { failures } = validateEnvironment({
      ...PRODUCTION_ENV,
      LEDGER_COGS_ENABLED: 'true',
      LEDGER_PRODUCTION_POSTING_ENABLED: 'true',
    });
    expect(failures).toEqual([]);
  });

  test('warns loudly outside production instead of failing a local run', () => {
    const { failures, warnings } = validateEnvironment({
      ...PRODUCTION_ENV,
      NODE_ENV: 'development',
      LEDGER_COGS_ENABLED: 'true',
    });
    expect(failures).toEqual([]);
    expect(warnings.join('\n')).toMatch(/unsafe ledger flag combination/);
  });
});

const SERVER_ROOT = path.resolve(__dirname, '..');
const SCAN_ROOTS = ['services', 'routes'].map((dir) => path.join(SERVER_ROOT, dir));

// The document is the posting event and there is no flag to turn it off.
const ALWAYS_POSTS = {
  invoice: 'a finalised sale or purchase invoice is why the ledger exists',
  payment: 'a recorded payment has already moved money',
  sales_return: 'a credit note against a delivered invoice posts in the same transaction',
  expense: 'a general expense is paid when it is recorded',
  mr_expense: 'a field expense is reimbursed on approval',
  reversal: 'a reversal exists only to undo a journal that already posted',
  year_close: 'the closing entries are the year-end posting itself',
};

// A manual journal entry has no source document: the accountant types the lines, so there is
// no "recorded but not posted" state to keep.
const NOT_A_SOURCE_DOCUMENT = {
  manual: 'the journal entry is the document; nothing earlier is being posted',
};

// Types that post only behind a flag, and the reader that decides.
const FLAGGED = {
  mr_incentive_accrual: 'mrIncentivePostingEnabled',
  mr_incentive_payment: 'mrIncentivePostingEnabled',
};

const JOURNAL_SERVICE = /require\(['"][^'"]*(ledgerService|documentPostingService|paymentPostingService|invoicePostingService|productionPostingService|cogsService)['"]\)/;
const SOURCE_TYPE = /sourceType:\s*'([a-z_]+)'/g;

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : walk(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

function relative(file) {
  return path.relative(SERVER_ROOT, file).split(path.sep).join('/');
}

/** Files that write a journal, and the source types each one names. */
function postingFiles() {
  return SCAN_ROOTS.flatMap(walk)
    .map((file) => ({ file, text: fs.readFileSync(file, 'utf8') }))
    .filter(({ file, text }) => path.basename(file) === 'ledgerService.js' || JOURNAL_SERVICE.test(text))
    .map(({ file, text }) => ({ path: relative(file), types: [...text.matchAll(SOURCE_TYPE)].map((match) => match[1]) }));
}

const POSTING_FILES = postingFiles();
const FOUND = [...new Set(POSTING_FILES.flatMap((entry) => entry.types))].sort();

/** Which helper in the shared poster declares a type, and who calls it. */
function callersOf(type) {
  const poster = path.join(SERVER_ROOT, 'services', 'documentPostingService.js');
  const text = fs.readFileSync(poster, 'utf8');
  const chunks = text.split(/\nasync function /).slice(1);
  const declaring = chunks.find((chunk) => chunk.includes(`sourceType: '${type}'`));
  if (!declaring) return [];
  const helper = declaring.slice(0, declaring.indexOf('(')).trim();
  const callers = SCAN_ROOTS.flatMap(walk)
    .filter((file) => path.basename(file) !== 'documentPostingService.js')
    .filter((file) => fs.readFileSync(file, 'utf8').includes(`documentPostingService.${helper}(`))
    .map(relative);
  return callers.map((caller) => ({ helper, caller }));
}

describe('ledger posting parity', () => {
  test('every source type that writes a journal is classified', () => {
    const known = new Set([...Object.keys(ALWAYS_POSTS), ...Object.keys(FLAGGED), ...Object.keys(NOT_A_SOURCE_DOCUMENT)]);
    const unclassified = POSTING_FILES.flatMap((entry) => entry.types
      .filter((type) => !known.has(type))
      .map((type) => `${entry.path}: sourceType '${type}' posts a journal with no flag`));
    expect(unclassified).toEqual([]);
  });

  test('no always-posts entry has gone stale', () => {
    const stale = Object.keys(ALWAYS_POSTS).filter((type) => !FOUND.includes(type));
    expect(stale).toEqual([]);
  });

  test('no manual-entry exemption has gone stale', () => {
    const stale = Object.keys(NOT_A_SOURCE_DOCUMENT).filter((type) => !FOUND.includes(type));
    expect(stale).toEqual([]);
  });

  test('a type is never in two lists at once', () => {
    const always = Object.keys(ALWAYS_POSTS);
    expect(Object.keys(FLAGGED).filter((type) => always.includes(type))).toEqual([]);
    expect(Object.keys(NOT_A_SOURCE_DOCUMENT).filter((type) => always.includes(type))).toEqual([]);
  });

  test('each flagged type is posted only from a file that reads its flag', () => {
    const problems = [];
    for (const [type, reader] of Object.entries(FLAGGED)) {
      const callers = callersOf(type);
      if (callers.length === 0) problems.push(`${type}: no caller of its posting helper was found`);
      for (const { helper, caller } of callers) {
        const text = fs.readFileSync(path.join(SERVER_ROOT, caller), 'utf8');
        if (!text.includes('featureFlags')) problems.push(`${type}: ${caller} calls ${helper} without reading a flag`);
        else if (!text.includes(reader)) problems.push(`${type}: ${caller} does not read ${reader}`);
      }
    }
    expect(problems).toEqual([]);
  });
});

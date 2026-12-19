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

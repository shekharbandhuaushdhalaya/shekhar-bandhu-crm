const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const blueprint = yaml.load(fs.readFileSync(path.join(__dirname, '..', '..', 'render.yaml'), 'utf8'));
const services = blueprint.services || [];
const byName = name => services.find(service => service.name === name);
const envOf = service => Object.fromEntries((service.envVars || []).map(v => [v.key, v]));

// Keys only production declares, each with the reason staging must not hold it.
// A credential here would let a staging deploy send real messages, take real
// payments or write to the production media account.
const PRODUCTION_ONLY = {
  ACCESS_TOKEN_TTL: 'session tuning: staging runs the code default',
  REFRESH_TOKEN_TTL_DAYS: 'session tuning: staging runs the code default',
  WORKER_POLL_MS: 'worker tuning: staging runs the code default',
  TWILIO_ACCOUNT_SID: 'live messaging credential: staging must not send',
  TWILIO_AUTH_TOKEN: 'live messaging credential: staging must not send',
  TWILIO_WHATSAPP_NUMBER: 'live messaging sender: staging must not send',
  RESEND_API_KEY: 'live email credential: staging must not send',
  EMAIL_FROM: 'live email sender: staging must not send',
  RAZORPAY_KEY_ID: 'live payment credential: staging has no merchant account',
  RAZORPAY_KEY_SECRET: 'live payment credential: staging has no merchant account',
  RAZORPAY_WEBHOOK_SECRET: 'live payment webhook: staging has no merchant account',
  COURIER_WEBHOOK_SECRET: 'live courier webhook: staging receives no courier callbacks',
  GEMINI_API_KEY: 'paid AI credential: staging does not call the model',
  CLOUDINARY_CLOUD_NAME: 'live media account: staging must not write production media',
  CLOUDINARY_API_KEY: 'live media account: staging must not write production media',
  CLOUDINARY_API_SECRET: 'live media account: staging must not write production media',
  META_APP_ID: 'live Meta app: staging runs no Meta app',
  META_APP_SECRET: 'live Meta app: staging runs no Meta app',
  META_REDIRECT_URI: 'live Meta app: staging runs no Meta app',
};

describe('render blueprint', () => {
  test('production is promoted by hand, not by every green merge', () => {
    const production = byName('shekhar-bandhu-crm-api');
    expect(production).toBeDefined();
    expect(production.autoDeployTrigger).toBe('off');
  });

  test('a staging service exists with its own database and the production code path', () => {
    const staging = byName('shekhar-bandhu-crm-api-staging');
    expect(staging).toBeDefined();
    const env = envOf(staging);
    expect(env.NODE_ENV.value).toBe('production');
    expect(env.ALLOW_MOCK_OTP.value).toBe('false');
    // A shared URI would make staging a way to break production.
    expect(env.MONGODB_URI.sync).toBe(false);
  });

  test('both web services gate the deploy on migrations', () => {
    const webServices = services.filter(service => service.type === 'web');
    expect(webServices.map(service => service.name).sort()).toEqual(['shekhar-bandhu-crm-api', 'shekhar-bandhu-crm-api-staging']);
    for (const service of webServices) {
      expect(service.preDeployCommand).toMatch(/migrate:production/);
      expect(service.preDeployCommand).toMatch(/verify:indexes/);
    }
  });

  test('the only service outside type web is the retention cron, which runs no migrations', () => {
    // A cron job has no deploy to gate: it runs on the image the web service already migrated.
    // Listing it explicitly keeps a web service from hiding here to skip the gate.
    const others = services.filter(service => service.type !== 'web');
    expect(others.map(service => [service.name, service.type])).toEqual([['shekhar-bandhu-crm-retention-purge', 'cron']]);
    expect(others[0].preDeployCommand).toBeUndefined();
  });

  test('production runs the backup guard before migrating', () => {
    expect(byName('shekhar-bandhu-crm-api').preDeployCommand).toMatch(/^node scripts\/pre-deploy-guard\.js &&/);
  });

  test('error tracking is declared as an operator-supplied secret', () => {
    const env = envOf(byName('shekhar-bandhu-crm-api'));
    expect(env.ERROR_TRACKING_WEBHOOK.sync).toBe(false);
    expect(env.ERROR_TRACKING_TOKEN.sync).toBe(false);
    expect(env.APP_VERSION.sync).toBe(false);
  });
  test('every environment entry carries a value or a source', () => {
    const sources = ['value', 'sync', 'generateValue', 'fromService', 'fromDatabase', 'fromGroup'];
    const naked = services.flatMap(service => (service.envVars || [])
      .filter(entry => !sources.some(source => source in entry))
      .map(entry => `${service.name}: ${entry.key}`));
    expect(naked).toEqual([]);
  });

  test('both services declare the same keys, apart from the ones staging must not hold', () => {
    const productionKeys = Object.keys(envOf(byName('shekhar-bandhu-crm-api')));
    const stagingKeys = Object.keys(envOf(byName('shekhar-bandhu-crm-api-staging')));
    const onlyStaging = stagingKeys.filter(key => !productionKeys.includes(key));
    const onlyProduction = productionKeys.filter(key => !stagingKeys.includes(key));
    expect(onlyStaging).toEqual([]);
    expect(onlyProduction.filter(key => !(key in PRODUCTION_ONLY))).toEqual([]);
    // An excuse for a key both services now declare is stale and has to go.
    expect(Object.keys(PRODUCTION_ONLY).filter(key => !onlyProduction.includes(key))).toEqual([]);
  });

  test('every flag and mode documented in .env.example is declared in the blueprint', () => {
    const prefixes = ['LEDGER_', 'CONSENT_', 'MFA_', 'DLT_', 'PAYMENT_RUN', 'THREE_WAY', 'CREDIT_CONTROL'];
    const documented = fs.readFileSync(path.join(__dirname, '..', '.env.example'), 'utf8')
      .split('\n')
      .map(line => line.match(/^\s*([A-Z][A-Z0-9_]*)=/))
      .filter(Boolean)
      .map(match => match[1])
      .filter(key => prefixes.some(prefix => key.startsWith(prefix)));
    const declared = new Set(services.flatMap(service => (service.envVars || []).map(entry => entry.key)));
    const missing = [...new Set(documented)].filter(key => !declared.has(key));
    expect(missing).toEqual([]);
  });

});

// The three keys production declares that change behaviour rather than reaching a service. Staging
// does not declare them, and that is only parity while production's value is the code's own default:
// the moment production tunes one, staging starts rehearsing a different session lifetime or worker
// cadence. This map is the decision (D-F) expressed as a test rather than as a paragraph.
const BEHAVIOUR_DEFAULTS = {
  ACCESS_TOKEN_TTL: { pattern: /process\.env\.ACCESS_TOKEN_TTL \|\| '([^']+)'/, why: 'session lifetime' },
  REFRESH_TOKEN_TTL_DAYS: { pattern: /positiveInt\('REFRESH_TOKEN_TTL_DAYS', (\d+)\)/, why: 'refresh lifetime' },
  WORKER_POLL_MS: { pattern: /positiveInt\('WORKER_POLL_MS', (\d+)\)/, why: 'worker cadence' },
};

describe('staging runs what production runs', () => {
  const productionEnv = envOf(byName('shekhar-bandhu-crm-api'));
  const stagingEnv = envOf(byName('shekhar-bandhu-crm-api-staging'));
  const config = fs.readFileSync(path.join(__dirname, '..', 'src', 'config.js'), 'utf8');

  test('the behaviour keys staging omits are the code defaults production repeats', () => {
    for (const [key, { pattern, why }] of Object.entries(BEHAVIOUR_DEFAULTS)) {
      expect(stagingEnv[key]).toBeUndefined();
      const match = config.match(pattern);
      expect(match).not.toBeNull();
      // If this fails, production has been tuned away from the code default while staging keeps it:
      // staging no longer rehearses production, and D-F has to be answered in docs/STAGING_PARITY.md.
      expect({ key, why, value: productionEnv[key].value }).toEqual({ key, why, value: match[1] });
    }
  });

  test('staging declares every key production declares, except the recorded exceptions', () => {
    const productionKeys = Object.keys(productionEnv);
    const missing = productionKeys.filter(key => !(key in stagingEnv) && !(key in PRODUCTION_ONLY));
    expect(missing).toEqual([]);
    // A key both services declare must carry the same value: staging is not a place to try a flag on.
    const differing = productionKeys
      .filter(key => key in stagingEnv && 'value' in productionEnv[key] && productionEnv[key].value !== stagingEnv[key].value)
      .map(key => [key, productionEnv[key].value, stagingEnv[key].value]);
    expect(differing).toEqual([]);
  });

  test('the pre-deploy guard is the one production step staging skips, and that is recorded', () => {
    const production = byName('shekhar-bandhu-crm-api').preDeployCommand;
    const staging = byName('shekhar-bandhu-crm-api-staging').preDeployCommand;
    expect(staging).toBe(production.replace(/^node scripts\/pre-deploy-guard\.js && /, ''));
    const doc = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'STAGING_PARITY.md'), 'utf8');
    expect(doc).toContain('pre-deploy-guard');
  });
});

describe('the package metadata names the runtime the images actually use', () => {
  const dockerfile = fs.readFileSync(path.join(__dirname, '..', 'Dockerfile'), 'utf8');
  const dockerMajor = Number(dockerfile.match(/^FROM node:(\d+)/m)[1]);
  const ci = fs.readFileSync(path.join(__dirname, '..', '..', '.github', 'workflows', 'quality.yml'), 'utf8');
  const ciMajors = [...ci.matchAll(/node-version:\s*'?"?(\d+)/g)].map(m => Number(m[1]));
  const serverPkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const clientPkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'admin-crm', 'package.json'), 'utf8'));

  test('both packages declare the same runtime range', () => {
    expect(clientPkg.engines).toEqual(serverPkg.engines);
  });

  test('the image, CI and the declared range agree on the Node major', () => {
    const range = serverPkg.engines.node;
    const [, lower] = range.match(/>=\s*(\d+)/);
    const upper = range.match(/<\s*(\d+)/)?.[1];
    expect(Number(lower)).toBe(dockerMajor);
    expect(Number(upper)).toBe(dockerMajor + 1);
    expect(ciMajors.length).toBeGreaterThan(0);
    for (const major of ciMajors) expect(major).toBe(dockerMajor);
  });

  test('the npm range covers both the CI npm and the npm that ships with this Node', () => {
    // The lockfile is version 3, which npm 11 writes and npm 12 reads. The range used to stop below
    // 12, so a developer on the npm that ships with Node 24.22 was outside the declared support
    // while the whole gate set passed on it.
    expect(serverPkg.engines.npm).toBe('>=11 <13');
    expect(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package-lock.json'), 'utf8')).lockfileVersion).toBe(3);
  });
});

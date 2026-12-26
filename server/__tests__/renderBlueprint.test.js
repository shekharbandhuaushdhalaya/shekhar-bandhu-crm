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

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const blueprint = yaml.load(fs.readFileSync(path.join(__dirname, '..', '..', 'render.yaml'), 'utf8'));
const services = blueprint.services || [];
const byName = name => services.find(service => service.name === name);
const envOf = service => Object.fromEntries((service.envVars || []).map(v => [v.key, v]));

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

  test('both services gate the deploy on migrations', () => {
    for (const service of services) {
      expect(service.preDeployCommand).toMatch(/migrate:production/);
      expect(service.preDeployCommand).toMatch(/verify:indexes/);
    }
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
});

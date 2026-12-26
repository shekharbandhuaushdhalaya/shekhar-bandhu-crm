const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const tenantPlugin = require('../utils/tenantPlugin');
const { runWithTenant } = require('../utils/tenantContext');

// Collections that exist before a tenant is known, or that describe the tenant itself.
// The plugin's rule — every query carries the active firm — cannot hold for them: Firm
// is the tenant, User and UserFirm are the identity and the membership that resolves a
// tenant, Otp and RefreshSession are looked up before one exists, Job is the shared
// queue and SchedulerLock is a single document guarding the cron.
// ScheduledJobRun is the schedule's own heartbeat, not a firm's record: the cron job in
// render.yaml writes it before any tenant is known, and /api/ready reads it with none.
const GLOBAL_BY_DESIGN = ['Firm', 'User', 'UserFirm', 'Otp', 'RefreshSession', 'Job', 'SchedulerLock', 'ScheduledJobRun'];

const modelsDir = path.join(__dirname, '..', 'models');
const models = fs.readdirSync(modelsDir)
  .filter(file => file.endsWith('.js'))
  .map(file => require(path.join(modelsDir, file)))
  .filter(Model => Model && Model.modelName);

describe('tenant plugin coverage', () => {
  test('every model outside the global-by-design set enforces the tenant', () => {
    const offenders = models
      .filter(Model => !GLOBAL_BY_DESIGN.includes(Model.modelName))
      .filter(Model => !Model.schema.plugins.some(plugin => plugin.fn === tenantPlugin))
      .map(Model => Model.modelName);

    expect(offenders).toEqual([]);
  });

  test('the exemption list names models that still exist', () => {
    const known = new Set(models.map(Model => Model.modelName));
    expect(GLOBAL_BY_DESIGN.filter(name => !known.has(name))).toEqual([]);
  });
});

describe('the tenant plugin hides another firm\'s rows', () => {
  // Real database work in the hooks, so the budget is the work's, not Jest's 5s default.
  jest.setTimeout(30000);

  let mongoServer;
  let ScopedThing;
  let firmA;
  let firmB;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    const schema = new mongoose.Schema({ label: String });
    schema.plugin(tenantPlugin);
    ScopedThing = mongoose.model('TenantPluginCoverageThing', schema);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  beforeEach(async () => {
    await ScopedThing.deleteMany({});
    firmA = new mongoose.Types.ObjectId();
    firmB = new mongoose.Types.ObjectId();
    await ScopedThing.collection.insertMany([
      { label: 'a', firmId: firmA },
      { label: 'b', firmId: firmB },
    ]);
  });

  // The tenant context has to wrap execution, not construction: `runWithTenant(ctx, () =>
  // Model.find({}))` returns the query and awaits it outside the context, where the plugin
  // sees no firm and filters nothing. An async callback keeps the await inside.
  test('an unscoped filter returns only the active firm', async () => {
    const rows = await runWithTenant({ firmId: firmA.toString() }, async () => ScopedThing.find({}));
    expect(rows.map(row => row.label)).toEqual(['a']);
  });

  test('a filter naming the other firm still returns nothing', async () => {
    const rows = await runWithTenant({ firmId: firmA.toString() }, async () => ScopedThing.find({ firmId: firmB }));
    expect(rows).toEqual([]);
  });

  test('a read by id from the other firm returns null', async () => {
    const [foreign] = await ScopedThing.find({ label: 'b' });
    const row = await runWithTenant({ firmId: firmA.toString() }, async () => ScopedThing.findById(foreign._id));
    expect(row).toBeNull();
  });

  test('without a tenant context the plugin does not filter', async () => {
    // The documented escape hatch for migrations and bootstrap scripts. This asserts the
    // behaviour so that a route reaching it by accident is a visible change, not a surprise.
    const rows = await ScopedThing.find({});
    expect(rows).toHaveLength(2);
  });
});

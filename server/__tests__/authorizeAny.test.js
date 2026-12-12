const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const RolePermission = require('../models/RolePermission');
const Firm = require('../models/Firm');
const { authorizeAny, clearPermissionCache } = require('../middleware/authorize');
const { runWithTenant } = require('../utils/tenantContext');

let mongoServer;
let firm;

function mockRes() {
  const res = { statusCode: 200, body: null };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  return res;
}

async function run(middleware, user) {
  const req = { user };
  const res = mockRes();
  let nextCalled = false;
  await middleware(req, res, () => { nextCalled = true; });
  return { res, nextCalled };
}

describe('authorizeAny', () => {
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  }, 60000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    clearPermissionCache();
    await mongoose.connection.dropDatabase();
    firm = await Firm.create({ name: 'Authorize Any Firm', active: true });
  });

  async function grant(role, permissions) {
    await runWithTenant({ firmId: firm._id }, () => RolePermission.create({ role, permissions, isCustom: true }));
    return { id: 'u1', role, firmRole: role, firmId: String(firm._id) };
  }

  const stageGuard = () => authorizeAny('manufacturing:edit', 'manufacturing:complete');

  it('lets a role holding only the second permission through', async () => {
    const user = await grant('factory_worker', ['manufacturing:view', 'manufacturing:complete']);
    const { nextCalled, res } = await run(stageGuard(), user);
    expect(nextCalled).toBe(true);
    expect(res.statusCode).toBe(200);
  });

  it('lets a role holding only the first permission through', async () => {
    const user = await grant('production_manager', ['manufacturing:edit']);
    const { nextCalled } = await run(stageGuard(), user);
    expect(nextCalled).toBe(true);
  });

  it('rejects a role holding neither, naming both options', async () => {
    const user = await grant('viewer', ['manufacturing:view']);
    const { nextCalled, res } = await run(stageGuard(), user);
    expect(nextCalled).toBe(false);
    expect(res.statusCode).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
    expect(res.body.missing).toEqual(['manufacturing:edit', 'manufacturing:complete']);
  });

  it('treats the wildcard as full access', async () => {
    const user = await grant('admin', ['*']);
    const { nextCalled } = await run(stageGuard(), user);
    expect(nextCalled).toBe(true);
  });

  it('returns 401 without a role', async () => {
    const { nextCalled, res } = await run(stageGuard(), { id: 'u2' });
    expect(nextCalled).toBe(false);
    expect(res.statusCode).toBe(401);
  });

  it('passes through when no permission is listed', async () => {
    const { nextCalled } = await run(authorizeAny(), { id: 'u3', role: 'any' });
    expect(nextCalled).toBe(true);
  });
});

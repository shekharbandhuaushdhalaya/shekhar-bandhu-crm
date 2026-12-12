process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-workspace-profile-secret-123456';

const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Firm = require('../models/Firm');
const RolePermission = require('../models/RolePermission');
const AuditLog = require('../models/AuditLog');
const { runWithTenant } = require('../utils/tenantContext');
const { resolveWorkspaceProfile, isWorkspacesEnabled } = require('../utils/workspaceProfiles');
const { clearPermissionCache } = require('../middleware/authorize');
const rbacRoutes = require('../routes/system/rbac');

let mongoServer;
const USER_ID = new mongoose.Types.ObjectId().toString();
let firmA;
let firmB;
let app;

function buildApp() {
  const instance = express();
  instance.use(express.json());
  instance.use((req, res, next) => {
    const firmId = req.headers['x-firm-id'] || String(firmA._id);
    runWithTenant({ firmId, userId: USER_ID }, () => {
      req.user = {
        id: USER_ID,
        name: 'Admin',
        email: 'admin@example.test',
        role: req.headers['x-role'] || 'admin',
        firmRole: req.headers['x-role'] || 'admin',
        firmId,
      };
      next();
    });
  });
  instance.use('/api/rbac', rbacRoutes);
  return instance;
}

async function setFlag(firm, enabled) {
  await Firm.updateOne({ _id: firm._id }, { $set: { 'settings.workspaces.enabled': enabled } });
}

describe('workspace profiles', () => {
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    app = buildApp();
  }, 60000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    clearPermissionCache();
    await mongoose.connection.dropDatabase();
    [firmA, firmB] = await Firm.create([
      { name: 'Firm A', active: true },
      { name: 'Firm B', active: true },
    ]);
  });

  test('the flag defaults to off and resolves every role to office', async () => {
    await runWithTenant({ firmId: firmA._id }, () => RolePermission.create({
      role: 'mr', permissions: ['mr:view'], workspaceProfile: 'mr',
    }));

    expect(await isWorkspacesEnabled(firmA._id)).toBe(false);
    expect(await resolveWorkspaceProfile({ firmId: firmA._id, role: 'mr' })).toBe('office');
  });

  test('with the flag on, the stored profile is returned', async () => {
    await setFlag(firmA, true);
    await runWithTenant({ firmId: firmA._id }, () => RolePermission.create({
      role: 'mr', permissions: ['mr:view'], workspaceProfile: 'mr',
    }));

    expect(await resolveWorkspaceProfile({ firmId: firmA._id, role: 'mr' })).toBe('mr');
  });

  test('an unknown role or an invalid stored value falls back to office', async () => {
    await setFlag(firmA, true);
    expect(await resolveWorkspaceProfile({ firmId: firmA._id, role: 'nobody' })).toBe('office');

    await runWithTenant({ firmId: firmA._id }, () => RolePermission.collection.insertOne({
      firmId: firmA._id, role: 'broken', permissions: [], workspaceProfile: 'spaceship',
    }));
    expect(await resolveWorkspaceProfile({ firmId: firmA._id, role: 'broken' })).toBe('office');
  });

  test('one firm enabling workspaces never changes another firm', async () => {
    await setFlag(firmA, true);
    await runWithTenant({ firmId: firmA._id }, () => RolePermission.create({
      role: 'mr', permissions: ['mr:view'], workspaceProfile: 'mr',
    }));
    await runWithTenant({ firmId: firmB._id }, () => RolePermission.create({
      role: 'mr', permissions: ['mr:view'], workspaceProfile: 'mr',
    }));

    expect(await resolveWorkspaceProfile({ firmId: firmA._id, role: 'mr' })).toBe('mr');
    expect(await resolveWorkspaceProfile({ firmId: firmB._id, role: 'mr' })).toBe('office');
  });

  test('only rbac:manage can change a role profile', async () => {
    const res = await request(app)
      .put('/api/rbac/workspace-profile/mr')
      .set('x-role', 'agent')
      .set('Idempotency-Key', 'profile-agent-1')
      .send({ workspaceProfile: 'mr', reason: 'field team rollout' });

    expect(res.status).toBe(403);
  });

  test('an invalid profile is rejected before it is stored', async () => {
    const res = await request(app)
      .put('/api/rbac/workspace-profile/mr')
      .set('Idempotency-Key', 'profile-invalid-1')
      .send({ workspaceProfile: 'spaceship', reason: 'testing validation' });

    expect(res.status).toBe(400);
    expect(await RolePermission.findOne({ role: 'mr' })).toBeNull();
  });

  test('updating a profile is audited with the old and new value', async () => {
    await runWithTenant({ firmId: firmA._id }, () => RolePermission.create({
      role: 'mr', permissions: ['mr:view'], workspaceProfile: 'office',
    }));

    const res = await request(app)
      .put('/api/rbac/workspace-profile/mr')
      .set('Idempotency-Key', 'profile-mr-1')
      .send({ workspaceProfile: 'mr', reason: 'MR pilot starts Monday' });

    expect(res.status).toBe(200);
    expect(res.body.workspaceProfile).toBe('mr');

    const audit = await AuditLog.findOne({ action: 'RBAC_WORKSPACE_PROFILE_CHANGED' }).lean();
    expect(audit).toBeTruthy();
    expect(audit.description).toContain('office -> mr');
    expect(audit.description).toContain('MR pilot starts Monday');
  });

  test('an unknown role cannot be given a profile', async () => {
    const res = await request(app)
      .put('/api/rbac/workspace-profile/ghost')
      .set('Idempotency-Key', 'profile-ghost-1')
      .send({ workspaceProfile: 'mr', reason: 'should not work' });

    expect(res.status).toBe(404);
  });

  test('the firm flag is audited and returned by the admin endpoint', async () => {
    const res = await request(app)
      .put('/api/rbac/workspaces')
      .set('Idempotency-Key', 'flag-on-1')
      .send({ enabled: true, reason: 'pilot with one firm' });

    expect(res.status).toBe(200);
    expect(res.body.enabled).toBe(true);

    const firm = await Firm.findById(firmA._id).lean();
    expect(firm.settings.workspaces.enabled).toBe(true);

    const audit = await AuditLog.findOne({ action: 'WORKSPACES_FLAG_CHANGED' }).lean();
    expect(audit).toBeTruthy();
    expect(audit.description).toContain('pilot with one firm');

    const other = await Firm.findById(firmB._id).lean();
    expect(other.settings?.workspaces?.enabled).toBeUndefined();
  });

  test('my-permissions reports the profile and flag state', async () => {
    await setFlag(firmA, true);
    await runWithTenant({ firmId: firmA._id }, () => RolePermission.create({
      role: 'factory_worker', permissions: ['manufacturing:view'], workspaceProfile: 'factory',
    }));

    const res = await request(app)
      .get('/api/rbac/my-permissions')
      .set('x-role', 'factory_worker');

    expect(res.status).toBe(200);
    expect(res.body.workspaceProfile).toBe('factory');
    expect(res.body.workspacesEnabled).toBe(true);
  });
});

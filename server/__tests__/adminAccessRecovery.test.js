process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_admin_access_recovery_secret';

const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Firm = require('../models/Firm');
const User = require('../models/User');
const UserFirm = require('../models/UserFirm');
const RolePermission = require('../models/RolePermission');
const AuditLog = require('../models/AuditLog');
const { runWithTenant } = require('../utils/tenantContext');
const { authenticateJWT } = require('../middleware/authenticateJWT');
const { clearPermissionCache } = require('../middleware/authorize');
const rbacRoutes = require('../routes/system/rbac');

const TEST_JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_LOCKOUT_MESSAGE = 'The admin role must keep the office workspace so it cannot be locked out.';

let mongoServer;
let app;
let firm;
let adminToken;
let managerToken;

async function seedRole(role, permissions, extra = {}) {
  return runWithTenant({ firmId: firm._id }, () => RolePermission.create({ role, permissions, ...extra }));
}

function tokenFor(user, role) {
  return jwt.sign({ id: user._id.toString(), name: user.name, role, firmId: firm._id.toString() }, TEST_JWT_SECRET);
}

describe('admin access recovery', () => {
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());

    app = express();
    app.use(express.json());
    app.use('/api/rbac', authenticateJWT, rbacRoutes);
  }, 60000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    clearPermissionCache();
    await mongoose.connection.dropDatabase();

    firm = await Firm.create({ name: 'Recovery Firm', active: true });
    const [admin, manager] = await User.create([
      { name: 'Admin', email: 'admin@recovery.test', password: 'hash', role: 'admin' },
      { name: 'Manager', email: 'manager@recovery.test', password: 'hash', role: 'manager' },
    ]);
    await UserFirm.create([
      { userId: admin._id, firmId: firm._id, role: 'admin', active: true, isDefault: true },
      { userId: manager._id, firmId: firm._id, role: 'manager', active: true, isDefault: true },
    ]);
    adminToken = tokenFor(admin, 'admin');
    managerToken = tokenFor(manager, 'manager');
  });

  describe('GET /api/rbac/my-permissions', () => {
    it('returns the wildcard for an admin role stored without it', async () => {
      await seedRole('admin', ['user:view', 'audit:view']);

      const res = await request(app).get('/api/rbac/my-permissions').set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.role).toBe('admin');
      expect(res.body.permissions).toEqual(expect.arrayContaining(['*', 'user:view', 'audit:view']));
    });

    it('leaves a manager role exactly as stored', async () => {
      await seedRole('manager', ['invoice:view', 'customer:view']);

      const res = await request(app).get('/api/rbac/my-permissions').set('Authorization', `Bearer ${managerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.permissions).toEqual(['invoice:view', 'customer:view']);
      expect(res.body.permissions).not.toContain('*');
    });

    it('returns mfaPermissions unchanged', async () => {
      await seedRole('admin', ['user:view'], { mfaPermissions: ['audit:view'] });

      const res = await request(app).get('/api/rbac/my-permissions').set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.mfaPermissions).toEqual(['audit:view']);
    });
  });

  describe('PUT /api/rbac/permissions/:role', () => {
    it('keeps the wildcard when the admin role is saved without it', async () => {
      await seedRole('admin', ['*', 'user:view']);

      const res = await request(app)
        .put('/api/rbac/permissions/admin')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'admin-save-without-wildcard')
        .send({ permissions: ['user:view', 'audit:view'] });

      expect(res.status).toBe(200);
      expect(res.body.permissions).toEqual(expect.arrayContaining(['*', 'user:view', 'audit:view']));

      const stored = await runWithTenant({ firmId: firm._id }, () => RolePermission.findOne({ role: 'admin' }).lean());
      expect(stored.permissions).toEqual(expect.arrayContaining(['*', 'user:view', 'audit:view']));

      const entry = await runWithTenant({ firmId: firm._id }, () => AuditLog.findOne({ action: 'ROLE_PERMISSIONS_CHANGED' }).lean());
      expect(entry).not.toBeNull();
      expect(entry.details.after).toEqual(expect.arrayContaining(['*']));
    });

    it('does not add the wildcard to another role', async () => {
      await seedRole('manager', ['*']);

      const res = await request(app)
        .put('/api/rbac/permissions/manager')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'manager-save-plain-list')
        .send({ permissions: ['invoice:view'] });

      expect(res.status).toBe(200);
      expect(res.body.permissions).toEqual(['invoice:view']);
    });
  });

  describe('PUT /api/rbac/workspace-profile/:role', () => {
    it('refuses to move the admin role out of the office workspace', async () => {
      await seedRole('admin', ['*'], { workspaceProfile: 'office' });

      const res = await request(app)
        .put('/api/rbac/workspace-profile/admin')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'admin-profile-to-mr')
        .send({ workspaceProfile: 'mr', reason: 'testing the lockout guard' });

      expect(res.status).toBe(409);
      expect(res.body.error).toBe(ADMIN_LOCKOUT_MESSAGE);

      const stored = await runWithTenant({ firmId: firm._id }, () => RolePermission.findOne({ role: 'admin' }).lean());
      expect(stored.workspaceProfile).toBe('office');
    });

    it('accepts the office profile for the admin role', async () => {
      await seedRole('admin', ['*'], { workspaceProfile: 'office' });

      const res = await request(app)
        .put('/api/rbac/workspace-profile/admin')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'admin-profile-stays-office')
        .send({ workspaceProfile: 'office', reason: 'keeping access control reachable' });

      expect(res.status).toBe(200);
      expect(res.body.workspaceProfile).toBe('office');
    });

    it('still moves a non-admin role', async () => {
      await seedRole('manager', ['invoice:view'], { workspaceProfile: 'office' });

      const res = await request(app)
        .put('/api/rbac/workspace-profile/manager')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Idempotency-Key', 'manager-profile-to-mr')
        .send({ workspaceProfile: 'mr', reason: 'MR pilot starts Monday' });

      expect(res.status).toBe(200);
      expect(res.body.workspaceProfile).toBe('mr');
    });
  });
});

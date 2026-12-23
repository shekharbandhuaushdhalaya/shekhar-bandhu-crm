process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-user-preferences-secret-123456';

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const User = require('../models/User');
const UserFirm = require('../models/UserFirm');
const RolePermission = require('../models/RolePermission');
const AuditLog = require('../models/AuditLog');
const { clearPermissionCache } = require('../middleware/authorize');
const { router: authRoutes } = require('../routes/auth/auth');

let mongoServer;
let app;
let firmId;

function tokenFor(user) {
  return jwt.sign({ id: String(user._id), firmId: String(firmId), role: 'agent' }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

function get(path, user) {
  return request(app).get(path).set('Authorization', `Bearer ${tokenFor(user)}`);
}

function patch(path, user, body, key) {
  return request(app)
    .patch(path)
    .set('Authorization', `Bearer ${tokenFor(user)}`)
    .set('Idempotency-Key', key || `prefs-${Math.random().toString(36).slice(2)}`)
    .send(body);
}

async function makeUser({ email, role = 'agent' }) {
  const user = await User.create({ name: email.split('@')[0], email, password: 'x'.repeat(20), role });
  await UserFirm.create({ userId: user._id, firmId, role, isDefault: true, active: true });
  return user;
}

describe('per-user display preferences', () => {
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    app = express();
    app.use(express.json());
    app.use('/api/auth', authRoutes);
  }, 60000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    clearPermissionCache();
    await mongoose.connection.dropDatabase();
    firmId = new mongoose.Types.ObjectId();
    await RolePermission.create([
      { role: 'admin', firmId, permissions: ['*'], workspaceProfile: 'office' },
      { role: 'agent', firmId, permissions: ['customer:view'], workspaceProfile: 'office' },
    ]);
  });

  test('a user who never chose anything gets the simple home off and English', async () => {
    const user = await makeUser({ email: 'fresh@example.test' });

    const res = await get('/api/auth/me/preferences', user);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ simpleHome: false, uiLanguage: 'en' });
  });

  test('a user turns the simple home on for themselves and it is stored on the user', async () => {
    const user = await makeUser({ email: 'self@example.test' });

    const res = await patch('/api/auth/me/preferences', user, { simpleHome: true, uiLanguage: 'hi' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ simpleHome: true, uiLanguage: 'hi', userId: String(user._id) });
    const stored = await User.findById(user._id).lean();
    expect(stored.preferences).toMatchObject({ simpleHome: true, uiLanguage: 'hi' });
    expect((await get('/api/auth/me/preferences', user)).body).toEqual({ simpleHome: true, uiLanguage: 'hi' });
  });

  test('the body is an allow-list: an unknown field is refused, not ignored', async () => {
    const user = await makeUser({ email: 'strict@example.test' });

    const res = await patch('/api/auth/me/preferences', user, { simpleHome: true, theme: 'dark' });

    expect(res.status).toBe(400);
    expect((await User.findById(user._id).lean()).preferences.simpleHome).toBe(false);
  });

  test('a language outside en and hi is refused', async () => {
    const user = await makeUser({ email: 'lang@example.test' });

    const res = await patch('/api/auth/me/preferences', user, { uiLanguage: 'fr' });

    expect(res.status).toBe(400);
  });

  test('a userId that is not a user id is refused, not handed to the database', async () => {
    const owner = await makeUser({ email: 'malformed@example.test', role: 'admin' });

    const res = await patch('/api/auth/me/preferences', owner, { userId: 'not-an-id', simpleHome: true });

    expect(res.status).toBe(400);
  });

  test('a body with no preference in it is refused rather than answered as a no-op', async () => {
    const user = await makeUser({ email: 'empty@example.test' });

    const res = await patch('/api/auth/me/preferences', user, { reason: 'nothing to change' });

    expect(res.status).toBe(400);
  });

  test('the owner turns it on for one person at a time; a colleague cannot', async () => {
    const owner = await makeUser({ email: 'owner@example.test', role: 'admin' });
    const staff = await makeUser({ email: 'staff@example.test', role: 'agent' });
    const target = await makeUser({ email: 'target@example.test', role: 'agent' });

    const refused = await patch('/api/auth/me/preferences', staff, { userId: String(target._id), simpleHome: true });
    expect(refused.status).toBe(403);
    expect((await User.findById(target._id).lean()).preferences.simpleHome).toBe(false);

    const allowed = await patch('/api/auth/me/preferences', owner, { userId: String(target._id), simpleHome: true, reason: 'pilot user' });
    expect(allowed.status).toBe(200);
    expect((await User.findById(target._id).lean()).preferences.simpleHome).toBe(true);
  });

  test('every change leaves an audit entry naming the user and the new value', async () => {
    const owner = await makeUser({ email: 'auditor@example.test', role: 'admin' });
    const target = await makeUser({ email: 'audited@example.test', role: 'agent' });

    const res = await patch('/api/auth/me/preferences', owner, { userId: String(target._id), simpleHome: true, reason: 'pilot user' });
    expect(res.status).toBe(200);

    // The entry is written before the response, so it is already there; the raw
    // collection is read because the audit tenant filter needs a request context this
    // test no longer has.
    let entry = null;
    for (let attempt = 0; attempt < 40 && !entry; attempt += 1) {
      const rows = await AuditLog.collection.find({ action: 'USER_PREFERENCES_UPDATED' }).toArray();
      entry = rows.find(row => (row.description || '').includes('audited')) || null;
      if (!entry) await new Promise(resolve => setTimeout(resolve, 50));
    }
    expect(entry).not.toBeNull();
    expect(entry.description).toContain('simpleHome');
    expect(entry.description).toContain('true');
    expect(entry.userEmail).toBe('auditor@example.test');
  });
});

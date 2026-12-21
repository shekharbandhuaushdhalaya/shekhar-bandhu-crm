/**
 * The MFA policy is a login-time decision, so it is tested through a real login against a
 * real in-memory database: the rule depends on the firm membership's role, which only
 * exists once the membership is resolved.
 */
const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Firm = require('../models/Firm');
const User = require('../models/User');
const UserFirm = require('../models/UserFirm');
const AuditLog = require('../models/AuditLog');
const { router } = require('../routes/auth/auth');

let mongoServer;
let app;
let firm;
const PASSWORD = 'correct horse battery staple';

const originalEnv = { ...process.env };

async function makeUser({ email, role, mfaEnabled = false }) {
  const user = await User.create({
    name: `Test ${role}`,
    email,
    password: await bcrypt.hash(PASSWORD, 4),
    role: role === 'owner' ? 'admin' : role,
    mfaEnabled,
    ...(mfaEnabled ? { mfaSecret: 'JBSWY3DPEHPK3PXP' } : {})
  });
  await UserFirm.create({ userId: user._id, firmId: firm._id, role, isDefault: true, active: true });
  return user;
}

const login = (email) =>
  request(app).post('/api/auth/login').send({ email, password: PASSWORD });

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  app = express();
  app.use(express.json());
  app.use('/api/auth', router);
  firm = await Firm.create({ name: 'MFA Test Firm' });
}, 60000);

afterAll(async () => {
  process.env = { ...originalEnv };
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await AuditLog.deleteMany({});
  delete process.env.MFA_ENFORCEMENT;
  delete process.env.MFA_REQUIRED_ROLES;
});

describe('MFA policy at login', () => {
  it('off lets an unenrolled owner in and says nothing about MFA', async () => {
    process.env.MFA_ENFORCEMENT = 'off';
    await makeUser({ email: 'off@example.com', role: 'owner' });

    const res = await login('off@example.com');

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.mfaEnrollmentRequired).toBe(false);
    expect(await AuditLog.countDocuments({ action: 'LOGIN_MFA_MISSING' })).toBe(0);
  });

  it('warn is the default and lets the owner in while flagging enrolment', async () => {
    await makeUser({ email: 'warn@example.com', role: 'owner' });

    const res = await login('warn@example.com');

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.mfaEnrollmentRequired).toBe(true);
    const audit = await AuditLog.findOne({ action: 'LOGIN_MFA_MISSING' }).lean();
    expect(audit).toBeTruthy();
    expect(audit.description).toMatch(/owner/);
  });

  it('block refuses the login and issues no token', async () => {
    process.env.MFA_ENFORCEMENT = 'block';
    await makeUser({ email: 'block@example.com', role: 'owner' });

    const res = await login('block@example.com');

    expect(res.status).toBe(403);
    expect(res.body.mfaEnrollmentRequired).toBe(true);
    expect(res.body.token).toBeUndefined();
    expect(res.body.error).toMatch(/two-factor/i);
    expect(await AuditLog.countDocuments({ action: 'LOGIN_BLOCKED_MFA' })).toBe(1);
  });

  it('block does not touch a role outside the required list', async () => {
    process.env.MFA_ENFORCEMENT = 'block';
    await makeUser({ email: 'agent@example.com', role: 'agent' });

    const res = await login('agent@example.com');

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.mfaEnrollmentRequired).toBe(false);
  });

  it('an unrecognised value falls back to warn rather than to block', async () => {
    process.env.MFA_ENFORCEMENT = 'blocc';
    await makeUser({ email: 'typo@example.com', role: 'owner' });

    const res = await login('typo@example.com');

    expect(res.status).toBe(200);
    expect(res.body.mfaEnrollmentRequired).toBe(true);
  });

  it('MFA_REQUIRED_ROLES replaces the default list', async () => {
    process.env.MFA_ENFORCEMENT = 'block';
    process.env.MFA_REQUIRED_ROLES = 'manager';
    await makeUser({ email: 'not-listed@example.com', role: 'owner' });

    const res = await login('not-listed@example.com');

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
  });

  it('a user who has enrolled is unaffected by block', async () => {
    process.env.MFA_ENFORCEMENT = 'block';
    await makeUser({ email: 'enrolled@example.com', role: 'owner', mfaEnabled: true });

    const res = await login('enrolled@example.com');

    expect(res.status).toBe(200);
    expect(res.body.mfaRequired).toBe(true);
    expect(res.body.token).toBeUndefined();
    expect(await AuditLog.countDocuments({ action: 'LOGIN_BLOCKED_MFA' })).toBe(0);
  });
});

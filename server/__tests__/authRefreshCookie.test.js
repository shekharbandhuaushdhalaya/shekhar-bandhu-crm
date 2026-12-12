const express = require('express');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const UserFirm = require('../models/UserFirm');
const RefreshSession = require('../models/RefreshSession');

jest.mock('../models/User', () => ({ findOne: jest.fn(), findById: jest.fn(), updateOne: jest.fn(), exists: jest.fn() }));
jest.mock('../models/Firm', () => ({ create: jest.fn() }));
jest.mock('../models/UserFirm', () => ({ findOne: jest.fn(), create: jest.fn(), updateOne: jest.fn() }));
jest.mock('../models/RefreshSession', () => ({ create: jest.fn(), findOne: jest.fn(), findOneAndUpdate: jest.fn(), updateOne: jest.fn(), updateMany: jest.fn(), find: jest.fn() }));
jest.mock('../models/Otp', () => ({ findOne: jest.fn(), findOneAndDelete: jest.fn(), findOneAndUpdate: jest.fn(), deleteOne: jest.fn(), updateOne: jest.fn() }));
jest.mock('../utils/agentTracker', () => ({ trackAgentActivity: jest.fn() }));
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next(), getRolePermissions: jest.fn() }));
jest.mock('../middleware/idempotency', () => (req, res, next) => next());
jest.mock('../middleware/validate', () => ({ validate: () => (req, res, next) => next() }));
jest.mock('../validation/schemas', () => ({ userSchema: { partial: () => ({}) }, loginSchema: {}, updateProfileSchema: {}, changePasswordSchema: {} }));
jest.mock('../middleware/authenticateJWT', () => ({
  authenticateJWT: (req, res, next) => { req.user = { id: 'u1', firmId: 'f1', role: 'admin', firmRole: 'admin' }; next(); },
}));
jest.mock('../utils/whatsappService', () => ({ sendWhatsAppNotification: jest.fn() }));
jest.mock('../utils/workspaceProfiles', () => ({
  isWorkspacesEnabled: jest.fn().mockResolvedValue(false),
  resolveWorkspaceProfile: jest.fn().mockResolvedValue('office'),
}));
jest.mock('../src/config', () => ({ jwtSecret: 'test-secret', isProduction: false, refreshTokenTtlDays: 30, accessTokenTtl: '15m', twilio: {} }));
jest.mock('jsonwebtoken', () => ({ sign: jest.fn(() => 'access-token'), verify: jest.fn() }));
jest.mock('bcryptjs', () => ({ genSalt: jest.fn(), hash: jest.fn(), compare: jest.fn().mockResolvedValue(true) }));
jest.mock('../services/jobQueue', () => ({ registerJobHandler: jest.fn(), enqueue: jest.fn().mockResolvedValue({}) }));

const { router } = require('../routes/auth/auth');

const loginUser = {
  _id: 'u1',
  name: 'Asha Rao',
  email: 'asha@example.com',
  password: 'stored-hash',
  role: 'admin',
  canAccessCash: true,
  mustChangePassword: false,
  failedLoginAttempts: 0,
  lockedUntil: null,
};

const membership = { userId: 'u1', firmId: 'f1', role: 'admin', active: true, isDefault: true };

function findByIdResult(user) {
  return { select: jest.fn().mockResolvedValue(user), lean: jest.fn().mockResolvedValue(user) };
}

function cookieHeader(response) {
  const cookies = response.headers['set-cookie'] || [];
  const refresh = cookies.find((value) => value.startsWith('sb_rt='));
  return refresh || null;
}

describe('refresh token cookie for browser sessions', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/auth', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    bcrypt.compare.mockResolvedValue(true);
    RefreshSession.create.mockResolvedValue({});
    RefreshSession.updateOne.mockResolvedValue({});
  });

  it('sets an httpOnly refresh cookie when a password login succeeds', async () => {
    User.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue(loginUser) });
    User.findById.mockReturnValue(findByIdResult({ _id: 'u1', mfaEnabled: false }));
    UserFirm.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue(membership) });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'asha@example.com', password: 'correct-horse' });

    expect(res.status).toBe(200);
    expect(res.body.token).toBe('access-token');

    const refreshCookie = cookieHeader(res);
    expect(refreshCookie).toBeTruthy();
    expect(refreshCookie).toMatch(/HttpOnly/i);
    expect(refreshCookie).toMatch(/Path=\/api\/auth/);
    expect(refreshCookie).toMatch(/SameSite=Lax/i);
    expect(refreshCookie).not.toMatch(/Secure/i);
  });

  it('mints an access token from the cookie alone and rotates the cookie', async () => {
    RefreshSession.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue({
      _id: 's1',
      userId: 'u1',
      firmId: 'f1',
      createdAt: new Date(Date.now() - 60000),
      expiresAt: new Date(Date.now() + 86400000),
    }) });
    User.findById.mockReturnValue(findByIdResult({ _id: 'u1', name: 'Asha Rao', role: 'admin' }));
    UserFirm.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue(membership) });
    RefreshSession.findOneAndUpdate.mockReturnValue({ lean: jest.fn().mockResolvedValue({ _id: 's1' }) });

    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', 'sb_rt=first-refresh-token')
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.token).toBe('access-token');

    const rotated = cookieHeader(res);
    expect(rotated).toBeTruthy();
    expect(rotated).not.toContain('first-refresh-token');
    expect(RefreshSession.findOneAndUpdate).toHaveBeenCalledTimes(1);
  });

  it('still rejects a refresh request that carries no body token and no cookie', async () => {
    const res = await request(app).post('/api/auth/refresh').send({});

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Refresh token required');
    expect(RefreshSession.findOne).not.toHaveBeenCalled();
  });

  it('clears the cookie when the stored session is gone', async () => {
    RefreshSession.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue(null) });

    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', 'sb_rt=dead-token')
      .send({});

    expect(res.status).toBe(401);
    expect(cookieHeader(res)).toMatch(/Expires=Thu, 01 Jan 1970/);
  });

  it('revokes the cookie session and clears the cookie on logout', async () => {
    const res = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', 'sb_rt=logout-token')
      .send({});

    expect(res.status).toBe(200);
    expect(RefreshSession.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u1' }),
      expect.objectContaining({ $set: expect.objectContaining({ revokedAt: expect.any(Date) }) })
    );
    expect(cookieHeader(res)).toMatch(/Expires=Thu, 01 Jan 1970/);
  });
});

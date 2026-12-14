const express = require('express');
const request = require('supertest');

jest.mock('../models/User', () => ({ findById: jest.fn() }));
jest.mock('../models/UserFirm', () => ({ findOne: jest.fn() }));
jest.mock('../models/RolePermission', () => ({ getEffectivePermissions: jest.fn() }));
jest.mock('../utils/agentTracker', () => ({ trackAgentActivity: jest.fn() }));
jest.mock('../src/config', () => ({
  jwtSecret: 'test-secret',
  enforceTenancy: true,
  authenticatedUserRateLimitPerMinute: 1000,
  isProduction: false,
}));
jest.mock('jsonwebtoken', () => {
  const actual = jest.requireActual('jsonwebtoken');
  return { ...actual, verify: jest.fn() };
});

const jwt = require('jsonwebtoken');
const User = require('../models/User');
const UserFirm = require('../models/UserFirm');
const RolePermission = require('../models/RolePermission');
const { authenticateJWT, invalidateAuthCache } = require('../middleware/authenticateJWT');
const { authorize, clearPermissionCache } = require('../middleware/authorize');

function buildApp() {
  const app = express();
  app.get('/protected', authenticateJWT, (req, res) => res.json({ ok: true, user: req.user.id }));
  app.get(
    '/authorized',
    (req, res, next) => { req.user = { id: 'u1', role: 'admin', firmRole: 'admin', firmId: 'f1' }; next(); },
    authorize('inventory:view'),
    (req, res) => res.json({ ok: true })
  );
  return app;
}

function leanUser(user) {
  return { select: () => ({ lean: async () => user }) };
}

describe('authentication failure diagnostics', () => {
  let app;
  let errorSpy;

  beforeAll(() => { app = buildApp(); });

  beforeEach(() => {
    jest.clearAllMocks();
    clearPermissionCache();
    invalidateAuthCache();
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => errorSpy.mockRestore());

  it('reports an infrastructure failure as unavailable rather than an invalid token', async () => {
    jwt.verify.mockReturnValue({ id: 'u1', firmId: 'f1', iat: Math.floor(Date.now() / 1000) });
    User.findById.mockReturnValue(leanUser({ _id: 'u1', role: 'admin' }));
    UserFirm.findOne.mockReturnValue({ lean: () => Promise.reject(new Error('connection reset by peer')) });

    const res = await request(app).get('/protected').set('Authorization', 'Bearer token');

    expect(res.status).toBe(503);
    expect(res.body.error).toMatch(/temporarily unavailable/i);
    expect(errorSpy).toHaveBeenCalled();
    expect(JSON.stringify(errorSpy.mock.calls)).toContain('connection reset by peer');
  });

  it('still answers a bad token with 403 and does not log it as a server error', async () => {
    jwt.verify.mockImplementation(() => { throw new jwt.JsonWebTokenError('invalid signature'); });

    const res = await request(app).get('/protected').set('Authorization', 'Bearer token');

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/invalid or expired token/i);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('logs an authorization lookup failure instead of answering a silent 500', async () => {
    RolePermission.getEffectivePermissions.mockRejectedValue(new Error('permission store offline'));

    const res = await request(app).get('/authorized');

    expect(res.status).toBe(500);
    expect(errorSpy).toHaveBeenCalled();
    expect(JSON.stringify(errorSpy.mock.calls)).toContain('permission store offline');
  });

  it('reads the user and membership once for a burst of parallel requests', async () => {
    jwt.verify.mockReturnValue({ id: 'u1', firmId: 'f1', iat: Math.floor(Date.now() / 1000) });
    User.findById.mockReturnValue(leanUser({ _id: 'u1', role: 'admin' }));
    UserFirm.findOne.mockReturnValue({ lean: async () => ({ role: 'admin', firmId: 'f1', active: true }) });

    await Promise.all([
      request(app).get('/protected').set('Authorization', 'Bearer token').set('x-firm-id', 'f1'),
      request(app).get('/protected').set('Authorization', 'Bearer token').set('x-firm-id', 'f1'),
      request(app).get('/protected').set('Authorization', 'Bearer token').set('x-firm-id', 'f1'),
    ]);

    expect(User.findById).toHaveBeenCalledTimes(1);
    expect(UserFirm.findOne).toHaveBeenCalledTimes(1);
  });

  it('drops the cached identity so a revoked membership is refused on the next request', async () => {
    jwt.verify.mockReturnValue({ id: 'u1', firmId: 'f1', iat: Math.floor(Date.now() / 1000) });
    User.findById.mockReturnValue(leanUser({ _id: 'u1', role: 'admin' }));
    UserFirm.findOne.mockReturnValue({ lean: async () => ({ role: 'admin', firmId: 'f1', active: true }) });

    const allowed = await request(app).get('/protected').set('Authorization', 'Bearer token').set('x-firm-id', 'f1');
    expect(allowed.status).toBe(200);

    UserFirm.findOne.mockReturnValue({ lean: async () => null });
    invalidateAuthCache('u1');

    const refused = await request(app).get('/protected').set('Authorization', 'Bearer token').set('x-firm-id', 'f1');
    expect(refused.status).toBe(403);
  });
});

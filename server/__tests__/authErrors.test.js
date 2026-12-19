const express = require('express');
const request = require('supertest');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const Otp = require('../models/Otp');
const User = require('../models/User');
const RefreshSession = require('../models/RefreshSession');

jest.mock('../models/User', () => ({ exists: jest.fn(), findOne: jest.fn(), findById: jest.fn(), updateOne: jest.fn(), create: jest.fn(), findByIdAndUpdate: jest.fn() }));
jest.mock('../models/Firm', () => ({ create: jest.fn() }));
jest.mock('../models/UserFirm', () => ({ findOne: jest.fn(), findOneAndUpdate: jest.fn(), create: jest.fn(), updateOne: jest.fn() }));
jest.mock('../models/RefreshSession', () => ({ create: jest.fn(), findOne: jest.fn(), findOneAndUpdate: jest.fn(), updateOne: jest.fn(), updateMany: jest.fn(), find: jest.fn() }));
jest.mock('../models/Otp', () => ({ findOne: jest.fn(), findOneAndDelete: jest.fn(), findOneAndUpdate: jest.fn(), deleteOne: jest.fn(), updateOne: jest.fn() }));
jest.mock('../utils/agentTracker', () => ({ trackAgentActivity: jest.fn() }));
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next(), getRolePermissions: jest.fn() }));
jest.mock('../middleware/idempotency', () => (req, res, next) => next());
jest.mock('../middleware/validate', () => ({ validate: () => (req, res, next) => next() }));
jest.mock('../validation/schemas', () => ({ userSchema: { partial: () => ({}) }, loginSchema: {}, updateProfileSchema: {}, changePasswordSchema: {} }));
jest.mock('../middleware/authenticateJWT', () => ({ authenticateJWT: (req, res, next) => next() }));
jest.mock('../utils/whatsappService', () => ({ sendWhatsAppNotification: jest.fn() }));
jest.mock('../src/config', () => ({ jwtSecret: 'test-secret', isProduction: false, refreshTokenTtlDays: 30, accessTokenTtl: '15m', twilio: {} }));
jest.mock('jsonwebtoken', () => ({ sign: jest.fn(() => 'token'), verify: jest.fn() }));
jest.mock('bcryptjs', () => ({ genSalt: jest.fn(), hash: jest.fn(), compare: jest.fn() }));
jest.mock('../services/jobQueue', () => ({ registerJobHandler: jest.fn(), enqueue: jest.fn().mockResolvedValue({}) }));

const { router } = require('../routes/auth/auth');

describe('authentication route error responses', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.set('trust proxy', 1);
    app.use('/api/auth', router);
  });

  afterEach(() => jest.clearAllMocks());

  it('rate limits repeated password-reset requests by client IP', async () => {
    User.findOne.mockResolvedValue(null);
    let lastResponse;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      lastResponse = await request(app)
        .post('/api/auth/forgot-password')
        .set('X-Forwarded-For', '203.0.113.78')
        .send({ email: 'unknown@example.com' });
    }
    expect(lastResponse.status).toBe(429);
    expect(lastResponse.body.error).toBe('Too many password reset attempts. Please wait before trying again.');
  });

  it('rejects object-shaped email and firm identifiers before database access', async () => {
    const login = await request(app).post('/api/auth/login').send({
      email: { $ne: null }, password: 'not-a-real-password'
    });
    expect(login.status).toBe(400);
    expect(User.findOne).not.toHaveBeenCalled();

    const firmSwitch = await request(app).post('/api/auth/firms/switch').send({
      firmId: { $ne: null }
    });
    expect(firmSwitch.status).toBe(400);
  });

  it('does not expose OTP storage errors from WhatsApp verification', async () => {
    Otp.findOne.mockRejectedValue(new Error('private OTP database connection details'));

    const res = await request(app)
      .post('/api/auth/whatsapp/verify-otp')
      .send({ phone: '+919876543210', code: '123456' });

    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Unable to complete authentication request');
    expect(res.body.error).not.toContain('database connection');
  });
  it('stores only a peppered hash for password reset codes and does not expose a reset token', async () => {
    User.findOne.mockResolvedValue({ _id: 'user-1', email: 'person@example.com' });
    Otp.findOneAndUpdate.mockResolvedValue({});
    const res = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'PERSON@example.com' });

    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/If that email address is registered/);
    expect(res.body).not.toHaveProperty('resetToken');
    expect(Otp.findOneAndUpdate).toHaveBeenCalledWith(
      { phone: 'email:person@example.com' },
      expect.objectContaining({
        code: '',
        codeHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        attempts: 0,
        expiresAt: expect.any(Date)
      }),
      { upsert: true, returnDocument: 'after' }
    );
  });

  it('rejects an expired password reset code', async () => {
    Otp.findOne.mockResolvedValue({
      _id: 'otp-expired',
      codeHash: 'a'.repeat(64),
      attempts: 0,
      expiresAt: new Date(Date.now() - 1000),
    });

    const res = await request(app)
      .post('/api/auth/reset-password')
      .set('X-Forwarded-For', '198.51.100.21')
      .send({ email: 'person@example.com', code: '123456', newPassword: 'a-strong-new-password' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid or expired reset code');
    expect(Otp.findOneAndDelete).not.toHaveBeenCalled();
    expect(User.findOne).not.toHaveBeenCalled();
  });

  it('increments the failed reset-code attempt counter without consuming the code', async () => {
    const otpRecord = {
      _id: 'otp-attempt',
      codeHash: 'a'.repeat(64),
      attempts: 4,
      expiresAt: new Date(Date.now() + 60_000),
    };
    Otp.findOne.mockResolvedValue(otpRecord);

    const res = await request(app)
      .post('/api/auth/reset-password')
      .set('X-Forwarded-For', '198.51.100.24')
      .send({ email: 'person@example.com', code: '123456', newPassword: 'a-strong-new-password' });

    expect(res.status).toBe(400);
    expect(Otp.updateOne).toHaveBeenCalledWith(
      { _id: 'otp-attempt', attempts: { $lt: 5 } },
      { $inc: { attempts: 1 } }
    );
    expect(Otp.findOneAndDelete).not.toHaveBeenCalled();
    expect(User.findOne).not.toHaveBeenCalled();
  });

  it('deletes a reset code after its failed-attempt limit is reached', async () => {
    Otp.findOne.mockResolvedValue({
      _id: 'otp-locked',
      codeHash: 'a'.repeat(64),
      attempts: 5,
      expiresAt: new Date(Date.now() + 60_000),
    });

    const res = await request(app)
      .post('/api/auth/reset-password')
      .set('X-Forwarded-For', '198.51.100.22')
      .send({ email: 'person@example.com', code: '123456', newPassword: 'a-strong-new-password' });

    expect(res.status).toBe(429);
    expect(Otp.deleteOne).toHaveBeenCalledWith({ _id: 'otp-locked' });
    expect(Otp.findOneAndDelete).not.toHaveBeenCalled();
  });

  it('consumes a valid reset code once, updates the password, and rejects replay', async () => {
    const code = '246810';
    const codeHash = crypto.createHmac('sha256', 'test-secret')
      .update(`password-reset:${code}`)
      .digest('hex');
    const otpRecord = {
      _id: 'otp-valid',
      codeHash,
      attempts: 0,
      expiresAt: new Date(Date.now() + 60_000),
    };
    const user = {
      _id: 'user-reset',
      email: 'person@example.com',
      save: jest.fn().mockResolvedValue(undefined),
    };
    Otp.findOne
      .mockResolvedValueOnce(otpRecord)
      .mockResolvedValueOnce(null);
    Otp.findOneAndDelete.mockResolvedValueOnce(otpRecord);
    User.findOne.mockResolvedValue(user);
    bcrypt.genSalt.mockResolvedValue('test-salt');
    bcrypt.hash.mockResolvedValue('new-password-hash');
    RefreshSession.updateMany.mockResolvedValue({ modifiedCount: 1 });

    const first = await request(app)
      .post('/api/auth/reset-password')
      .set('X-Forwarded-For', '198.51.100.23')
      .send({ email: 'PERSON@example.com', code, newPassword: 'a-strong-new-password' });

    expect(first.status).toBe(200);
    expect(user.password).toBe('new-password-hash');
    expect(user.mustChangePassword).toBe(false);
    expect(user.save).toHaveBeenCalledTimes(1);
    expect(Otp.findOneAndDelete).toHaveBeenCalledWith(expect.objectContaining({
      _id: 'otp-valid',
      codeHash,
      expiresAt: expect.objectContaining({ $gt: expect.any(Date) }),
      attempts: { $lt: 5 },
    }));
    expect(RefreshSession.updateMany).toHaveBeenCalled();

    const replay = await request(app)
      .post('/api/auth/reset-password')
      .set('X-Forwarded-For', '198.51.100.23')
      .send({ email: 'person@example.com', code, newPassword: 'another-strong-password' });

    expect(replay.status).toBe(400);
    expect(Otp.findOneAndDelete).toHaveBeenCalledTimes(1);
    expect(user.save).toHaveBeenCalledTimes(1);
  });

  it('returns the same password-reset response for an unknown email without creating an OTP', async () => {
    User.findOne.mockResolvedValue(null);
    const res = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'unknown@example.com' });

    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/If that email address is registered/);
    expect(Otp.findOneAndUpdate).not.toHaveBeenCalled();
  });

});

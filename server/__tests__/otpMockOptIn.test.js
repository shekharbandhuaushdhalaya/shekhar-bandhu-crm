const express = require('express');
const request = require('supertest');

jest.mock('../models/User', () => ({ exists: jest.fn(), findOne: jest.fn(), findById: jest.fn(), updateOne: jest.fn(), create: jest.fn(), findByIdAndUpdate: jest.fn() }));
jest.mock('../models/Firm', () => ({ create: jest.fn() }));
jest.mock('../models/UserFirm', () => ({ findOne: jest.fn(), findOneAndUpdate: jest.fn(), create: jest.fn(), updateOne: jest.fn() }));
jest.mock('../models/RefreshSession', () => ({ create: jest.fn(), findOne: jest.fn(), findOneAndUpdate: jest.fn(), updateOne: jest.fn(), updateMany: jest.fn(), find: jest.fn() }));
jest.mock('../models/Otp', () => ({ findOne: jest.fn(), findOneAndDelete: jest.fn(), findOneAndUpdate: jest.fn().mockResolvedValue({}), deleteOne: jest.fn(), updateOne: jest.fn() }));
jest.mock('../utils/agentTracker', () => ({ trackAgentActivity: jest.fn() }));
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next(), getRolePermissions: jest.fn() }));
jest.mock('../middleware/idempotency', () => (req, res, next) => next());
jest.mock('../middleware/validate', () => ({ validate: () => (req, res, next) => next() }));
jest.mock('../middleware/authenticateJWT', () => ({ authenticateJWT: (req, res, next) => next() }));
jest.mock('../utils/whatsappService', () => ({ sendWhatsAppNotification: jest.fn().mockResolvedValue({ success: true, simulated: false }) }));
jest.mock('../src/config', () => ({ jwtSecret: 'test-secret', isProduction: false, isDevelopment: false, refreshTokenTtlDays: 30, accessTokenTtl: '15m', twilio: {} }));
jest.mock('jsonwebtoken', () => ({ sign: jest.fn(() => 'token'), verify: jest.fn() }));
jest.mock('../services/jobQueue', () => ({ registerJobHandler: jest.fn(), enqueue: jest.fn().mockResolvedValue({}) }));

const { router } = require('../routes/auth/auth');

describe('mock OTP is an explicit opt-in', () => {
  let app;
  const original = { NODE_ENV: process.env.NODE_ENV, ALLOW_MOCK_OTP: process.env.ALLOW_MOCK_OTP };

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/auth', router);
  });

  afterEach(() => {
    process.env.NODE_ENV = original.NODE_ENV;
    if (original.ALLOW_MOCK_OTP === undefined) delete process.env.ALLOW_MOCK_OTP;
    else process.env.ALLOW_MOCK_OTP = original.ALLOW_MOCK_OTP;
  });

  const send = () => request(app).post('/api/auth/whatsapp/send-otp').send({ phone: '9876543210' });

  it('does not echo the code from a development process unless the flag is set', async () => {
    process.env.NODE_ENV = 'development';
    delete process.env.ALLOW_MOCK_OTP;

    const res = await send();

    expect(res.status).toBe(200);
    expect(res.body.devOtp).toBeUndefined();
    expect(res.body).not.toHaveProperty('devOtp');
  });

  it('does not echo the code from a process whose NODE_ENV is unset', async () => {
    delete process.env.NODE_ENV;
    delete process.env.ALLOW_MOCK_OTP;

    const res = await send();

    expect(res.status).toBe(200);
    expect(res.body).not.toHaveProperty('devOtp');
  });

  it('echoes the code when the flag and a test process are both present', async () => {
    process.env.NODE_ENV = 'test';
    process.env.ALLOW_MOCK_OTP = 'true';

    const res = await send();

    expect(res.status).toBe(200);
    expect(res.body.devOtp).toBe('123456');
  });

  it('refuses to boot in production with the mock flag set', () => {
    const env = { ...process.env, NODE_ENV: 'production', ALLOW_MOCK_OTP: 'true', JWT_SECRET: 'x'.repeat(40), PUBLIC_FIRM_ID: 'a'.repeat(24), ALLOWED_ORIGINS: 'https://app.example.com', MONGODB_URI: 'mongodb://localhost:27017/x' };
    jest.isolateModules(() => {
      const previous = process.env;
      process.env = env;
      try {
        expect(() => jest.requireActual('../src/config')).toThrow(/ALLOW_MOCK_OTP must be false in production/);
      } finally {
        process.env = previous;
      }
    });
  });

  it('exports isDevelopment, which server.js reads but never received', () => {
    jest.isolateModules(() => {
      const previous = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      try {
        const config = jest.requireActual('../src/config');
        expect(config.isDevelopment).toBe(true);
        expect(config.isProduction).toBe(false);
      } finally {
        process.env.NODE_ENV = previous;
      }
    });
  });
});

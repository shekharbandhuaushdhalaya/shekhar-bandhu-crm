/**
 * The idle timeout is enforced where the session is actually extended, so it is tested
 * against a real database and the real refresh handler. With the flag unset the
 * behaviour must be exactly what it was before the flag existed.
 */
const express = require('express');
const crypto = require('crypto');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Firm = require('../models/Firm');
const User = require('../models/User');
const UserFirm = require('../models/UserFirm');
const RefreshSession = require('../models/RefreshSession');
const { router } = require('../routes/auth/auth');

let mongoServer;
let app;
let firm;
let user;
const originalEnv = { ...process.env };

const hash = (raw) => crypto.createHash('sha256').update(raw).digest('hex');

async function makeSession({ raw, idleForMinutes = 0 }) {
  return RefreshSession.create({
    userId: user._id,
    firmId: firm._id,
    tokenHash: hash(raw),
    sessionId: crypto.randomUUID(),
    expiresAt: new Date(Date.now() + 86400000),
    lastUsedAt: new Date(Date.now() - idleForMinutes * 60000)
  });
}

const refresh = (raw) => request(app).post('/api/auth/refresh').send({ refreshToken: raw });

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  app = express();
  app.use(express.json());
  app.use('/api/auth', router);
  firm = await Firm.create({ name: 'Idle Test Firm' });
  user = await User.create({
    name: 'Idle Tester',
    email: 'idle@example.com',
    password: 'not-used-by-refresh',
    role: 'agent'
  });
  await UserFirm.create({ userId: user._id, firmId: firm._id, role: 'agent', isDefault: true, active: true });
}, 60000);

afterAll(async () => {
  process.env = { ...originalEnv };
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await RefreshSession.deleteMany({});
  delete process.env.SESSION_IDLE_TIMEOUT_MINUTES;
});

describe('session idle timeout', () => {
  it('is off by default: a week-old session still refreshes', async () => {
    await makeSession({ raw: 'week-old', idleForMinutes: 7 * 24 * 60 });

    const res = await refresh('week-old');

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
  });

  it('refuses and revokes a session idle beyond the configured limit', async () => {
    process.env.SESSION_IDLE_TIMEOUT_MINUTES = '30';
    await makeSession({ raw: 'stale', idleForMinutes: 31 });

    const res = await refresh('stale');

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('SESSION_IDLE_TIMEOUT');
    expect(res.body.token).toBeUndefined();
    const session = await RefreshSession.findOne({ tokenHash: hash('stale') }).lean();
    expect(session.revokedAt).toBeTruthy();
  });

  it('lets a session inside the limit through', async () => {
    process.env.SESSION_IDLE_TIMEOUT_MINUTES = '30';
    await makeSession({ raw: 'fresh', idleForMinutes: 5 });

    const res = await refresh('fresh');

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
  });

  it('treats an unparseable limit as off rather than as zero minutes', async () => {
    process.env.SESSION_IDLE_TIMEOUT_MINUTES = 'half an hour';
    await makeSession({ raw: 'typo', idleForMinutes: 600 });

    const res = await refresh('typo');

    expect(res.status).toBe(200);
  });

  it('rotation still consumes the old token exactly once', async () => {
    process.env.SESSION_IDLE_TIMEOUT_MINUTES = '30';
    await makeSession({ raw: 'once', idleForMinutes: 1 });

    const first = await refresh('once');
    const second = await refresh('once');

    expect(first.status).toBe(200);
    expect(second.status).toBe(401);
  });
});

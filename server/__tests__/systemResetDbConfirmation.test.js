const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');

jest.mock('../routes/auth/auth', () => ({
  authenticateToken: (req, res, next) => { req.user = { id: 'u1', username: 'tester' }; next(); },
}));
jest.mock('../middleware/authorize', () => ({
  authorize: () => (req, res, next) => next(),
}));
jest.mock('../middleware/publicTenant', () => ({
  publicTenant: (req, res, next) => next(),
}));
jest.mock('cloudinary', () => ({
  v2: { config: jest.fn(), uploader: { upload_stream: jest.fn() } },
}));

const systemRoutes = require('../routes/system/system');

describe('database reset requires typed confirmation', () => {
  let app;
  let deleteMany;
  const originalNodeEnv = process.env.NODE_ENV;
  const originalAllowReset = process.env.ALLOW_DB_RESET;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/system', systemRoutes);
  });

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    process.env.ALLOW_DB_RESET = 'true';
    deleteMany = jest.spyOn(mongoose.Model, 'deleteMany').mockResolvedValue({ deletedCount: 2 });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.env.NODE_ENV = originalNodeEnv;
    if (originalAllowReset === undefined) delete process.env.ALLOW_DB_RESET;
    else process.env.ALLOW_DB_RESET = originalAllowReset;
  });

  it('refuses a request that carries no confirmation and deletes nothing', async () => {
    const res = await request(app).post('/api/system/reset-db').send({});

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('RESET_CONFIRMATION_REQUIRED');
    expect(deleteMany).not.toHaveBeenCalled();
  });

  it('refuses a near-miss confirmation', async () => {
    const res = await request(app).post('/api/system/reset-db').send({ confirm: 'reset-database' });

    expect(res.status).toBe(400);
    expect(deleteMany).not.toHaveBeenCalled();
  });

  it('wipes every collection and reports the total once confirmed', async () => {
    const res = await request(app).post('/api/system/reset-db').send({ confirm: 'RESET-DATABASE' });

    expect(res.status).toBe(200);
    expect(deleteMany).toHaveBeenCalledTimes(40);
    // 41 collections are wiped; one model overrides deleteMany, so count the
    // total from the spy rather than restating the list here.
    expect(res.body.deleted).toBe(deleteMany.mock.calls.length * 2);
  });

  it('stays disabled in production even with the confirmation', async () => {
    process.env.NODE_ENV = 'production';

    const res = await request(app).post('/api/system/reset-db').send({ confirm: 'RESET-DATABASE' });

    expect(res.status).toBe(403);
    expect(deleteMany).not.toHaveBeenCalled();
  });

  it('stays disabled unless the environment opts in', async () => {
    delete process.env.ALLOW_DB_RESET;

    const res = await request(app).post('/api/system/reset-db').send({ confirm: 'RESET-DATABASE' });

    expect(res.status).toBe(403);
    expect(deleteMany).not.toHaveBeenCalled();
  });
});

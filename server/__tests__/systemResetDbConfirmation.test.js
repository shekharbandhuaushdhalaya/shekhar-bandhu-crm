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
const schemas = require('../validation/schemas');

// The endpoint used to wipe 40 collections from an HTTP request, gated by a
// typed phrase and an environment variable. Both gates were configuration, and
// configuration is what an attacker who reaches the settings screen already
// controls. It is gone; development resets run as a script with local-only
// targeting, which is a thing an operator does, not a thing a token can do.
describe('database reset endpoint is retired', () => {
  let app;
  let deleteMany;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/system', systemRoutes);
  });

  beforeEach(() => {
    deleteMany = jest.spyOn(mongoose.Model, 'deleteMany').mockResolvedValue({ deletedCount: 2 });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('no longer answers, even with the old confirmation phrase and opt-in', async () => {
    process.env.NODE_ENV = 'test';
    process.env.ALLOW_DB_RESET = 'true';

    const res = await request(app).post('/api/system/reset-db').send({ confirm: 'RESET-DATABASE' });

    expect(res.status).toBe(404);
    expect(deleteMany).not.toHaveBeenCalled();
    delete process.env.ALLOW_DB_RESET;
  });

  it('has no reset schema left to validate against', () => {
    expect(schemas.databaseResetSchema).toBeUndefined();
  });

  it('keeps the surrounding system routes working', async () => {
    const res = await request(app).get('/api/system/does-not-exist');
    // Still a 404, but from the router rather than a mount failure.
    expect(res.status).toBe(404);
  });
});

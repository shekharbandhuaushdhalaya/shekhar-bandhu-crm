const express = require('express');
const request = require('supertest');
const { z } = require('zod');

jest.mock('../models/RolePermission', () => ({
  getEffectivePermissions: jest.fn().mockResolvedValue({ permissions: ['product:view'] }),
}));

const { authorize, clearPermissionCache } = require('../middleware/authorize');
const { validate } = require('../middleware/validate');
const { sendInternalError } = require('../utils/sendInternalError');

const buildApp = () => {
  const app = express();
  app.use(express.json());
  app.post('/validate', validate(z.object({ qty: z.number() })), (req, res) => res.json({ ok: true }));
  app.get('/guarded', (req, res, next) => { req.user = { role: 'store', firmRole: 'store' }; next(); },
    authorize('product:edit'), (req, res) => res.json({ ok: true }));
  app.get('/boom', (req, res) => sendInternalError(new Error('mongodb://secret-host'), req, res));
  return app;
};

describe('machine-readable error codes', () => {
  const app = buildApp();

  beforeEach(() => clearPermissionCache());

  afterEach(() => jest.restoreAllMocks());

  it('tags schema rejections as VALIDATION_ERROR', async () => {
    const res = await request(app).post('/validate').send({ qty: 'many' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.issues[0].path).toBe('qty');
  });

  it('tags missing permissions as FORBIDDEN and names what was missing', async () => {
    const res = await request(app).get('/guarded');

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
    expect(res.body.missing).toEqual(['product:edit']);
  });

  it('tags unexpected failures as INTERNAL_ERROR without echoing the cause', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});

    const res = await request(app).get('/boom');

    expect(res.status).toBe(500);
    expect(res.body.code).toBe('INTERNAL_ERROR');
    expect(res.body.error).toBe('Internal server error');
    expect(JSON.stringify(res.body)).not.toContain('secret-host');
  });
});

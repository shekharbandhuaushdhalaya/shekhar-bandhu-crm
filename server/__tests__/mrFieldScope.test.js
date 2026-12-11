const request = require('supertest');
const express = require('express');
const MedicalRepresentative = require('../models/MedicalRepresentative');
const RolePermission = require('../models/RolePermission');
const mrRouter = require('../routes/crm/mrFieldIntelligence');
const { clearPermissionCache } = require('../middleware/authorize');
const { requireMrParamScope } = require('../middleware/requireMrScope');

const OWN_MR = '64b000000000000000000001';
const OTHER_MR = '64b000000000000000000002';

function leanQuery(value) {
  return {
    sort() { return this; },
    select() { return this; },
    limit() { return this; },
    lean: jest.fn().mockResolvedValue(value),
  };
}

function createApp(user) {
  const app = express();
  app.use((req, res, next) => {
    req.user = user;
    next();
  });
  app.use('/api/mr-field', mrRouter);
  return app;
}

describe('MR field reads are scoped to the representative', () => {
  beforeEach(() => {
    clearPermissionCache();
    jest.spyOn(RolePermission, 'getEffectivePermissions').mockResolvedValue({ permissions: ['mr:view'] });
    jest.spyOn(MedicalRepresentative, 'findById').mockImplementation((id) => leanQuery(
      String(id) === OTHER_MR ? { _id: OTHER_MR, reportingTo: null } : { _id: OWN_MR, reportingTo: null },
    ));
  });

  afterEach(() => jest.restoreAllMocks());

  const fieldUser = { id: '64b0000000000000000000aa', role: 'mr', firmId: 'firm-1', mrId: OWN_MR };

  it('rejects a malformed representative id before touching the database', async () => {
    const response = await request(createApp(fieldUser)).get('/api/mr-field/not-an-id/coverage');
    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/invalid/i);
  });

  it('denies a field user reading a colleague’s coverage', async () => {
    const response = await request(createApp(fieldUser)).get(`/api/mr-field/${OTHER_MR}/coverage`);
    expect(response.status).toBe(403);
    expect(response.body.error).toBe('Access denied');
  });

  it('lets the middleware pass a field user through to their own record', async () => {
    const req = { params: { mrId: OWN_MR }, user: fieldUser };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const next = jest.fn();
    await requireMrParamScope('mrId')(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });

  it('lets admin and owner read any representative', async () => {
    for (const role of ['admin', 'owner']) {
      const req = { params: { mrId: OTHER_MR }, user: { ...fieldUser, role, mrId: undefined } };
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
      const next = jest.fn();
      await requireMrParamScope('mrId')(req, res, next);
      expect(next).toHaveBeenCalledTimes(1);
    }
  });
});

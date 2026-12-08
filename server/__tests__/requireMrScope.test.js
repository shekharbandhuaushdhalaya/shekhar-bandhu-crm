const express = require('express');
const request = require('supertest');

jest.mock('../models/MedicalRepresentative', () => ({
  findOne: jest.fn()
}));

const MedicalRepresentative = require('../models/MedicalRepresentative');
const {
  requireMrBodyScope,
  requireMrOrganizationScope,
  requireMrQueryScope,
  requireMrRecordScope
} = require('../middleware/requireMrScope');

const TARGET_MR = '507f1f77bcf86cd799439011';
const OTHER_MR = '507f1f77bcf86cd799439022';

function createApp(middleware, user) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = user;
    next();
  });
  app.get('/record/:recordId', middleware, (req, res) => res.json({ ok: true }));
  app.post('/body', middleware, (req, res) => res.json({ ok: true }));
  app.get('/query', middleware, (req, res) => res.json({ ok: true }));
  app.get('/organization', middleware, (req, res) => res.json({ ok: true }));
  return app;
}

describe('Medical Representative record and selector scope middleware', () => {
  beforeEach(() => jest.clearAllMocks());

  test('allows an MR to access a record belonging to their own MR account', async () => {
    const RecordModel = {
      findById: jest.fn(() => ({
        select: jest.fn(() => ({
          lean: jest.fn().mockResolvedValue({ _id: 'record1', mrId: TARGET_MR })
        }))
      }))
    };
    MedicalRepresentative.findOne.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ _id: TARGET_MR })
    });
    const app = createApp(requireMrRecordScope(RecordModel, 'recordId', 'Visit'), {
      role: 'staff', mrId: TARGET_MR, email: 'mr@example.com'
    });

    const response = await request(app).get('/record/507f1f77bcf86cd799439033');
    expect(response.status).toBe(200);
    expect(RecordModel.findById).toHaveBeenCalledWith('507f1f77bcf86cd799439033');
    expect(MedicalRepresentative.findOne).toHaveBeenCalledWith({ email: 'mr@example.com' });
  });

  test('blocks an MR from another representative\'s record', async () => {
    const RecordModel = {
      findById: jest.fn(() => ({
        select: jest.fn(() => ({
          lean: jest.fn().mockResolvedValue({ _id: 'record1', mrId: OTHER_MR })
        }))
      }))
    };
    const app = createApp(requireMrRecordScope(RecordModel, 'recordId', 'Visit'), {
      role: 'staff', mrId: TARGET_MR
    });

    const response = await request(app).get('/record/507f1f77bcf86cd799439033');
    expect(response.status).toBe(403);
    expect(RecordModel.findById).toHaveBeenCalledTimes(1);
  });

  test('returns not found for missing records and rejects malformed record IDs', async () => {
    const RecordModel = {
      findById: jest.fn(() => ({
        select: jest.fn(() => ({ lean: jest.fn().mockResolvedValue(null) }))
      }))
    };
    const app = createApp(requireMrRecordScope(RecordModel, 'recordId', 'Visit'), {
      role: 'admin'
    });

    expect((await request(app).get('/record/not-an-object-id')).status).toBe(400);
    expect((await request(app).get('/record/507f1f77bcf86cd799439033')).status).toBe(404);
  });

  test('validates and scopes MR IDs supplied in mutation bodies', async () => {
    MedicalRepresentative.findOne.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ _id: TARGET_MR })
    });
    const app = createApp(requireMrBodyScope('mrId'), {
      role: 'staff', email: 'mr@example.com'
    });

    expect((await request(app).post('/body').send({ mrId: 'bad' })).status).toBe(400);
    expect((await request(app).post('/body').send({ mrId: TARGET_MR })).status).toBe(200);
    expect((await request(app).post('/body').send({ mrId: OTHER_MR })).status).toBe(403);
  });

  test('rejects conflicting MR identity claim and email mapping', async () => {
    MedicalRepresentative.findOne.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ _id: OTHER_MR })
    });
    const app = createApp(requireMrBodyScope('mrId'), {
      role: 'staff', mrId: TARGET_MR, email: 'conflicting@example.com'
    });

    const response = await request(app).post('/body').send({ mrId: TARGET_MR });
    expect(response.status).toBe(403);
    expect(MedicalRepresentative.findOne).toHaveBeenCalledWith({ email: 'conflicting@example.com' });
  });

  test('requires organization role for unfiltered reporting and allows a scoped self query', async () => {
    MedicalRepresentative.findOne.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ _id: TARGET_MR })
    });
    const selfApp = createApp(requireMrQueryScope('mrId', { required: false }), {
      role: 'staff', email: 'mr@example.com'
    });
    expect((await request(selfApp).get('/query')).status).toBe(403);
    expect((await request(selfApp).get(`/query?mrId=${TARGET_MR}`)).status).toBe(200);

    const managerApp = createApp(requireMrQueryScope('mrId', { required: false }), { role: 'manager' });
    expect((await request(managerApp).get('/query')).status).toBe(403);
  });

  test('recognizes the firmRole claim for organisation-wide administrator scope', async () => {
    const organizationApp = createApp(requireMrOrganizationScope(), { role: 'staff', firmRole: 'admin' });
    expect((await request(organizationApp).get('/organization')).status).toBe(200);
  });

  test('requires an MR selector for scoped reports and limits organization reports to privileged roles', async () => {
    const staffApp = createApp(requireMrQueryScope('mrId'), { role: 'staff', mrId: TARGET_MR });
    expect((await request(staffApp).get('/query')).status).toBe(400);

    const organizationApp = createApp(requireMrOrganizationScope(), { role: 'staff', mrId: TARGET_MR });
    expect((await request(organizationApp).get('/organization')).status).toBe(403);

    const managerApp = createApp(requireMrOrganizationScope(), { role: 'admin' });
    expect((await request(managerApp).get('/organization')).status).toBe(200);
  });
});

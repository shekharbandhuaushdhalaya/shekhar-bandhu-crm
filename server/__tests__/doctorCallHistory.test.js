const request = require('supertest');
const express = require('express');
const Doctor = require('../models/Doctor');
const MrVisit = require('../models/MrVisit');
const MedicalRepresentative = require('../models/MedicalRepresentative');
const SalesHierarchyNode = require('../models/SalesHierarchyNode');
const RolePermission = require('../models/RolePermission');
const doctorsRouter = require('../routes/crm/doctors');
const { clearPermissionCache } = require('../middleware/authorize');

const OWN_MR = '64b000000000000000000001';
const OTHER_MR = '64b000000000000000000002';
const DOCTOR_ID = '64b0000000000000000000d1';
const OTHER_DOCTOR_ID = '64b0000000000000000000d2';

function chain(value) {
  return {
    sort() { return this; },
    select() { return this; },
    limit() { return this; },
    populate() { return this; },
    lean: jest.fn().mockResolvedValue(value),
  };
}

function createApp(user) {
  const app = express();
  app.use((req, res, next) => {
    req.user = user;
    next();
  });
  app.use('/api/doctors', doctorsRouter);
  return app;
}

describe('Doctor call history', () => {
  const fieldUser = { id: '64b0000000000000000000aa', role: 'mr', firmId: 'firm-1', mrId: OWN_MR };

  beforeEach(() => {
    clearPermissionCache();
    jest.spyOn(RolePermission, 'getEffectivePermissions').mockResolvedValue({ permissions: ['mr:view'] });
    jest.spyOn(SalesHierarchyNode, 'find').mockReturnValue(chain([]));
    jest.spyOn(MedicalRepresentative, 'find').mockReturnValue(chain([]));
    jest.spyOn(Doctor, 'findById').mockImplementation(id => chain(
      String(id) === OTHER_DOCTOR_ID
        ? { _id: OTHER_DOCTOR_ID, name: 'Dr Other', assignedMrId: OTHER_MR }
        : { _id: DOCTOR_ID, name: 'Dr Own', assignedMrId: OWN_MR },
    ));
  });

  afterEach(() => jest.restoreAllMocks());

  it('returns the visit history for a doctor the caller can see', async () => {
    const calls = [{ _id: 'v1', date: '2026-01-02T00:00:00.000Z', outcome: 'interested', purpose: 'promotion' }];
    jest.spyOn(MrVisit, 'find').mockReturnValue(chain(calls));

    const response = await request(createApp(fieldUser)).get(`/api/doctors/${DOCTOR_ID}/calls`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual(calls);
    expect(MrVisit.find).toHaveBeenCalledWith({ doctorId: { $eq: DOCTOR_ID } });
  });

  it('refuses a doctor assigned to another representative', async () => {
    const findVisits = jest.spyOn(MrVisit, 'find').mockReturnValue(chain([]));

    const response = await request(createApp(fieldUser)).get(`/api/doctors/${OTHER_DOCTOR_ID}/calls`);

    expect(response.status).toBe(403);
    expect(response.body.error).toBe('Access denied');
    expect(findVisits).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown doctor', async () => {
    jest.spyOn(Doctor, 'findById').mockReturnValue(chain(null));

    const response = await request(createApp(fieldUser)).get(`/api/doctors/${DOCTOR_ID}/calls`);

    expect(response.status).toBe(404);
  });
});

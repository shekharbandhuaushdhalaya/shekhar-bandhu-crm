const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({
  authorize: jest.fn(() => (req, _res, next) => next()),
  getRolePermissions: jest.fn()
}));
jest.mock('../models/MedicalRepresentative');
jest.mock('../middleware/requiredIdempotency', () => (req, _res, next) => next());
jest.mock('../middleware/idempotency', () => (req, _res, next) => next());

const MedicalRepresentative = require('../models/MedicalRepresentative');
const router = require('../routes/crm/medicalReps');

describe('GET /api/medical-reps search validation', () => {
  let app;
  const chain = value => {
    const c = { populate: jest.fn(() => c), sort: jest.fn(() => c), skip: jest.fn(() => c), limit: jest.fn(() => c), lean: jest.fn(() => Promise.resolve(value)) };
    return c;
  };
  beforeAll(() => {
    app = express();
    app.use((req, _res, next) => { req.user = { id: '507f1f77bcf86cd799439099', role: 'admin' }; next(); });
    app.use('/api/medical-reps', router);
  });
  beforeEach(() => {
    jest.clearAllMocks();
    MedicalRepresentative.find.mockImplementation(() => chain([]));
    MedicalRepresentative.countDocuments.mockResolvedValue(0);
  });

  test('rejects nested, oversized and malformed filters before querying', async () => {
    expect((await request(app).get('/api/medical-reps?search[$ne]=x')).status).toBe(400);
    expect((await request(app).get(`/api/medical-reps?search=${'a'.repeat(101)}`)).status).toBe(400);
    expect((await request(app).get('/api/medical-reps?active=maybe')).status).toBe(400);
    expect(MedicalRepresentative.find).not.toHaveBeenCalled();
  });

  test('escapes regex characters and keeps the search literal and bounded', async () => {
    const res = await request(app).get('/api/medical-reps?search=a.*b&page=1&limit=20');
    expect(res.status).toBe(200);
    const filter = MedicalRepresentative.find.mock.calls[0][0];
    expect(filter.$or[0].name.$regex).toBe('a\\.\\*b');
  });
});

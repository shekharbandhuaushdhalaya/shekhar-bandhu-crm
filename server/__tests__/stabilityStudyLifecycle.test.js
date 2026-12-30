const express = require('express');
const request = require('supertest');

jest.mock('../models/StabilityStudy');
jest.mock('../models/Product');
jest.mock('../models/BatchProduction');
jest.mock('../models/RolePermission');

const StabilityStudy = require('../models/StabilityStudy');
const Product = require('../models/Product');
const BatchProduction = require('../models/BatchProduction');
const RolePermission = require('../models/RolePermission');
const router = require('../routes/manufacturing/stabilityStudies');

describe('Stability study lifecycle safeguards', () => {
  let app;
  const productId = '507f1f77bcf86cd799439011';
  const batchId = '507f191e810c19729de860ea';
  const studyId = '507f1f77bcf86cd799439012';
  const followUpId = '507f1f77bcf86cd799439013';

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { id: '507f191e810c19729de860ea', name: 'Compliance Officer', role: 'admin' };
      next();
    });
    app.use('/api/stability-studies', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });
  });

  test('rejects unsupported and operator-shaped list filters before querying', async () => {
    const response = await request(app).get('/api/stability-studies').query({ status: { $ne: 'closed' } });
    expect(response.status).toBe(400);
    expect(StabilityStudy.find).not.toHaveBeenCalled();
  });

  test('validates list identifiers and enum filters', async () => {
    const badId = await request(app).get('/api/stability-studies?productId=not-an-id');
    const badType = await request(app).get('/api/stability-studies?studyType=unknown');
    const badStatus = await request(app).get('/api/stability-studies?status=unknown');
    expect(badId.status).toBe(400);
    expect(badType.status).toBe(400);
    expect(badStatus.status).toBe(400);
    expect(StabilityStudy.find).not.toHaveBeenCalled();
  });

  test('bounds stability study history to 100 rows', async () => {
    const records = [{ _id: studyId }];
    const lean = jest.fn().mockResolvedValue(records);
    const limit = jest.fn().mockReturnValue({ lean });
    const skip = jest.fn().mockReturnValue({ limit });
    const sort = jest.fn().mockReturnValue({ skip });
    const populateBatch = jest.fn().mockReturnValue({ sort });
    const populateProduct = jest.fn().mockReturnValue({ populate: populateBatch });
    StabilityStudy.find.mockReturnValue({ populate: populateProduct });
    StabilityStudy.countDocuments.mockResolvedValue(1);
    const response = await request(app).get('/api/stability-studies');
    expect(response.status).toBe(200);
    expect(response.body).toEqual(records);
    expect(sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
    expect(limit).toHaveBeenCalledWith(100);
    expect(skip).toHaveBeenCalledWith(0);
  });

  test('answers a page and the register total when the caller asks for one', async () => {
    const records = [{ _id: studyId }];
    const lean = jest.fn().mockResolvedValue(records);
    const limit = jest.fn().mockReturnValue({ lean });
    const skip = jest.fn().mockReturnValue({ limit });
    const sort = jest.fn().mockReturnValue({ skip });
    const populateBatch = jest.fn().mockReturnValue({ sort });
    const populateProduct = jest.fn().mockReturnValue({ populate: populateBatch });
    StabilityStudy.find.mockReturnValue({ populate: populateProduct });
    StabilityStudy.countDocuments.mockResolvedValue(140);

    const response = await request(app).get('/api/stability-studies?page=3&limit=50');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ items: records, total: 140, page: 3, limit: 50, totalPages: 3 });
    expect(skip).toHaveBeenCalledWith(100);
    expect(response.headers['x-total-count']).toBe('140');
  });

  test('rejects malformed study values before product lookup', async () => {
    const response = await request(app).post('/api/stability-studies').send({
      productId, studyType: 'accelerated', durationMonthsStudied: -2, grantedShelfLifeYears: 3
    });
    expect(response.status).toBe(400);
    expect(Product.findById).not.toHaveBeenCalled();
  });

  test('requires an optional linked batch to belong to the selected product', async () => {
    Product.findById.mockResolvedValue({ _id: productId });
    BatchProduction.findById.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ productId: followUpId }) }) });
    const response = await request(app).post('/api/stability-studies').send({
      productId, batchId, studyType: 'accelerated', durationMonthsStudied: 6, grantedShelfLifeYears: 3
    });
    expect(response.status).toBe(409);
    expect(StabilityStudy.create).not.toHaveBeenCalled();
  });

  test('creates an accelerated study with a calculated follow-up deadline', async () => {
    Product.findById.mockResolvedValue({ _id: productId });
    StabilityStudy.create.mockImplementation(async value => ({ _id: studyId, ...value }));
    const response = await request(app).post('/api/stability-studies').send({
      productId, studyType: 'accelerated', durationMonthsStudied: 6, grantedShelfLifeYears: 3,
      reportRef: 'ACC-REPORT-01', notes: 'Accelerated stability observations recorded'
    });
    expect(response.status).toBe(201);
    expect(response.body.status).toBe('open');
    expect(response.body.realTimeFollowUpDueBy).toBeTruthy();
    expect(StabilityStudy.create).toHaveBeenCalledWith(expect.objectContaining({
      productId: expect.any(require('mongoose').Types.ObjectId), studyType: 'accelerated', durationMonthsStudied: 6, grantedShelfLifeYears: 3
    }));
  });

  test('rejects linking a follow-up that is not real-time for the same product', async () => {
    StabilityStudy.findById.mockResolvedValue({
      _id: studyId, productId, studyType: 'accelerated', status: 'open',
      submittedToLicensingAuthority: false, realTimeFollowUpStudyId: null
    });
    StabilityStudy.findById.mockReturnValueOnce(Promise.resolve({
      _id: studyId, productId, studyType: 'accelerated', status: 'open',
      submittedToLicensingAuthority: false, realTimeFollowUpStudyId: null
    })).mockReturnValueOnce({
      select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ productId: followUpId, studyType: 'real_time', status: 'open' }) })
    });
    const response = await request(app).patch(`/api/stability-studies/${studyId}/follow-up`).send({ realTimeFollowUpStudyId: followUpId });
    expect(response.status).toBe(409);
    expect(StabilityStudy.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('submits an eligible accelerated study through one conditional transition', async () => {
    StabilityStudy.findById.mockReturnValueOnce(Promise.resolve({
      _id: studyId, productId, studyType: 'accelerated', status: 'open',
      submittedToLicensingAuthority: false, realTimeFollowUpStudyId: null
    })).mockReturnValueOnce({
      select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ productId, studyType: 'real_time', status: 'open' }) })
    });
    StabilityStudy.findOneAndUpdate.mockResolvedValue({
      _id: studyId, status: 'closed', submittedToLicensingAuthority: true, realTimeFollowUpStudyId: followUpId
    });
    const response = await request(app).patch(`/api/stability-studies/${studyId}/follow-up`).send({ realTimeFollowUpStudyId: followUpId });
    expect(response.status).toBe(200);
    expect(response.body.submittedToLicensingAuthority).toBe(true);
    expect(StabilityStudy.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ _id: studyId, studyType: 'accelerated', status: 'open', submittedToLicensingAuthority: { $ne: true } }),
      expect.objectContaining({ $set: expect.objectContaining({
        realTimeFollowUpStudyId: followUpId, submittedToLicensingAuthority: true, status: 'closed'
      }) }),
      { returnDocument: 'after', runValidators: true }
    );
  });

  test('rejects malformed study IDs and self-referential follow-ups', async () => {
    const malformed = await request(app).patch('/api/stability-studies/bad-id/follow-up').send({ realTimeFollowUpStudyId: followUpId });
    const self = await request(app).patch(`/api/stability-studies/${studyId}/follow-up`).send({ realTimeFollowUpStudyId: studyId });
    expect(malformed.status).toBe(400);
    expect(self.status).toBe(400);
    expect(StabilityStudy.findById).not.toHaveBeenCalled();
  });
});

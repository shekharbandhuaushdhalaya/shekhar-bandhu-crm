const express = require('express');
const request = require('supertest');

jest.mock('../models/Product');
jest.mock('../models/ProductQualitySpecification');
jest.mock('../middleware/authorize', () => ({ authorize: () => (_req, _res, next) => next() }));
jest.mock('../middleware/idempotency', () => (_req, _res, next) => next());

const Product = require('../models/Product');
const Specification = require('../models/ProductQualitySpecification');
const router = require('../routes/manufacturing/qualitySpecifications');

describe('Product quality specification API integrity', () => {
  let app;
  const productId = '507f1f77bcf86cd799439011';
  const authorId = '507f1f77bcf86cd799439022';
  const reviewerId = '507f1f77bcf86cd799439033';
  const validPayload = {
    productId,
    dosageForm: 'Tablet',
    pharmacopoeialStandard: 'API',
    specificationVersion: '1.0',
    tests: [{ code: 'ASSAY', name: 'Assay', specification: '95-105%', mandatory: true }]
  };

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.user = { id: req.headers['x-user-id'] || authorId, name: 'QA User', role: 'admin' };
      next();
    });
    app.use('/api/quality-specifications', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    Product.exists.mockResolvedValue({ _id: productId });
    Specification.create.mockResolvedValue({ _id: 'spec-1', ...validPayload, status: 'draft' });
    Specification.findById.mockResolvedValue({
      _id: 'spec-1',
      status: 'draft',
      createdByUserId: authorId,
      tests: validPayload.tests
    });
    Specification.findOneAndUpdate.mockResolvedValue({
      _id: 'spec-1',
      status: 'approved',
      approvedBy: reviewerId
    });
  });

  test('rejects malformed product identifiers before querying the product collection', async () => {
    const response = await request(app).post('/api/quality-specifications')
      .send({ ...validPayload, productId: { $ne: null } });
    expect(response.status).toBe(400);
    expect(Product.exists).not.toHaveBeenCalled();
    expect(Specification.create).not.toHaveBeenCalled();
  });

  test('rejects a quality specification for a product that does not exist', async () => {
    Product.exists.mockResolvedValue(null);
    const response = await request(app).post('/api/quality-specifications').send(validPayload);
    expect(response.status).toBe(404);
    expect(response.body.error).toBe('Product not found');
    expect(Specification.create).not.toHaveBeenCalled();
  });

  test('creates a draft only after confirming the referenced product exists', async () => {
    const response = await request(app).post('/api/quality-specifications').send(validPayload);
    expect(response.status).toBe(201);
    expect(Product.exists).toHaveBeenCalledWith({ _id: expect.any(require('mongoose').Types.ObjectId) });
    expect(Specification.create).toHaveBeenCalledWith(expect.objectContaining({
      productId: expect.any(require('mongoose').Types.ObjectId),
      status: 'draft',
      createdByUserId: authorId
    }));
  });

  test('uses a conditional atomic update to approve a draft as a different reviewer', async () => {
    const response = await request(app).patch('/api/quality-specifications/spec-1/approve')
      .set('x-user-id', reviewerId);
    expect(response.status).toBe(200);
    expect(Specification.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'spec-1', status: 'draft', createdByUserId: { $ne: reviewerId } },
      { $set: expect.objectContaining({
        status: 'approved',
        approvedBy: reviewerId,
        approvedByName: 'QA User',
        approvedAt: expect.any(Date)
      }) },
      { returnDocument: 'after', runValidators: true }
    );
  });

  test('returns conflict when another reviewer has already approved the draft', async () => {
    Specification.findOneAndUpdate.mockResolvedValue(null);
    const response = await request(app).patch('/api/quality-specifications/spec-1/approve')
      .set('x-user-id', reviewerId);
    expect(response.status).toBe(409);
    expect(Specification.findOneAndUpdate).toHaveBeenCalledTimes(1);
  });

  test('keeps maker-checker separation for the specification author', async () => {
    const response = await request(app).patch('/api/quality-specifications/spec-1/approve')
      .set('x-user-id', authorId);
    expect(response.status).toBe(409);
    expect(Specification.findOneAndUpdate).not.toHaveBeenCalled();
  });
});

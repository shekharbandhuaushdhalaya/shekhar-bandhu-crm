const express = require('express');
const request = require('supertest');

jest.mock('../models/BatchProduction');
jest.mock('../models/ProductQualitySpecification');
jest.mock('../models/RolePermission');
jest.mock('../models/DeviationCapa');
jest.mock('../utils/documentCounter', () => ({
  generateAtomicDocumentNumber: jest.fn().mockResolvedValue('DEV-00001')
}));
jest.mock('../utils/withTransaction', () => ({
  withTransaction: jest.fn(async work => work({}))
}));


const BatchProduction = require('../models/BatchProduction');
const ProductQualitySpecification = require('../models/ProductQualitySpecification');
const RolePermission = require('../models/RolePermission');
const DeviationCapa = require('../models/DeviationCapa');
const { generateAtomicDocumentNumber } = require('../utils/documentCounter');
const router = require('../routes/manufacturing/batchProductions');

describe('Product-specific QC test recording and independent QA disposition', () => {
  let app;
  const productId = 'product-qc-1';
  const specId = '507f1f77bcf86cd799439023';
  const makeBatch = (overrides = {}) => ({
    _id: 'batch-qc-1', productId, status: 'completed',
    qcSpecificationId: null, qcTests: [], qcStatus: 'pending', updatedAt: new Date(),
    save: jest.fn().mockResolvedValue(true), ...overrides
  });
  const spec = {
    _id: specId, productId, status: 'approved', approvedBy: 'spec-reviewer',
    approvedAt: new Date(), effectiveDate: new Date(Date.now() - 86400000),
    specificationVersion: '2.1',
    tests: [
      { code: 'IDENTITY', name: 'Identity', category: 'identity', specification: 'Conforms', mandatory: true, methodReference: 'Configured method' },
      { code: 'MOISTURE', name: 'Moisture', category: 'physicochemical', specification: 'As approved specification', unit: '%', mandatory: true },
      { code: 'COLOUR', name: 'Colour', category: 'organoleptic', specification: 'As approved reference', mandatory: false }
    ]
  };
  const mockBatch = batch => {
    BatchProduction.findById.mockResolvedValue(batch);
    BatchProduction.findOne.mockReturnValue({ session: jest.fn().mockResolvedValue(batch) });
  };
  // The retest gate reads every linked CAPA in one query, so the mock has to
  // expose the real chain: find(...).select(...)[.session(...)].lean().
  const mockCapas = deviations => {
    const query = {
      select: jest.fn(() => query),
      session: jest.fn(() => query),
      lean: jest.fn().mockResolvedValue(deviations)
    };
    DeviationCapa.find.mockReturnValue(query);
    return query;
  };
  const mockSpec = value => ProductQualitySpecification.findById.mockReturnValue({
    session: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(value)
  });

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { id: req.headers['x-user-id'] || 'qc-analyst-1', name: req.headers['x-user-name'] || 'QC Analyst', role: 'admin' };
      next();
    });
    app.use('/api/batch-productions', router);
  });
  beforeEach(() => {
    jest.clearAllMocks();
    RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });
    mockSpec(spec);
    DeviationCapa.create.mockResolvedValue([{ _id: 'deviation-1', deviationNo: 'DEV-00001', sourceTestCode: 'IDENTITY' }]);
  });

  test('records only actual values and derives pending status until every mandatory test passes', async () => {
    const batch = makeBatch();
    mockBatch(batch);
    const res = await request(app).patch('/api/batch-productions/batch-qc-1/qc-tests')
      .send({ qcSpecificationId: specId, tests: [{ code: 'IDENTITY', result: 'Conforms', status: 'pass' }] });
    expect(res.status).toBe(200);
    expect(batch.qcSpecificationId).toBe(specId);
    expect(batch.qcSpecificationVersion).toBe('2.1');
    expect(batch.qcTests[0]).toMatchObject({
      code: 'IDENTITY', result: 'Conforms', status: 'pass',
      testedBy: 'qc-analyst-1', testedByName: 'QC Analyst'
    });
    expect(batch.qcTests[0].testedAt).toBeInstanceOf(Date);
    expect(batch.qcStatus).toBe('pending');
    expect(batch.qcPassedByUser).toBeNull();
    expect(res.body.mandatoryTestsPassed).toBe(false);
  });

  test('approves QC disposition only when all mandatory tests are recorded as passed', async () => {
    const batch = makeBatch();
    mockBatch(batch);
    const res = await request(app).patch('/api/batch-productions/batch-qc-1/qc-tests')
      .send({ qcSpecificationId: specId, tests: [
        { code: 'IDENTITY', result: 'Conforms', status: 'pass' },
        { code: 'MOISTURE', numericResult: 4.2, status: 'pass' }
      ] });
    expect(res.status).toBe(200);
    expect(batch.qcStatus).toBe('pending_qa_review');
    expect(batch.qcPassedByUser).toBe('qc-analyst-1');
    expect(res.body.mandatoryTestsPassed).toBe(true);
  });

  test('puts a batch on QC hold when any recorded test fails', async () => {
    const batch = makeBatch();
    mockBatch(batch);
    const res = await request(app).patch('/api/batch-productions/batch-qc-1/qc-tests')
      .send({ qcSpecificationId: specId, tests: [{ code: 'IDENTITY', result: 'Does not conform', status: 'fail' }] });
    expect(res.status).toBe(200);
    expect(batch.qcStatus).toBe('rejected');
    expect(batch.status).toBe('qc_hold');
    expect(res.body.deviationRequired).toBe(true);
    expect(res.body.deviations).toEqual([{ id: 'deviation-1', deviationNo: 'DEV-00001', sourceTestCode: 'IDENTITY' }]);
    expect(batch.qcTests[0].deviationCapaId).toBe('deviation-1');
    expect(DeviationCapa.create).toHaveBeenCalledWith([expect.objectContaining({
      deviationType: 'qc_failure',
      batchNo: batch.batchNo,
      sourceTestCode: 'IDENTITY',
      sourceSpecificationVersion: '2.1',
      reportedBy: 'QC Analyst',
      reportedByUser: 'qc-analyst-1',
      status: 'open'
    })], { session: expect.any(Object) });
    expect(generateAtomicDocumentNumber).toHaveBeenCalledWith('deviationNo_DEV', 'DEV-', 5, expect.any(Object));
  });

  test('blocks retesting a failed QC parameter until its linked CAPA is closed', async () => {
    const batch = makeBatch({
      status: 'qc_hold',
      qcStatus: 'rejected',
      qcTests: [{
        _id: 'qc-fail-1', code: 'IDENTITY', result: 'Nonconforming', status: 'fail',
        attemptNo: 1, deviationCapaId: 'deviation-1'
      }]
    });
    mockBatch(batch);
    const capaQuery = mockCapas([{ _id: 'deviation-1', status: 'open' }]);
    const res = await request(app).patch('/api/batch-productions/batch-qc-1/qc-tests')
      .send({ qcSpecificationId: specId, tests: [{ code: 'IDENTITY', result: 'Conforms', status: 'pass' }] });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('QC_RETEST_CAPA_OPEN');
    expect(capaQuery.select).toHaveBeenCalledWith('_id status');
    expect(DeviationCapa.find).toHaveBeenCalledWith({ _id: { $in: ['deviation-1'] } });
    expect(batch.qcTests).toHaveLength(1);
  });

  test('records a new QC retest attempt after CAPA closure without deleting the failed history', async () => {
    const batch = makeBatch({
      status: 'qc_hold',
      qcStatus: 'rejected',
      qcTests: [
        {
          _id: 'qc-fail-1', code: 'IDENTITY', result: 'Nonconforming', status: 'fail',
          attemptNo: 1, deviationCapaId: 'deviation-1'
        },
        { _id: 'qc-pass-2', code: 'MOISTURE', numericResult: 4.2, status: 'pass', attemptNo: 1 }
      ]
    });
    mockBatch(batch);
    const capaQuery = mockCapas([{ _id: 'deviation-1', status: 'closed' }]);
    const res = await request(app).patch('/api/batch-productions/batch-qc-1/qc-tests')
      .send({ qcSpecificationId: specId, tests: [{ code: 'IDENTITY', result: 'Conforms after CAPA', status: 'pass' }] });
    expect(res.status).toBe(200);
    expect(DeviationCapa.find).toHaveBeenCalledWith({ _id: { $in: ['deviation-1'] } });
    expect(batch.status).toBe('completed');
    expect(batch.qcStatus).toBe('pending_qa_review');
    expect(batch.qcTests).toHaveLength(3);
    expect(batch.qcTests[2].attemptNo).toBe(2);
    expect(batch.qcTests[2].retestOf).toBe('qc-fail-1');
    expect(batch.qcTests[0].status).toBe('fail');
    expect(batch.qcTests[2].status).toBe('pass');
    expect(DeviationCapa.create).not.toHaveBeenCalled();
  });

  test('rejects a QC result submission when the batch changes after the analyst read it', async () => {
    const batch = makeBatch();
    mockBatch(batch);
    BatchProduction.findOne.mockReturnValue({ session: jest.fn().mockResolvedValue(null) });
    const res = await request(app).patch('/api/batch-productions/batch-qc-1/qc-tests')
      .send({ qcSpecificationId: specId, tests: [{ code: 'IDENTITY', result: 'Conforms', status: 'pass' }] });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('QC_TEST_CONFLICT');
    expect(batch.save).not.toHaveBeenCalled();
  });

  test('rejects unapproved, wrong-product or ineffective specifications', async () => {
    const batch = makeBatch();
    mockBatch(batch);
    mockSpec({ ...spec, status: 'draft' });
    const res = await request(app).patch('/api/batch-productions/batch-qc-1/qc-tests')
      .send({ qcSpecificationId: specId, tests: [{ code: 'IDENTITY', result: 'Conforms', status: 'pass' }] });
    expect(res.status).toBe(409);
    expect(batch.save).not.toHaveBeenCalled();
  });

  test('rejects test codes outside the approved specification and duplicate result overwrites', async () => {
    const batch = makeBatch();
    mockBatch(batch);
    const res = await request(app).patch('/api/batch-productions/batch-qc-1/qc-tests')
      .send({ qcSpecificationId: specId, tests: [{ code: 'MADE_UP', result: 'PASS', status: 'pass' }] });
    expect(res.status).toBe(400);
    expect(batch.save).not.toHaveBeenCalled();
    batch.qcTests = [{ code: 'IDENTITY', status: 'pass' }];
    const duplicate = await request(app).patch('/api/batch-productions/batch-qc-1/qc-tests')
      .send({ qcSpecificationId: specId, tests: [{ code: 'IDENTITY', result: 'Conforms', status: 'pass' }] });
    expect(duplicate.status).toBe(409);
    expect(batch.save).not.toHaveBeenCalled();
  });

  test('requires an actual result value even when a pass status is supplied', async () => {
    const batch = makeBatch();
    mockBatch(batch);
    const res = await request(app).patch('/api/batch-productions/batch-qc-1/qc-tests')
      .send({ qcSpecificationId: specId, tests: [{ code: 'IDENTITY', status: 'pass' }] });
    expect(res.status).toBe(400);
    expect(batch.save).not.toHaveBeenCalled();
  });

  test('requires an independent QA reviewer to approve the completed analyst disposition', async () => {
    const batch = makeBatch({ qcStatus: 'pending_qa_review', qcSpecificationId: specId, qcSpecificationVersion: '2.1',
      qcPassedByUser: 'qc-analyst-1', qcTests: [
        { _id: 'qc-fail-1', code: 'IDENTITY', result: 'Nonconforming', status: 'fail', attemptNo: 1, deviationCapaId: 'deviation-1' },
        { _id: 'qc-retest-1', code: 'IDENTITY', result: 'Conforms after CAPA', status: 'pass', attemptNo: 2, retestOf: 'qc-fail-1' },
        { code: 'MOISTURE', numericResult: 4.2, status: 'pass' }
      ] });
    mockBatch(batch);
    const self = await request(app).patch('/api/batch-productions/batch-qc-1/qc-approval').send({ notes: 'Reviewed results' });
    expect(self.status).toBe(409);
    expect(batch.save).not.toHaveBeenCalled();
  });

  test('blocks QA approval when the pinned specification belongs to another product', async () => {
    const batch = makeBatch({ qcStatus: 'pending_qa_review', qcSpecificationId: specId, qcSpecificationVersion: '2.1',
      qcPassedByUser: 'qc-analyst-1', qcTests: [
        { code: 'IDENTITY', result: 'Conforms', status: 'pass' },
        { code: 'MOISTURE', numericResult: 4.2, status: 'pass' }
      ] });
    mockBatch(batch);
    mockSpec({ ...spec, productId: 'different-product' });
    const res = await request(app).patch('/api/batch-productions/batch-qc-1/qc-approval')
      .set('x-user-id', 'qa-reviewer-2').set('x-user-name', 'QA Reviewer').send({ notes: 'Reviewed' });
    expect(res.status).toBe(409);
    expect(batch.save).not.toHaveBeenCalled();
  });

  test('blocks QA approval against a future-effective specification', async () => {
    const batch = makeBatch({ qcStatus: 'pending_qa_review', qcSpecificationId: specId, qcSpecificationVersion: '2.1',
      qcPassedByUser: 'qc-analyst-1', qcTests: [
        { code: 'IDENTITY', result: 'Conforms', status: 'pass' },
        { code: 'MOISTURE', numericResult: 4.2, status: 'pass' }
      ] });
    mockBatch(batch);
    mockSpec({ ...spec, effectiveDate: new Date(Date.now() + 86400000) });
    const res = await request(app).patch('/api/batch-productions/batch-qc-1/qc-approval')
      .set('x-user-id', 'qa-reviewer-2').set('x-user-name', 'QA Reviewer').send({ notes: 'Reviewed' });
    expect(res.status).toBe(409);
    expect(batch.save).not.toHaveBeenCalled();
  });

  test('rejects QA approval when the batch changes after the reviewer read it', async () => {
    const batch = makeBatch({
      qcStatus: 'pending_qa_review',
      qcSpecificationId: specId,
      qcSpecificationVersion: '2.1',
      qcPassedByUser: 'qc-analyst-1',
      qcTests: [
        { code: 'IDENTITY', result: 'Conforms', status: 'pass' },
        { code: 'MOISTURE', numericResult: 4.2, status: 'pass' }
      ]
    });
    mockBatch(batch);
    BatchProduction.findOne.mockReturnValue({ session: jest.fn().mockResolvedValue(null) });
    const res = await request(app).patch('/api/batch-productions/batch-qc-1/qc-approval')
      .set('x-user-id', 'qa-reviewer-2').set('x-user-name', 'QA Reviewer')
      .send({ notes: 'Reviewed latest QC evidence' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('QC_APPROVAL_CONFLICT');
    expect(batch.save).not.toHaveBeenCalled();
  });

  test('records independent QA approval and leaves market release as a separate gate', async () => {
    const batch = makeBatch({ qcStatus: 'pending_qa_review', qcSpecificationId: specId, qcSpecificationVersion: '2.1',
      qcPassedByUser: 'qc-analyst-1', qcTests: [
        { code: 'IDENTITY', result: 'Conforms', status: 'pass' },
        { code: 'MOISTURE', numericResult: 4.2, status: 'pass' }
      ] });
    mockBatch(batch);
    mockSpec(spec);
    const res = await request(app).patch('/api/batch-productions/batch-qc-1/qc-approval')
      .set('x-user-id', 'qa-reviewer-2').set('x-user-name', 'QA Reviewer')
      .send({ notes: 'Reviewed actual results against approved specification' });
    expect(res.status).toBe(200);
    expect(batch.qcStatus).toBe('approved');
    expect(batch.qcApprovedByUser).toBe('qa-reviewer-2');
    expect(batch.qcApprovedAt).toBeInstanceOf(Date);
    expect(res.body.message).toMatch(/separate market release/i);
  });

});

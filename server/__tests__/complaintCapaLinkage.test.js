const express = require('express');
const request = require('supertest');

jest.mock('../models/Complaint');
jest.mock('../models/Recall');
jest.mock('../models/DeviationCapa');
jest.mock('../middleware/authorize', () => ({ authorize: () => (_req, _res, next) => next() }));
jest.mock('../middleware/idempotency', () => (_req, _res, next) => next());
jest.mock('../utils/documentCounter', () => ({ generateAtomicDocumentNumber: jest.fn().mockResolvedValue('CMP-001') }));

const Complaint = require('../models/Complaint');
const Recall = require('../models/Recall');
const DeviationCapa = require('../models/DeviationCapa');
const router = require('../routes/operations/complaints');

describe('Complaint, recall and CAPA linkage', () => {
  let app;
  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.user = { id: 'user-qa-1', name: 'QA User', role: 'admin' };
      next();
    });
    app.use('/api/complaints', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    Recall.findOne.mockReturnValue({
      select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ _id: 'recall-1' }) })
    });
    Complaint.create.mockImplementation(async data => ({ ...data, _id: 'complaint-current', save: jest.fn().mockResolvedValue(true) }));
    Complaint.countDocuments.mockResolvedValue(2);
    Complaint.find.mockReturnValue({
      select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([{ _id: 'complaint-old' }, { _id: 'complaint-current' }]) })
    });
    Complaint.updateMany.mockResolvedValue({ modifiedCount: 2 });
    DeviationCapa.findOne.mockResolvedValue(null);
    DeviationCapa.create.mockResolvedValue({ _id: 'capa-1', deviationNo: 'CAPA-CMP-00001' });
    DeviationCapa.updateOne.mockResolvedValue({ modifiedCount: 1 });
  });

  test('maps legacy complaint fields and links the batch cluster to CAPA and active recall', async () => {
    const response = await request(app).post('/api/complaints').send({
      customerName: 'Apex Pharmacy',
      phone: '9876543210',
      productName: 'Test Product',
      batchNo: 'BATCH-001',
      issue: 'Customer reported unusual appearance in supplied product'
    });

    expect(response.status).toBe(201);
    expect(Complaint.create).toHaveBeenCalledWith(expect.objectContaining({
      customerName: 'Apex Pharmacy',
      customerPhone: '9876543210',
      description: 'Customer reported unusual appearance in supplied product',
      batchNo: 'BATCH-001'
    }));
    expect(Complaint.updateMany).toHaveBeenCalledWith(
      { batchNo: 'BATCH-001' },
      { $set: expect.objectContaining({ autoCapaTriggered: true, capaId: 'capa-1', recallId: 'recall-1' }) }
    );
    expect(DeviationCapa.updateOne).toHaveBeenCalledWith(
      { _id: 'capa-1' },
      expect.objectContaining({ $addToSet: { complaintIds: { $each: ['complaint-old', 'complaint-current'] } }, $set: { recallId: 'recall-1' } })
    );
    expect(response.body.recallId).toBe('recall-1');
  });

  test('rejects complaint intake without a substantive description', async () => {
    const response = await request(app).post('/api/complaints').send({ customerName: 'Apex Pharmacy', batchNo: 'BATCH-001' });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('COMPLAINT_DESCRIPTION_REQUIRED');
    expect(Complaint.create).not.toHaveBeenCalled();
  });
});

const express = require('express');
const request = require('supertest');

jest.mock('../models/PurchaseRequisition');
jest.mock('../models/RolePermission');
jest.mock('../utils/documentCounter', () => ({ generateAtomicDocumentNumber: jest.fn().mockResolvedValue('PR-00001') }));
const PurchaseRequisition = require('../models/PurchaseRequisition');
const RolePermission = require('../models/RolePermission');
const router = require('../routes/procurement/purchaseRequisitions');

describe('Purchase requisition maker-checker workflow', () => {
  let app;
  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { id: req.headers['x-user-id'] || 'requester-1', name: req.headers['x-user-name'] || 'Requester', role: 'admin' };
      app.locals.user = req.user;
      next();
    });
    app.use('/api/purchase-requisitions', router);
  });
  beforeEach(() => {
    jest.clearAllMocks();
    RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });
  });

  test('requires exactly one correctly typed item reference and a positive quantity', async () => {
    const response = await request(app).post('/api/purchase-requisitions').send({
      department: 'Manufacturing', justification: 'Planned batch', items: [{
        itemType: 'raw_material', rawMaterialId: 'rm-1', productId: 'product-1', name: 'Herb', qtyRequested: 5, unit: 'kg'
      }]
    });
    expect(response.status).toBe(400);
    expect(PurchaseRequisition.create).not.toHaveBeenCalled();
  });

  test('rejects unknown and non-string status filters before querying requisitions', async () => {
    const unknown = await request(app).get('/api/purchase-requisitions?status=archived');
    expect(unknown.status).toBe(400);
    expect(unknown.body.error).toBe('Invalid purchase requisition status filter');
    expect(PurchaseRequisition.find).not.toHaveBeenCalled();

    const operator = await request(app).get('/api/purchase-requisitions?status[$ne]=draft');
    expect(operator.status).toBe(400);
    expect(PurchaseRequisition.find).not.toHaveBeenCalled();
  });

  describe('list filter never lets request data into the query object', () => {
    const allowed = ['draft', 'pending_approval', 'approved', 'rejected', 'converted', 'cancelled'];
    const listQuery = result => {
      const chain = { sort: jest.fn(() => chain), skip: jest.fn(() => chain), limit: jest.fn(() => chain), lean: jest.fn(() => Promise.resolve(result)) };
      return chain;
    };
    beforeEach(() => {
      PurchaseRequisition.find.mockReturnValue(listQuery([]));
      PurchaseRequisition.countDocuments.mockResolvedValue(0);
    });

    test.each(allowed)('status=%s reaches find and countDocuments as that exact plain string', async status => {
      const response = await request(app).get(`/api/purchase-requisitions?status=${status}`);
      expect(response.status).toBe(200);
      for (const call of [PurchaseRequisition.find.mock.calls[0][0], PurchaseRequisition.countDocuments.mock.calls[0][0]]) {
        expect(call).toEqual({ status });
        expect(typeof call.status).toBe('string');
      }
    });

    test('status=all and no status add no status condition', async () => {
      await request(app).get('/api/purchase-requisitions?status=all');
      await request(app).get('/api/purchase-requisitions');
      expect(PurchaseRequisition.find.mock.calls.map(call => call[0])).toEqual([{}, {}]);
    });

    test.each([
      ['JSON operator string', '/api/purchase-requisitions?status=%7B%22%24ne%22%3A%22draft%22%7D'],
      ['operator bracket syntax', '/api/purchase-requisitions?status[$ne]=draft'],
      ['dotted operator syntax', '/api/purchase-requisitions?status.$ne=draft'],
      ['repeated parameter (array)', '/api/purchase-requisitions?status=draft&status=approved'],
      ['different case', '/api/purchase-requisitions?status=DRAFT'],
      ['leading whitespace', '/api/purchase-requisitions?status=%20draft'],
    ])('rejects %s with 400 and never queries', async (label, url) => {
      const response = await request(app).get(url);
      expect(response.status).toBe(400);
      expect(PurchaseRequisition.find).not.toHaveBeenCalled();
      expect(PurchaseRequisition.countDocuments).not.toHaveBeenCalled();
    });

    test('department is always a bounded plain string and operator keys are ignored', async () => {
      await request(app).get('/api/purchase-requisitions?department[$ne]=x&department.$ne=y');
      expect(PurchaseRequisition.find.mock.calls[0][0]).toEqual({});
      await request(app).get('/api/purchase-requisitions?department=%7B%22%24ne%22%3A%22%22%7D');
      const filter = PurchaseRequisition.find.mock.calls[1][0];
      expect(filter).toEqual({ department: '{"$ne":""}' });
      expect(typeof filter.department).toBe('string');
    });
  });

  test('rejects duplicate references to the same raw material or finished product', async () => {
    const response = await request(app).post('/api/purchase-requisitions').send({
      department: 'Manufacturing', justification: 'Planned batch', items: [
        { itemType: 'raw_material', rawMaterialId: '507f1f77bcf86cd799439011', name: 'Herb', qtyRequested: 5, unit: 'kg' },
        { itemType: 'raw_material', rawMaterialId: '507f1f77bcf86cd799439011', name: 'Herb duplicate', qtyRequested: 2, unit: 'kg' }
      ]
    });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('A raw material or finished product may appear only once in a requisition');
    expect(PurchaseRequisition.create).not.toHaveBeenCalled();
  });

  test('creates draft requisition with requester identity and generated number', async () => {
    PurchaseRequisition.create.mockImplementation(async docs => docs);
    const response = await request(app).post('/api/purchase-requisitions').send({
      department: 'Manufacturing', justification: 'Approved production plan', items: [{
        itemType: 'raw_material', rawMaterialId: '507f1f77bcf86cd799439011', name: 'Ashwagandha', qtyRequested: 25, unit: 'kg'
      }]
    });
    expect(response.status).toBe(201);
    expect(PurchaseRequisition.create).toHaveBeenCalledWith([expect.objectContaining({
      status: 'draft', requestedByUserId: 'requester-1', createdByUserId: 'requester-1',
      items: [expect.objectContaining({ qtyRequested: 25, itemType: 'raw_material' })]
    })]);
  });

  test('prevents requester from approving own submitted requisition', async () => {
    PurchaseRequisition.findById.mockResolvedValue({
      _id: 'req-1', status: 'pending_approval', requestedByUserId: 'requester-1', save: jest.fn()
    });
    const response = await request(app).patch('/api/purchase-requisitions/req-1/approve').send({});
    expect(response.status).toBe(403);
    expect(response.body.code).toBe('REQUISITION_MAKER_CHECKER_REQUIRED');
  });

  test('allows independent approval through a single-winner conditional update', async () => {
    const record = { _id: 'req-1', status: 'pending_approval', requestedByUserId: 'requester-1' };
    PurchaseRequisition.findById.mockResolvedValue(record);
    PurchaseRequisition.findOneAndUpdate.mockResolvedValue({
      _id: 'req-1', status: 'approved', approvedByUserId: 'approver-2', approvedAt: new Date()
    });
    const response = await request(app).patch('/api/purchase-requisitions/req-1/approve').set('x-user-id', 'approver-2').set('x-user-name', 'Approver').send({});
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('approved');
    expect(response.body.approvedByUserId).toBe('approver-2');
    expect(PurchaseRequisition.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'req-1', status: 'pending_approval', requestedByUserId: { $ne: 'approver-2' } },
      { $set: expect.objectContaining({ status: 'approved', approvedByUserId: 'approver-2' }) },
      { returnDocument: 'after', runValidators: true }
    );
  });

  test('rejects a stale approval when another reviewer has already changed the requisition', async () => {
    PurchaseRequisition.findById.mockResolvedValue({ _id: 'req-1', status: 'pending_approval', requestedByUserId: 'requester-1' });
    PurchaseRequisition.findOneAndUpdate.mockResolvedValue(null);
    const response = await request(app).patch('/api/purchase-requisitions/req-1/approve').set('x-user-id', 'approver-2').send({});
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('REQUISITION_APPROVAL_CONFLICT');
  });

  test('requires a reason before rejection', async () => {
    const record = { _id: 'req-1', status: 'pending_approval', requestedByUserId: 'requester-1' };
    PurchaseRequisition.findById.mockResolvedValue(record);
    const response = await request(app).patch('/api/purchase-requisitions/req-1/reject').set('x-user-id', 'approver-2').send({});
    expect(response.status).toBe(400);
    expect(PurchaseRequisition.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('rejects a stale review when another reviewer wins the state transition', async () => {
    PurchaseRequisition.findById.mockResolvedValue({ _id: 'req-1', status: 'pending_approval', requestedByUserId: 'requester-1' });
    PurchaseRequisition.findOneAndUpdate.mockResolvedValue(null);
    const response = await request(app).patch('/api/purchase-requisitions/req-1/reject').set('x-user-id', 'approver-2').send({ reason: 'Not required' });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('REQUISITION_REVIEW_CONFLICT');
  });
});

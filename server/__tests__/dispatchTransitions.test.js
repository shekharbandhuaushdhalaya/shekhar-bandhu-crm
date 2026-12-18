const express = require('express');
const request = require('supertest');

jest.mock('../models/Dispatch');
jest.mock('../models/InventoryEntry');
jest.mock('../models/Challan');
jest.mock('../models/Invoice');
jest.mock('../models/Order');
jest.mock('../models/RolePermission');
jest.mock('../services/dispatchService', () => ({
  recomputeOrderLogisticsFromChallan: jest.fn().mockResolvedValue(true)
}));

const Dispatch = require('../models/Dispatch');
const RolePermission = require('../models/RolePermission');
const { recomputeOrderLogisticsFromChallan } = require('../services/dispatchService');
const router = require('../routes/operations/dispatches');

describe('Dispatch optimistic state transitions', () => {
  let app;
  const dispatchId = '507f1f77bcf86cd799439011';
  const updatedAt = new Date('2026-11-25T10:00:00.000Z');

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.user = { id: '507f191e810c19729de860ea', name: 'Dispatch Operator', role: 'admin' };
      next();
    });
    app.use('/api/dispatches', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });
    Dispatch.findById.mockResolvedValue({
      _id: dispatchId, challanId: 'challan-1', status: 'dispatched', updatedAt,
      proofOfDelivery: {}, updatedByUserId: null
    });
    Dispatch.findOneAndUpdate.mockResolvedValue({
      _id: dispatchId, challanId: 'challan-1', status: 'in_transit'
    });
  });

  test('applies shipment transition through a status-and-version conditional update', async () => {
    const response = await request(app).patch('/api/dispatches/' + dispatchId).send({ status: 'in_transit', trackingId: 'TRACK-001' });
    expect(response.status).toBe(200);
    expect(Dispatch.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: dispatchId, status: 'dispatched', updatedAt },
      { $set: expect.objectContaining({ status: 'in_transit', trackingId: 'TRACK-001' }) },
      { returnDocument: 'after', runValidators: true }
    );
    expect(recomputeOrderLogisticsFromChallan).toHaveBeenCalledWith('challan-1');
    expect(Dispatch.findOneAndUpdate.mock.calls[0][1].$set).toMatchObject({ updatedByUserId: '507f191e810c19729de860ea', updatedByName: 'Dispatch Operator' });
    expect(Dispatch.findOneAndUpdate.mock.calls[0][1].$set.updatedByAt).toBeInstanceOf(Date);
  });

  test('records delivery proof and operator identity in the conditional delivery transition', async () => {
    const proofOfDelivery = {
      recipientName: 'Store Manager', receivedAt: '2026-11-25T12:00:00.000Z',
      condition: 'accepted', signatureUrl: 'https://evidence.example/pod/123'
    };
    const response = await request(app).patch('/api/dispatches/' + dispatchId).send({
      status: 'delivered', proofOfDelivery
    });
    expect(response.status).toBe(200);
    expect(Dispatch.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: dispatchId, status: 'dispatched', updatedAt },
      { $set: expect.objectContaining({
        status: 'delivered', proofOfDelivery: expect.objectContaining(proofOfDelivery),
        deliveredAt: proofOfDelivery.receivedAt,
        updatedByUserId: '507f191e810c19729de860ea',
        updatedByName: 'Dispatch Operator',
        updatedByAt: expect.any(Date)
      }) },
      { returnDocument: 'after', runValidators: true }
    );
  });

  test('returns conflict instead of overwriting a concurrent dispatch update', async () => {
    Dispatch.findOneAndUpdate.mockResolvedValue(null);
    const response = await request(app).patch('/api/dispatches/' + dispatchId).send({ status: 'in_transit' });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('DISPATCH_UPDATE_CONFLICT');
    expect(recomputeOrderLogisticsFromChallan).not.toHaveBeenCalled();
  });

  test('escapes regex metacharacters in dispatch search filters', async () => {
    Dispatch.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        skip: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) })
        })
      })
    });
    Dispatch.countDocuments.mockResolvedValue(0);
    const response = await request(app).get('/api/dispatches?search=(');
    expect(response.status).toBe(200);
    const filter = Dispatch.find.mock.calls[0][0];
    expect(filter.$or[0].customerName.source).toBe('\\(');
  });

  test('requires proof-of-delivery evidence before recording delivered status', async () => {
    const response = await request(app).patch('/api/dispatches/' + dispatchId).send({ status: 'delivered' });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('POD_REQUIRED');
    expect(Dispatch.findOneAndUpdate).not.toHaveBeenCalled();
  });
  test('filters dispatch cohorts by the selected logistics event date', async () => {
    const items = [];
    Dispatch.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        skip: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(items) })
        })
      })
    });
    Dispatch.countDocuments.mockResolvedValue(0);
    Dispatch.distinct.mockResolvedValue([]);
    const response = await request(app).get('/api/dispatches?page=1&limit=25&from=2026-11-01&to=2026-11-30&event=delivery');
    expect(response.status).toBe(200);
    const filter = Dispatch.find.mock.calls[0][0];
    expect(filter.deliveredAt).toEqual({
      $gte: new Date('2026-11-01T00:00:00.000Z'),
      $lt: new Date('2026-12-01T00:00:00.000Z')
    });
    expect(Dispatch.countDocuments).toHaveBeenCalledWith(expect.objectContaining({ deliveredAt: filter.deliveredAt, status: 'delivered' }));
  });

  test('accepts ISO timestamp bounds from shared dashboard date controls', async () => {
    Dispatch.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        skip: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) })
        })
      })
    });
    Dispatch.countDocuments.mockResolvedValue(0);
    Dispatch.distinct.mockResolvedValue([]);
    const response = await request(app).get('/api/dispatches?page=1&limit=25&from=2026-11-01T00:00:00.000Z&to=2026-11-30T19:00:00.000Z&event=recorded');
    expect(response.status).toBe(200);
    expect(Dispatch.find.mock.calls[0][0].createdAt).toEqual({
      $gte: new Date('2026-11-01T00:00:00.000Z'),
      $lt: new Date('2026-11-30T19:00:00.001Z')
    });
  });

  test('rejects incomplete, impossible, reversed and unsupported dispatch date filters', async () => {
    for (const query of [
      '?from=2026-11-01',
      '?from=2026-02-30&to=2026-03-01',
      '?from=2026-12-01&to=2026-11-01',
      '?event=unknown'
    ]) {
      const response = await request(app).get('/api/dispatches' + query);
      expect(response.status).toBe(400);
      expect(['INVALID_DATE_RANGE', 'INVALID_DISPATCH_EVENT']).toContain(response.body.code);
    }
  });

});

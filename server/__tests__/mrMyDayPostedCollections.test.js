const request = require('supertest');
const express = require('express');
const MedicalRepresentative = require('../models/MedicalRepresentative');
const MrAssignment = require('../models/MrAssignment');
const MrVisit = require('../models/MrVisit');
const MrTourPlan = require('../models/MrTourPlan');
const MrExpense = require('../models/MrExpense');
const Order = require('../models/Order');
const PaymentPromise = require('../models/PaymentPromise');
const Doctor = require('../models/Doctor');
const Customer = require('../models/Customer');
const Payment = require('../models/Payment');
const FocusProduct = require('../models/FocusProduct');
const RolePermission = require('../models/RolePermission');
const mrRouter = require('../routes/crm/mrFieldIntelligence');
const { clearPermissionCache } = require('../middleware/authorize');

function query(value) {
  return {
    sort() { return this; },
    select() { return this; },
    limit() { return this; },
    lean: jest.fn().mockResolvedValue(value),
  };
}

function createApp(canAccessCash = false) {
  const app = express();
  app.use((req, res, next) => {
    req.user = { id: 'user-1', role: 'manager', firmId: 'firm-1', canAccessCash };
    next();
  });
  app.use('/api/mr-field-intelligence', mrRouter);
  return app;
}

describe('MR My Day posted collection attribution', () => {
  beforeEach(() => {
    clearPermissionCache();
    jest.spyOn(RolePermission, 'getEffectivePermissions').mockResolvedValue({
      permissions: ['mr:view', 'payment:view'],
    });
    jest.spyOn(MedicalRepresentative, 'findOne').mockReturnValue(query({ _id: 'mr-1', name: 'Field Representative' }));
    jest.spyOn(MrAssignment, 'find').mockReturnValue(query([
      { entityType: 'doctor', entityId: 'doctor-1' },
      { entityType: 'chemist', entityId: 'customer-2' },
      { entityType: 'stockist', entityId: 'not-a-customer-record' },
    ]));
    jest.spyOn(MrVisit, 'find').mockImplementation(() => query([]));
    jest.spyOn(PaymentPromise, 'find').mockReturnValue(query([]));
    jest.spyOn(MrTourPlan, 'find').mockReturnValue(query([]));
    jest.spyOn(Order, 'find').mockReturnValue(query([]));
    jest.spyOn(FocusProduct, 'find').mockReturnValue(query([]));
    jest.spyOn(Doctor, 'find').mockReturnValue(query([{ linkedCustomerId: 'customer-1' }]));
    jest.spyOn(Customer, 'find').mockReturnValue(query([
      { _id: 'customer-1' },
      { _id: 'customer-2' },
    ]));
  });

  afterEach(() => {
    jest.restoreAllMocks();
    clearPermissionCache();
  });

  it('attributes receipts only to assigned Customer records and excludes cash without cash access', async () => {
    const paymentFind = jest.spyOn(Payment, 'find').mockReturnValue(query([]));

    const response = await request(createApp(false)).get('/api/mr-field-intelligence/mr-1/my-day');

    expect(response.status).toBe(200);
    expect(paymentFind).toHaveBeenCalledWith(expect.objectContaining({
      partyType: 'Customer',
      partyId: { $in: ['customer-1', 'customer-2'] },
      type: 'receive',
      status: 'active',
      mode: 'regular',
    }));
    expect(response.body.summary.postedCollections).toBe(0);
    expect(response.body.paymentPromises).toEqual([]);
  });

  it('does not query payment records without payment:view permission', async () => {
    RolePermission.getEffectivePermissions.mockResolvedValue({ permissions: ['mr:view'] });
    const paymentFind = jest.spyOn(Payment, 'find');

    const response = await request(createApp(false)).get('/api/mr-field-intelligence/mr-1/my-day');

    expect(response.status).toBe(200);
    expect(paymentFind).not.toHaveBeenCalled();
    expect(response.body.postedCollections).toEqual([]);
  });
});

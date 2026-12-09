const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({
  getRolePermissions: jest.fn()
}));
jest.mock('../models/DoctorApprovalRequest');
jest.mock('../models/PurchaseRequisition');
jest.mock('../models/GoodsReceivedNote');
jest.mock('../models/SalesReturn');
jest.mock('../models/BankStatement');
jest.mock('../models/MrExpense');
jest.mock('../models/SupplierReturn');

const { getRolePermissions } = require('../middleware/authorize');
const DoctorApprovalRequest = require('../models/DoctorApprovalRequest');
const PurchaseRequisition = require('../models/PurchaseRequisition');
const GoodsReceivedNote = require('../models/GoodsReceivedNote');
const SalesReturn = require('../models/SalesReturn');
const BankStatement = require('../models/BankStatement');
const MrExpense = require('../models/MrExpense');
const SupplierReturn = require('../models/SupplierReturn');
const router = require('../routes/system/workspaceSummary');

describe('workspace approval summary', () => {
  let app;
  const userId = '507f1f77bcf86cd799439099';
  let userRole = 'manager';

  beforeAll(() => {
    app = express();
    app.use((req, _res, next) => {
      req.user = { id: userId, role: userRole, firmId: 'firm-1' };
      next();
    });
    app.use('/api/workspace', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    userRole = 'manager';
    getRolePermissions.mockResolvedValue([
      'mr:approveDoctors', 'mr:approveExpenses', 'vendor:edit', 'vendor:approve', 'manufacturing:qcApprove', 'quality:approve', 'payment:create'
    ]);
    DoctorApprovalRequest.countDocuments.mockResolvedValue(2);
    PurchaseRequisition.countDocuments.mockResolvedValue(3);
    GoodsReceivedNote.countDocuments.mockResolvedValue(4);
    SalesReturn.countDocuments.mockResolvedValue(5);
    BankStatement.countDocuments.mockResolvedValue(6);
    MrExpense.countDocuments.mockResolvedValue(7);
    SupplierReturn.countDocuments.mockResolvedValue(8);
  });

  test('returns only permission-scoped live counts and never mutates source records', async () => {
    const response = await request(app).get('/api/workspace/approval-summary');

    expect(response.status).toBe(200);
    expect(response.body.counts).toEqual({
      doctorOnboarding: 2,
      purchaseRequisitions: 3,
      supplierReturns: 8,
      goodsReceipts: 4,
      salesReturns: 5,
      bankVerification: 6
    });
    expect(DoctorApprovalRequest.countDocuments).toHaveBeenCalledWith({
      status: 'pending',
      approvalChain: { $elemMatch: { $or: [{ approverUserId: userId }, { delegatedToUserId: userId }], status: 'pending' } }
    });
    expect(response.body.partial).toBe(false);
    expect(response.body.generatedAt).toBeTruthy();
  });

  test('counts MR expense claims only for organisation-level reviewers permitted by the source queue', async () => {
    userRole = 'admin';
    const response = await request(app).get('/api/workspace/approval-summary');

    expect(response.status).toBe(200);
    expect(response.body.counts.mrExpenses).toBe(7);
    expect(MrExpense.countDocuments).toHaveBeenCalledWith({ status: 'pending' });
    expect(SupplierReturn.countDocuments).toHaveBeenCalledWith({ status: 'pending_approval' });
  });

  test('does not query queues outside the caller permissions', async () => {
    getRolePermissions.mockResolvedValue(['quality:approve']);
    const response = await request(app).get('/api/workspace/approval-summary');

    expect(response.status).toBe(200);
    expect(response.body.counts).toEqual({ salesReturns: 5 });
    expect(DoctorApprovalRequest.countDocuments).not.toHaveBeenCalled();
    expect(PurchaseRequisition.countDocuments).not.toHaveBeenCalled();
    expect(GoodsReceivedNote.countDocuments).not.toHaveBeenCalled();
    expect(BankStatement.countDocuments).not.toHaveBeenCalled();
    expect(MrExpense.countDocuments).not.toHaveBeenCalled();
    expect(SupplierReturn.countDocuments).not.toHaveBeenCalled();
  });
});

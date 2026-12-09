const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({ getRolePermissions: jest.fn() }));
jest.mock('../models/DoctorApprovalRequest');
jest.mock('../models/PurchaseRequisition');
jest.mock('../models/PurchaseOrder');
jest.mock('../models/Order');
jest.mock('../models/ProductQualitySpecification');
jest.mock('../models/RawMaterialQualitySpecification');
jest.mock('../models/GoodsReceivedNote');
jest.mock('../models/SalesReturn');
jest.mock('../models/BankStatement');
jest.mock('../models/MrExpense');
jest.mock('../models/SupplierReturn');

const { getRolePermissions } = require('../middleware/authorize');
const PurchaseRequisition = require('../models/PurchaseRequisition');
const PurchaseOrder = require('../models/PurchaseOrder');
const Order = require('../models/Order');
const ProductQualitySpecification = require('../models/ProductQualitySpecification');
const RawMaterialQualitySpecification = require('../models/RawMaterialQualitySpecification');
const SupplierReturn = require('../models/SupplierReturn');
const { runWithTenant, getFirmId } = require('../utils/tenantContext');
const router = require('../routes/system/workspaceSummary');

const USER = '507f1f77bcf86cd799439099';
const OTHER = '507f1f77bcf86cd799439011';

function stubModel(model, docs, total = docs.length, observed = []) {
  const chain = {
    select: jest.fn(() => chain),
    sort: jest.fn(() => chain),
    limit: jest.fn(() => chain),
    populate: jest.fn(() => chain),
    lean: jest.fn(() => Promise.resolve(docs))
  };
  model.find = jest.fn(() => { observed.push(getFirmId()); return chain; });
  model.countDocuments = jest.fn(() => Promise.resolve(total));
  return chain;
}

describe('record-level approval queue', () => {
  let app;
  let role = 'manager';
  let observed;

  beforeAll(() => {
    app = express();
    app.use((req, _res, next) => {
      req.user = { id: USER, role, firmId: 'firm-1' };
      runWithTenant({ firmId: 'firm-1', userId: USER }, next);
    });
    app.use('/api/workspace', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    observed = [];
    role = 'manager';
    getRolePermissions.mockResolvedValue(['vendor:edit', 'vendor:approve', 'order:approve', 'quality:approve']);
    stubModel(PurchaseRequisition, [
      { _id: 'pr1', requisitionNo: 'PR-1', department: 'Stores', requestedByUserId: OTHER, requestedByName: 'Asha', submittedAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-02T00:00:00Z', items: [{}, {}] },
      { _id: 'pr2', requisitionNo: 'PR-2', department: 'QA', requestedByUserId: USER, requestedByName: 'Me', submittedAt: '2026-12-03T00:00:00Z', updatedAt: '2026-12-03T00:00:00Z', items: [] }
    ], 2, observed);
    stubModel(PurchaseOrder, [], 0, observed);
    stubModel(Order, [{ _id: 'o1', orderNo: 'SO-1', customerName: 'Acme', totalAmount: 1200, createdByUserId: OTHER, createdAt: '2026-12-04T00:00:00Z', updatedAt: '2026-12-04T00:00:00Z' }], 1, observed);
    stubModel(ProductQualitySpecification, [], 0, observed);
    stubModel(RawMaterialQualitySpecification, [], 0, observed);
    stubModel(SupplierReturn, [{ _id: 'sr1', returnNo: 'SR-1', vendorName: 'V', itemName: 'Gum', qty: 3, unit: 'kg', requestedByUserId: OTHER, requestedByName: 'Ravi', createdAt: '2026-12-05T00:00:00Z', updatedAt: '2026-12-05T00:00:00Z' }], 40, observed);
  });

  test('lists permission-scoped records with domain actions, newest first', async () => {
    const res = await request(app).get('/api/workspace/approvals');
    expect(res.status).toBe(200);
    expect(res.body.partial).toBe(false);
    expect(res.body.items.map(i => i.id)).toEqual(['sr1', 'o1', 'pr2', 'pr1']);
    const order = res.body.items.find(i => i.id === 'o1');
    expect(order.actions.map(a => a.path)).toEqual(['/orders/o1/approve', '/orders/o1/reject']);
    expect(order.amount).toBe(1200);
    const ret = res.body.items.find(i => i.id === 'sr1');
    expect(ret.actions.find(a => a.key === 'reject').fixedBody).toEqual({ decision: 'rejected' });
  });

  test('blocks self-approval and offers no actions on own records', async () => {
    const res = await request(app).get('/api/workspace/approvals');
    const own = res.body.items.find(i => i.id === 'pr2');
    expect(own.canDecide).toBe(false);
    expect(own.blockedReason).toBe('MAKER_CHECKER_SELF');
    expect(own.actions).toEqual([]);
  });

  test('omits sources the role cannot approve and never queries them', async () => {
    getRolePermissions.mockResolvedValue(['order:approve']);
    const res = await request(app).get('/api/workspace/approvals');
    expect(res.body.sources.map(s => s.type)).toEqual(['sales_order']);
    expect(PurchaseRequisition.find).not.toHaveBeenCalled();
    expect(SupplierReturn.find).not.toHaveBeenCalled();
  });

  test('reports truncation, and keeps the query within the firm context', async () => {
    const res = await request(app).get('/api/workspace/approvals?type=supplier_return&limit=1');
    const source = res.body.sources[0];
    expect(source).toMatchObject({ type: 'supplier_return', total: 40, returned: 1, truncated: true });
    expect(observed.length).toBeGreaterThan(0);
    expect(observed.every(id => id === 'firm-1')).toBe(true);
  });

  test('a failing source is flagged partial instead of failing the queue', async () => {
    SupplierReturn.find = jest.fn(() => { throw new Error('db down'); });
    const res = await request(app).get('/api/workspace/approvals');
    expect(res.status).toBe(200);
    expect(res.body.partial).toBe(true);
    expect(res.body.sources.find(s => s.type === 'supplier_return').unavailable).toBe(true);
    expect(res.body.items.some(i => i.id === 'o1')).toBe(true);
  });

  test('rejects unknown types and caps the page size', async () => {
    expect((await request(app).get('/api/workspace/approvals?type=bogus')).status).toBe(400);
    const chain = stubModel(Order, [], 0, observed);
    await request(app).get('/api/workspace/approvals?type=sales_order&limit=9999');
    expect(chain.limit).toHaveBeenCalledWith(25);
  });
});

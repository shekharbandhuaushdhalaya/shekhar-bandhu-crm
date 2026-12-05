const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/idempotency', () => (req, res, next) => next());
jest.mock('../models/ProductionPlan');
jest.mock('../models/BillOfMaterials');
jest.mock('../models/DeviationCapa');
jest.mock('../models/Equipment');
jest.mock('../utils/inventoryReconciliation', () => ({ reconcileInventory: jest.fn() }));

const ProductionPlan = require('../models/ProductionPlan');
const BillOfMaterials = require('../models/BillOfMaterials');
const DeviationCapa = require('../models/DeviationCapa');
const Equipment = require('../models/Equipment');
const { reconcileInventory } = require('../utils/inventoryReconciliation');
const productionPlans = require('../routes/manufacturing/productionPlans');
const bom = require('../routes/manufacturing/bom');
const deviations = require('../routes/manufacturing/deviations');
const equipment = require('../routes/manufacturing/equipment');
const reconciliation = require('../routes/inventory/reconciliation');

function query(rows = []) {
  return {
    populate: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(rows)
  };
}

describe('manufacturing and inventory list API validation', () => {
  let app;
  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/production-plans', productionPlans);
    app.use('/api/bom', bom);
    app.use('/api/manufacturing/deviations', deviations);
    app.use('/api/manufacturing/equipment', equipment);
    app.use('/api/inventory/reconciliation', reconciliation);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    ProductionPlan.find.mockReturnValue(query([{ _id: 'plan-1' }]));
    ProductionPlan.countDocuments.mockResolvedValue(1);
    BillOfMaterials.find.mockReturnValue(query([{ _id: 'bom-1' }]));
    BillOfMaterials.countDocuments.mockResolvedValue(1);
    DeviationCapa.find.mockReturnValue(query([{ _id: 'deviation-1' }]));
    DeviationCapa.countDocuments.mockResolvedValue(1);
    Equipment.find.mockReturnValue(query([]));
    Equipment.countDocuments.mockResolvedValue(0);
    reconcileInventory.mockResolvedValue({ ok: true, discrepancies: [] });
  });

  test.each([
    ['/api/production-plans?status[$ne]=draft', ProductionPlan.find],
    ['/api/bom?unexpected=true', BillOfMaterials.find],
    ['/api/manufacturing/deviations?status[$ne]=closed', DeviationCapa.find],
    ['/api/manufacturing/equipment?role=admin', Equipment.find]
  ])('rejects unsupported or operator-shaped filters: %s', async (url, find) => {
    const response = await request(app).get(url);
    expect(response.status).toBe(400);
    expect(find).not.toHaveBeenCalled();
  });

  test.each([
    ['/api/production-plans?status=unknown', ProductionPlan.find],
    ['/api/production-plans?manufacturingUnitId=not-an-id', ProductionPlan.find],
    ['/api/manufacturing/deviations?deviationType=unknown', DeviationCapa.find],
    ['/api/manufacturing/deviations?batchId=not-an-id', DeviationCapa.find],
    ['/api/manufacturing/equipment?category=unknown', Equipment.find],
    ['/api/manufacturing/equipment?manufacturingUnitId=not-an-id', Equipment.find]
  ])('rejects invalid typed filters: %s', async (url, find) => {
    const response = await request(app).get(url);
    expect(response.status).toBe(400);
    expect(find).not.toHaveBeenCalled();
  });

  test.each([
    '/api/production-plans?page=0',
    '/api/production-plans?limit=101',
    '/api/bom?page=1.5',
    '/api/bom?limit=999',
    '/api/manufacturing/deviations?page=-1',
    '/api/manufacturing/equipment?limit=101'
  ])('rejects malformed or excessive pagination: %s', async url => {
    const response = await request(app).get(url);
    expect(response.status).toBe(400);
  });

  test('keeps legacy array responses when pagination is omitted', async () => {
    for (const url of ['/api/production-plans', '/api/bom', '/api/manufacturing/deviations', '/api/manufacturing/equipment']) {
      const response = await request(app).get(url);
      expect(response.status).toBe(200);
      expect(Array.isArray(response.body)).toBe(true);
    }
  });

  test('returns bounded pagination metadata for production and compliance lists', async () => {
    for (const url of ['/api/production-plans?page=2&limit=25', '/api/bom?page=2&limit=25', '/api/manufacturing/deviations?page=2&limit=25', '/api/manufacturing/equipment?page=2&limit=25']) {
      const response = await request(app).get(url);
      expect(response.status).toBe(200);
      expect(response.body).toEqual(expect.objectContaining({ total: expect.any(Number), page: 2, limit: 25, totalPages: expect.any(Number) }));
    }
  });

  test.each([
    '/api/inventory/reconciliation?warehouseId=bad',
    '/api/inventory/reconciliation?productId=bad',
    '/api/inventory/reconciliation?limit=0',
    '/api/inventory/reconciliation?limit=2001',
    '/api/inventory/reconciliation?filter[$ne]=x'
  ])('rejects unsafe reconciliation parameters: %s', async url => {
    const response = await request(app).get(url);
    expect(response.status).toBe(400);
    expect(reconcileInventory).not.toHaveBeenCalled();
  });

  test('passes validated reconciliation filters and explicit bounded limit to the read-only service', async () => {
    const warehouseId = '64b000000000000000000001';
    const productId = '64b000000000000000000002';
    const response = await request(app).get(`/api/inventory/reconciliation?warehouseId=${warehouseId}&productId=${productId}&limit=1500`);
    expect(response.status).toBe(200);
    expect(reconcileInventory).toHaveBeenCalledWith({ warehouseId, productId, limit: 1500 });
  });

  test('rejects oversized plans and untrusted planned-batch properties before database work', async () => {
    const tooMany = await request(app).post('/api/production-plans').send({
      title: 'Plan', manufacturingUnitId: '64b000000000000000000001',
      manufacturingUnitName: 'Unit', plannedBatches: Array.from({ length: 101 }, () => ({}))
    });
    expect(tooMany.status).toBe(400);

    const untrusted = await request(app).post('/api/production-plans').send({
      title: 'Plan', manufacturingUnitId: '64b000000000000000000001',
      manufacturingUnitName: 'Unit',
      plannedBatches: [{ productId: '64b000000000000000000002', plannedQty: 10, status: 'approved' }]
    });
    expect(untrusted.status).toBe(400);
    expect(BillOfMaterials.findOne).not.toHaveBeenCalled();
  });

  test('rejects oversized plan metadata before generating a plan number', async () => {
    const response = await request(app).post('/api/production-plans').send({
      title: 'x'.repeat(161), manufacturingUnitId: '64b000000000000000000001',
      manufacturingUnitName: 'Unit', plannedBatches: [{ productId: '64b000000000000000000002', plannedQty: 10 }]
    });
    expect(response.status).toBe(400);
  });
});

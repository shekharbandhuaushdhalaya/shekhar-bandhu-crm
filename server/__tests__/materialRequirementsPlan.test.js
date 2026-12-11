const express = require('express');
const request = require('supertest');

// Mocks
jest.mock('../models/Product');
jest.mock('../models/Invoice');
jest.mock('../models/RawMaterial');
jest.mock('../models/RawMaterialEntry');
jest.mock('../models/BillOfMaterials');
jest.mock('../models/ProductionPlan');
jest.mock('../models/Warehouse');
jest.mock('../models/RolePermission');
// This route allocates ProductionPlan numbers through the atomic, tenant-scoped
// Counter model (see utils/documentCounter.js); mock it so findOneAndUpdate()
// doesn't hang against a real unconnected Mongoose model.
jest.mock('../models/Counter', () => ({
  findOneAndUpdate: jest.fn().mockResolvedValue({ seq: 1 }),
}));

const Product = require('../models/Product');
const Invoice = require('../models/Invoice');
const RawMaterial = require('../models/RawMaterial');
const RawMaterialEntry = require('../models/RawMaterialEntry');
const BillOfMaterials = require('../models/BillOfMaterials');
const ProductionPlan = require('../models/ProductionPlan');
const Warehouse = require('../models/Warehouse');
const RolePermission = require('../models/RolePermission');

RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });

const mrpRouter = require('../routes/analytics/materialRequirementsPlan');

describe('Material Requirements Planning (MRP) Engine & Endpoints', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { id: '507f1f77bcf86cd799439011', name: 'Test Planner', role: 'admin' };
      next();
    });
    app.use('/api/analytics/material-requirements-plan', mrpRouter);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    RolePermission.getEffectivePermissions.mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });
  });

  describe('1. GET /api/analytics/material-requirements-plan', () => {
    test('1a. Shortfall product correctly computes required raw material qty using formulationBasis scaling', async () => {
      // Setup Product with currentStockLevel = 0, past 3M sales = 300 boxes (average 100, forecast 100, shortfall 100)
      Product.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            { _id: 'prod_1', name: 'Ashwagandha Syrup', sku: 'ASH-100', stockLevel: 0 }
          ])
        })
      });

      // 300 boxes sold over three completed months -> 100-box monthly average and 100-box shortfall
      Invoice.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            { date: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 15)), items: [{ productId: 'prod_1', qty: 300, boxes: 300, packing: 1 }] }
          ])
        })
      });

      // Recipe: formulationBasis 100, qtyRequired = 5 kg per 100 output units
      BillOfMaterials.findOne.mockImplementation(({ productId }) => {
        if (productId === 'prod_1') {
          return {
            lean: jest.fn().mockResolvedValue({
              _id: 'bom_1',
              productId: 'prod_1',
              isDefault: true,
              isActive: true,
              formulationBasis: 100,
              ingredients: [
                { rawMaterialId: 'rm_ashwagandha', qtyRequired: 5, itemType: 'formulation' }
              ]
            })
          };
        }
        return { lean: jest.fn().mockResolvedValue(null) };
      });

      // Raw Material details: minReorder = 0
      RawMaterial.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { _id: 'rm_ashwagandha', name: 'Ashwagandha Extract', unit: 'kg', minReorder: 0 }
        ])
      });

      // No stock available
      RawMaterialEntry.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([])
        })
      });

      const res = await request(app).get('/api/analytics/material-requirements-plan');

      expect(res.status).toBe(200);
      expect(res.body.suggestions).toHaveLength(1);
      const sug = res.body.suggestions[0];
      expect(sug.rawMaterialName).toBe('Ashwagandha Extract');
      // Shortfall = 100 boxes. Required = 5 * (100 / 100) = 5 kg
      expect(sug.requiredForProduction).toBe(5);
      expect(sug.suggestedPurchaseQty).toBe(5);
      expect(sug.drivenByProducts[0].productName).toBe('Ashwagandha Syrup');
      expect(sug.drivenByProducts[0].shortfallUnits).toBe(100);
    });

    test('1b. Stock aggregation sums available stock across lots, excluding reserved and expired lots', async () => {
      Product.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            { _id: 'prod_1', name: 'Chyawanprash', stockLevel: 0 }
          ])
        })
      });

      Invoice.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            { date: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 15)), items: [{ productId: 'prod_1', qty: 300, boxes: 300, packing: 1 }] } // 100-box shortfall
          ])
        })
      });

      BillOfMaterials.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          _id: 'bom_1',
          productId: 'prod_1',
          isDefault: true,
          formulationBasis: 100,
          ingredients: [{ rawMaterialId: 'rm_amla', qtyRequired: 10, itemType: 'formulation' }] // 10 kg needed
        })
      });

      RawMaterial.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { _id: 'rm_amla', name: 'Amla Fresh', unit: 'kg', minReorder: 0 }
        ])
      });

      const futureDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      const pastDate = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);

      RawMaterialEntry.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            { rawMaterialId: 'rm_amla', qty: 5, reservedQty: 1, expiryDate: futureDate, vendorName: 'Herb Traders' }, // net 4
            { rawMaterialId: 'rm_amla', qty: 10, reservedQty: 0, expiryDate: pastDate, vendorName: 'Expired Supplies' }, // EXPIRED -> 0
            { rawMaterialId: 'rm_amla', qty: 3, reservedQty: 0, expiryDate: null, vendorName: 'Fresh Farms' } // net 3
          ])
        })
      });

      const res = await request(app).get('/api/analytics/material-requirements-plan');

      expect(res.status).toBe(200);
      const sug = res.body.suggestions[0];
      // Total valid available stock = 4 + 3 = 7
      expect(sug.currentAvailableStock).toBe(7);
      // Required = 10 * (100 / 100) = 10 kg.
      expect(sug.requiredForProduction).toBe(10);
      // Suggested = 10 - 7 = 3 kg.
      expect(sug.suggestedPurchaseQty).toBe(3);
      expect(sug.preferredVendor.vendorName).toBe('Herb Traders');
      // All approved lots are fetched in one query for the complete material set.
      expect(RawMaterialEntry.find).toHaveBeenCalledTimes(1);
      expect(RawMaterialEntry.find).toHaveBeenCalledWith({
        rawMaterialId: { $in: ['rm_amla'] },
        qcStatus: 'approved'
      });
    });

    test('1c. Raw material used by multiple shortfall products aggregates demand across all products', async () => {
      Product.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            { _id: 'prod_1', name: 'Syrup A', stockLevel: 0 },
            { _id: 'prod_2', name: 'Tablet B', stockLevel: 0 }
          ])
        })
      });

      // Three-month average: 100 boxes for Syrup A and 200 for Tablet B.
      Invoice.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            { date: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 15)), items: [{ productId: 'prod_1', qty: 300, boxes: 300, packing: 1 }, { productId: 'prod_2', qty: 600, boxes: 600, packing: 1 }] }
          ])
        })
      });

      BillOfMaterials.findOne.mockImplementation(({ productId }) => {
        if (productId === 'prod_1') {
          return {
            lean: jest.fn().mockResolvedValue({
              formulationBasis: 100,
              ingredients: [{ rawMaterialId: 'rm_honey', qtyRequired: 2, itemType: 'formulation' }] // 2 * 1 = 2 kg
            })
          };
        }
        if (productId === 'prod_2') {
          return {
            lean: jest.fn().mockResolvedValue({
              formulationBasis: 100,
              ingredients: [{ rawMaterialId: 'rm_honey', qtyRequired: 4, itemType: 'formulation' }] // 4 * 2 = 8 kg
            })
          };
        }
        return { lean: jest.fn().mockResolvedValue(null) };
      });

      RawMaterial.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { _id: 'rm_honey', name: 'Pure Honey', unit: 'kg', minReorder: 0 }
        ])
      });

      RawMaterialEntry.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([])
        })
      });

      const res = await request(app).get('/api/analytics/material-requirements-plan');

      expect(res.status).toBe(200);
      const sug = res.body.suggestions[0];
      // Total required = 2 + 8 = 10 kg
      expect(sug.requiredForProduction).toBe(10);
      expect(sug.drivenByProducts).toHaveLength(2);
    });

    test('1d. Standing minReorder threshold pulls suggested purchase quantity up when available stock is low', async () => {
      Product.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([])
        })
      });

      Invoice.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([])
        })
      });

      // Raw Material with minReorder = 20 kg
      RawMaterial.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { _id: 'rm_tulsi', name: 'Tulsi Leaves', unit: 'kg', minReorder: 20 }
        ])
      });

      // Stock available = 5 kg
      RawMaterialEntry.find.mockReturnValue({
        sort: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            { rawMaterialId: 'rm_tulsi', qty: 5, reservedQty: 0 }
          ])
        })
      });

      const res = await request(app).get('/api/analytics/material-requirements-plan');

      expect(res.status).toBe(200);
      const sug = res.body.suggestions[0];
      expect(sug.requiredForProduction).toBe(0);
      expect(sug.currentAvailableStock).toBe(5);
      expect(sug.minReorderThreshold).toBe(20);
      // max(0, 0-5, 20-5) = 15 kg
      expect(sug.suggestedPurchaseQty).toBe(15);
    });
  });

    test('1e. Skips the bulk lot query when no raw materials exist', async () => {
      Product.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([])
        })
      });
      Invoice.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([])
        })
      });
      RawMaterial.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([])
      });

      const res = await request(app).get('/api/analytics/material-requirements-plan');

      expect(res.status).toBe(200);
      expect(res.body.suggestions).toEqual([]);
      expect(RawMaterialEntry.find).not.toHaveBeenCalled();
    });
  });

  describe('2. POST /api/analytics/material-requirements-plan/create-production-plans', () => {
    test('2a. Generates draft ProductionPlan documents for specified shortfall products', async () => {
      Product.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            { _id: 'prod_1', name: 'Brahmi Vati', stockLevel: 0 }
          ])
        })
      });

      Invoice.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            { date: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 15)), items: [{ productId: 'prod_1', qty: 300, boxes: 300, packing: 1 }] } // 100-box shortfall
          ])
        })
      });

      Warehouse.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: 'wh_main', name: 'Varanasi Main Factory' })
      });
      BillOfMaterials.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          _id: 'bom_1',
          recipeName: 'Brahmi Vati Standard',
          updatedAt: new Date('2026-01-01T00:00:00.000Z'),
          formulationBasis: 100,
          formulationBasisUnit: 'pcs',
          ingredients: [{ rawMaterialId: 'rm_1', qtyRequired: 5, itemType: 'formulation' }],
          stages: []
        })
      });

      ProductionPlan.create.mockImplementation(async (data) => ({
        _id: 'plan_1',
        ...data
      }));

      const res = await request(app)
        .post('/api/analytics/material-requirements-plan/create-production-plans')
        .send({ productIds: ['prod_1'] });

      expect(res.status).toBe(201);
      expect(res.body.count).toBe(1);
      expect(ProductionPlan.create).toHaveBeenCalledWith(expect.objectContaining({
        title: 'MRP Plan - Brahmi Vati',
        manufacturingUnitId: 'wh_main',
        manufacturingUnitName: 'Varanasi Main Factory',
        status: 'draft',
        plannedBatches: [
          expect.objectContaining({
            productId: 'prod_1',
            productName: 'Brahmi Vati',
            plannedQty: 100,
            bomId: 'bom_1',
            bomSnapshot: expect.objectContaining({
              recipeName: 'Brahmi Vati Standard',
              formulationBasis: 100,
              ingredients: [expect.objectContaining({ rawMaterialId: 'rm_1', qtyRequired: 5 })]
            })
          })
        ]
      }));
    });
    test('2b. Refuses to create plans when an active BOM is missing', async () => {
      Product.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            { _id: 'prod_1', name: 'Brahmi Vati', stockLevel: 0 }
          ])
        })
      });
      Invoice.find.mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            { date: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 15)), items: [{ productId: 'prod_1', qty: 300, boxes: 300, packing: 1 }] }
          ])
        })
      });
      Warehouse.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: 'wh_main', name: 'Varanasi Main Factory' })
      });
      BillOfMaterials.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue(null)
      });

      const res = await request(app)
        .post('/api/analytics/material-requirements-plan/create-production-plans')
        .send({ productIds: ['prod_1'] });

      expect(res.status).toBe(422);
      expect(res.body.code).toBe('MRP_BOM_REQUIRED');
      expect(ProductionPlan.create).not.toHaveBeenCalled();
    });

  });
});

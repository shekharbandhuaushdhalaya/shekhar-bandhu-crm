const express = require('express');
const { queryResult, withLimit } = require('./helpers/mockQuery');
const request = require('supertest');

jest.mock('../models/BatchProduction');
jest.mock('../models/RawMaterial');
jest.mock('../models/PharmacopoeiaEntry');
jest.mock('../models/RawMaterialEntry');
jest.mock('../models/SystemSettings');
jest.mock('../models/ProductQualitySpecification');
jest.mock('../models/LineClearance');
jest.mock('../models/RetentionSample');
jest.mock('../models/MaterialDispensing');
jest.mock('../models/DeviationCapa');
jest.mock('../models/InventoryEntry');
jest.mock('../models/Recall');
jest.mock('../models/Warehouse');
jest.mock('../models/Challan');
jest.mock('../utils/withTransaction', () => ({
  withTransaction: jest.fn(async work => work({}))
}));
jest.mock('../services/challanInventoryService', () => ({
  completeProductionReceiptAndCreateTransfer: jest.fn(async ({ batch, productionWarehouse, destinationWarehouse, challanNo }) => ({
    batch,
    challan: {
      _id: 'challan-completion-test',
      challanNo,
      status: 'draft',
      challanType: 'production_transfer',
      warehouseId: productionWarehouse._id,
      warehouseName: productionWarehouse.name,
      destinationWarehouseId: destinationWarehouse._id,
      destinationWarehouseName: destinationWarehouse.name
    }
  }))
}));
jest.mock('../utils/documentCounter', () => ({
  generateAtomicDocumentNumber: jest.fn().mockResolvedValue('CH-COMPLETION-TEST')
}));
jest.mock('../models/Product');
jest.mock('../models/RolePermission');
jest.mock('../utils/botanicalLookup', () => ({
  getBotanicalProfile: jest.fn().mockResolvedValue({ latinName: 'Test Species', partUsed: 'Leaf', standard: 'API', monographRef: 'API Vol I' })
}));

const BatchProduction = require('../models/BatchProduction');
const RawMaterial = require('../models/RawMaterial');
const PharmacopoeiaEntry = require('../models/PharmacopoeiaEntry');
const RawMaterialEntry = require('../models/RawMaterialEntry');
const SystemSettings = require('../models/SystemSettings');
const LineClearance = require('../models/LineClearance');
const RetentionSample = require('../models/RetentionSample');
const MaterialDispensing = require('../models/MaterialDispensing');
const DeviationCapa = require('../models/DeviationCapa');
const InventoryEntry = require('../models/InventoryEntry');
const Recall = require('../models/Recall');
const Warehouse = require('../models/Warehouse');
const Challan = require('../models/Challan');
const Product = require('../models/Product');
const RolePermission = require('../models/RolePermission');
const ProductQualitySpecification = require('../models/ProductQualitySpecification');
const { completeProductionReceiptAndCreateTransfer } = require('../services/challanInventoryService');

RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });

const batchRouter = require('../routes/manufacturing/batchProductions');

describe('BMR Pharmacopoeia Verification Gate Suite', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = req.headers['x-test-user'] ? { id: req.headers['x-test-user'], name: 'Independent QA Reviewer', role: 'admin' } : { id: 'user_123', name: 'QA Manager', role: 'admin' };
      next();
    });
    app.use('/api/batch-productions', batchRouter);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    RolePermission.getEffectivePermissions.mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });
    DeviationCapa.find.mockReturnValue(withLimit({
      lean: jest.fn().mockResolvedValue([]),
      session: jest.fn().mockReturnThis()
    }));
    Recall.findOne.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      session: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(null)
    });
  });

  test('PATCH /api/batch-productions/:id/approve-bmr approves normally when all ingredients cite verified entries', async () => {
    const mockBatch = {
      _id: 'batch_verified_1',
      status: 'draft',
      batchNo: 'B-VERIFIED-01',
      bomSnapshot: {
        ingredients: [{ rawMaterialId: 'rm_1' }]
      },
      save: jest.fn().mockResolvedValue(true)
    };
    BatchProduction.findById.mockResolvedValue(mockBatch);
    RawMaterial.find.mockReturnValue(withLimit({
      lean: jest.fn().mockResolvedValue([{ _id: 'rm_1', name: 'ASHWAGANDHA', botanicalName: 'Withania somnifera' }])
    }));
    PharmacopoeiaEntry.find.mockReturnValue(withLimit({
      lean: jest.fn().mockResolvedValue([{ ayurvedicName: 'ASHWAGANDHA', verified: true, source: 'manual' }])
    }));

    const res = await request(app).patch('/api/batch-productions/batch_verified_1/approve-bmr').send({});
    expect(res.status).toBe(200);
    expect(mockBatch.bmrApprovedBy).toBe('user_123');
    expect(mockBatch.save).toHaveBeenCalled();
  });

  test('PATCH /api/batch-productions/:id/approve-bmr rejects without acknowledgement flag when ingredient is unverified', async () => {
    const mockBatch = {
      _id: 'batch_unverified_1',
      status: 'draft',
      batchNo: 'B-UNVERIFIED-01',
      bomSnapshot: {
        ingredients: [{ rawMaterialId: 'rm_2' }]
      },
      save: jest.fn()
    };
    BatchProduction.findById.mockResolvedValue(mockBatch);
    RawMaterial.find.mockReturnValue(withLimit({
      lean: jest.fn().mockResolvedValue([{ _id: 'rm_2', name: 'UNVERIFIED_HERB', botanicalName: 'Unverified species' }])
    }));
    PharmacopoeiaEntry.find.mockReturnValue(withLimit({
      lean: jest.fn().mockResolvedValue([{ ayurvedicName: 'UNVERIFIED_HERB', verified: false, source: 'AI-generated' }])
    }));

    const res = await request(app).patch('/api/batch-productions/batch_unverified_1/approve-bmr').send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('unverified pharmacopoeia monograph citations');
    expect(res.body.unverifiedIngredients).toHaveLength(1);
    expect(mockBatch.save).not.toHaveBeenCalled();
  });

  test('PATCH /api/batch-productions/:id/approve-bmr succeeds when acknowledgeUnverifiedRefs is true', async () => {
    const mockBatch = {
      _id: 'batch_unverified_2',
      status: 'draft',
      batchNo: 'B-UNVERIFIED-02',
      bomSnapshot: {
        ingredients: [{ rawMaterialId: 'rm_2' }]
      },
      save: jest.fn().mockResolvedValue(true)
    };
    BatchProduction.findById.mockResolvedValue(mockBatch);
    RawMaterial.find.mockReturnValue(withLimit({
      lean: jest.fn().mockResolvedValue([{ _id: 'rm_2', name: 'UNVERIFIED_HERB', botanicalName: 'Unverified species' }])
    }));
    PharmacopoeiaEntry.find.mockReturnValue(withLimit({
      lean: jest.fn().mockResolvedValue([{ ayurvedicName: 'UNVERIFIED_HERB', verified: false, source: 'AI-generated' }])
    }));

    const res = await request(app)
      .patch('/api/batch-productions/batch_unverified_2/approve-bmr')
      .send({ acknowledgeUnverifiedRefs: true });

    expect(res.status).toBe(200);
    expect(mockBatch.bmrApprovedBy).toBe('user_123');
    expect(mockBatch.bmrUnverifiedAcknowledged).toBe(true);
    expect(mockBatch.save).toHaveBeenCalled();
  });

  test('GET /api/batch-productions/:id/bmr-report returns hasUnverifiedReferences and unverifiedIngredients', async () => {
    SystemSettings.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue({}) });
    LineClearance.find.mockReturnValue(withLimit({ lean: jest.fn().mockResolvedValue([]) }));
    RetentionSample.find.mockReturnValue(withLimit({ lean: jest.fn().mockResolvedValue([]) }));
    MaterialDispensing.find.mockReturnValue(withLimit({ sort: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) }));
    Product.find.mockReturnValue(withLimit({
      select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) })
    }));

    BatchProduction.findById.mockReturnValue({
      populate: jest.fn().mockReturnValue({
        populate: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue({
            _id: 'batch_report_1',
            batchNo: 'B-REPORT-01',
            ingredientsConsumed: [
              {
                rawMaterialId: { name: 'UNVERIFIED_HERB', unit: 'kg' },
                rawMaterialEntryId: 'entry_1',
                qtyConsumed: 5,
                batchNo: 'RM-01'
              }
            ]
          })
        })
      })
    });

    RawMaterialEntry.find.mockReturnValue(withLimit({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue([{ _id: 'entry_1', purchaseRate: 100 }])
      })
    }));

    PharmacopoeiaEntry.find.mockReturnValue(withLimit({
      lean: jest.fn().mockResolvedValue([{ ayurvedicName: 'UNVERIFIED_HERB', verified: false, source: 'AI-generated' }])
    }));

    const res = await request(app).get('/api/batch-productions/batch_report_1/bmr-report');
    expect(res.status).toBe(200);
    expect(res.body.documentType).toBe('system_generated_batch_manufacturing_record');
    expect(res.body.officialStatutoryForm).toBe(false);
    expect(res.body.documentStatus).toBe('DRAFT_INCOMPLETE');
    expect(res.body.hasUnverifiedReferences).toBe(true);
    expect(res.body.unverifiedIngredients).toHaveLength(1);
    expect(res.body.unverifiedIngredients[0].name).toBe('UNVERIFIED_HERB');
    expect(res.body.ingredients[0].botanicalName).toBeNull();
    expect(res.body.ingredients[0].pharmacopoeialStandard).toBeNull();
    expect(res.body.ingredients[0].purchaseRate).toBe(100);
    expect(res.body.organizationDetails.manufacturingLicenseNo).toBeNull();
    expect(res.body.organizationDetails.gmpCertificateNo).toBeNull();
    expect(res.body.productDetails.name).toBeNull();
    expect(res.body.missingEvidence).toContain('Pre-execution BMR approval identity or timestamp is missing');
  });

  test('GET /api/batch-productions/:id/coa returns an internal incomplete summary and never invents test passes or signatories', async () => {
    BatchProduction.findById.mockReturnValue({
      populate: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          _id: 'batch_coa_1',
          batchNo: 'B-COA-01',
          productId: { name: 'Test formulation' },
          plannedQty: 100,
          qcStatus: null,
          qcParameters: {},
          qcTests: []
        })
      })
    });
    SystemSettings.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue({}) });

    const res = await request(app).get('/api/batch-productions/batch_coa_1/coa');
    expect(res.status).toBe(200);
    expect(res.body.documentType).toBe('system_generated_qc_summary');
    expect(res.body.title).toContain('NOT A CERTIFICATE OF ANALYSIS');
    expect(res.body.officialCertificate).toBe(false);
    expect(res.body.documentStatus).toBe('INCOMPLETE');
    expect(res.body.overallResult).toBe('PENDING');
    expect(res.body.testResults).toEqual([]);
    expect(res.body.recordedQcDisposition).toBeNull();
    expect(res.body.qcAnalyst).toBeNull();
    expect(res.body.independentQaRelease).toBeNull();
    expect(res.body.missingEvidence).toContain('No specification-linked batch QC test results are recorded');
    expect(res.body.firmDetails).toBeUndefined();
  });

  describe('idempotent production completion retry', () => {
    test('returns the existing transfer Challan when completion is retried after commit', async () => {
      const batch = {
        _id: 'batch-completed-retry',
        status: 'completed',
        qcStatus: 'approved',
        releasedBy: 'qa-reviewer-1',
        productionTransferChallanId: 'challan-existing-1'
      };
      const existingChallan = {
        _id: 'challan-existing-1',
        challanNo: 'CH-00042',
        status: 'draft',
        challanType: 'production_transfer',
        warehouseId: 'production-warehouse',
        warehouseName: 'Production House',
        destinationWarehouseId: '333333333333333333333333',
        destinationWarehouseName: 'Finished Goods'
      };
      BatchProduction.findById.mockResolvedValue(batch);
      Challan.findById.mockReturnValue({ lean: jest.fn().mockResolvedValue(existingChallan) });

      const res = await request(app)
        .patch('/api/batch-productions/batch-completed-retry/complete')
        .send({ actualYieldQty: 100, warehouseId: '333333333333333333333333' });

      expect(res.status).toBe(200);
      expect(res.body.batch._id).toBe('batch-completed-retry');
      expect(res.body.challan.challanNo).toBe('CH-00042');
      expect(res.body.challan.destinationWarehouseId).toBe('333333333333333333333333');
      expect(Challan.findById).toHaveBeenCalledWith('challan-existing-1');
      expect(Warehouse.findById).not.toHaveBeenCalled();
    });
  });

  describe('batch completion evidence gate', () => {
    test('blocks completion before warehouse or packaging processing when critical stage evidence is incomplete', async () => {
      const batch = {
        _id: 'batch-completion-gate-1',
        status: 'qc_hold',
        productId: '111111111111111111111111',
        plannedQty: 100,
        stages: [{
          name: 'Mixing',
          status: 'completed',
          performedBy: 'operator-1',
          performedByName: 'Operator One',
          verifiedBy: null,
          verifiedAt: null,
          isDualSigned: false,
          operatorTrainingRecordId: 'training-1',
          equipmentId: 'equipment-1',
          equipmentCalibrationStatus: 'valid'
        }],
        packagingMode: 'self_packed',
        packagingDeducted: false,
        save: jest.fn()
      };
      BatchProduction.findById.mockResolvedValue(batch);
      Product.find.mockReturnValue(withLimit(queryResult([{ _id: '111111111111111111111111', name: 'Test Product', mrp: 10 }])));

      const res = await request(app)
        .patch('/api/batch-productions/batch-completion-gate-1/complete')
        .send({
          actualYieldQty: 100,
          qcPassedBy: 'QC Analyst',
          warehouseId: '222222222222222222222222'
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('STAGE_EXECUTION_EVIDENCE_INCOMPLETE');
      expect(res.body.missingEvidence).toContain('Independent operator and verifier evidence is missing: Mixing');
      expect(Warehouse.findById).not.toHaveBeenCalled();
      expect(batch.packagingDeducted).toBe(false);
      expect(batch.save).not.toHaveBeenCalled();
    });

    test('does not require in-house dispensing for vendor-packed packaging', async () => {
      const batch = {
        _id: 'batch-vendor-packed',
        status: 'in_progress',
        productId: '131313131313131313131313',
        plannedQty: 100,
        bomSnapshot: {
          formulationBasis: 100,
          ingredients: [{ rawMaterialId: 'packaging-material-1', itemType: 'packaging', qtyRequired: 1, stageName: 'Packaging & Labeling' }]
        },
        ingredientsConsumed: [],
        stages: [],
        packagingMode: 'packed_by_vendor',
        packagingDeducted: false,
        save: jest.fn()
      };
      BatchProduction.findById.mockResolvedValue(batch);
      Product.find.mockReturnValue(withLimit(queryResult([{ _id: '131313131313131313131313', name: 'Vendor Packed Product', mrp: 10 }])));
      Warehouse.findById.mockResolvedValue(null);

      const res = await request(app)
        .patch('/api/batch-productions/batch-vendor-packed/complete')
        .send({ actualYieldQty: 100, warehouseId: '222222222222222222222222' });

      expect(res.status).toBe(404);
      expect(res.body.error).toContain('storage warehouse');
      expect(Warehouse.findById).toHaveBeenCalled();
      expect(batch.save).not.toHaveBeenCalled();
    });

    test('blocks completion when a formula material has no stage dispensing evidence', async () => {
      const batch = {
        _id: 'batch-missing-dispensing',
        status: 'in_progress',
        productId: '121212121212121212121212',
        plannedQty: 100,
        bomSnapshot: {
          formulationBasis: 100,
          ingredients: [{ rawMaterialId: 'rm-missing', itemType: 'formulation', qtyRequired: 10, stageName: 'Mixing' }]
        },
        ingredientsConsumed: [],
        stages: [{
          name: 'Mixing',
          status: 'completed',
          performedBy: 'operator-1',
          performedByName: 'Operator One',
          verifiedBy: 'reviewer-1',
          verifiedAt: new Date(),
          isDualSigned: true,
          operatorTrainingRecordId: 'training-1',
          equipmentId: 'equipment-1',
          equipmentCalibrationStatus: 'valid'
        }],
        packagingMode: 'packed_by_vendor',
        packagingDeducted: false,
        save: jest.fn()
      };
      BatchProduction.findById.mockResolvedValue(batch);
      Product.find.mockReturnValue(withLimit(queryResult([{ _id: '121212121212121212121212', name: 'Test Product', mrp: 10 }])));

      const res = await request(app)
        .patch('/api/batch-productions/batch-missing-dispensing/complete')
        .send({ actualYieldQty: 100, warehouseId: '222222222222222222222222' });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('MATERIAL_DISPENSING_REQUIRED');
      expect(res.body.missingMaterials).toHaveLength(1);
      expect(Warehouse.findById).not.toHaveBeenCalled();
      expect(batch.save).not.toHaveBeenCalled();
    });

    test('does not record ordinary yield variance as physical wastage', async () => {
      const batch = {
        _id: 'batch-yield-variance-not-waste',
        status: 'in_progress',
        productId: '121212121212121212121212',
        batchNo: 'B-YIELD-01',
        plannedQty: 100,
        rawMaterialCost: 1000,
        overheadCost: 0,
        jobWorkCharges: 0,
        stages: [{
          name: 'Mixing', status: 'completed',
          performedBy: 'operator-1', performedByName: 'Operator One',
          verifiedBy: 'reviewer-1', verifiedAt: new Date(), isDualSigned: true,
          operatorTrainingRecordId: 'training-1', equipmentId: 'equipment-1',
          equipmentCalibrationStatus: 'valid'
        }],
        bomSnapshot: { ingredients: [] },
        ingredientsConsumed: [],
        packagingMode: 'packed_by_vendor',
        packagingDeducted: false,
        save: jest.fn()
      };
      BatchProduction.findById.mockResolvedValue(batch);
      Product.find.mockReturnValue(withLimit(queryResult([{ _id: batch.productId, name: 'Test Product', mrp: 10 }])));
      Warehouse.findById.mockResolvedValue({ _id: '222222222222222222222222', name: 'Finished Goods' });
      Warehouse.findOne.mockResolvedValue({ _id: '333333333333333333333333', name: 'Production House' });
      const { completeProductionReceiptAndCreateTransfer } = require('../services/challanInventoryService');
      completeProductionReceiptAndCreateTransfer.mockImplementation(async ({ batch: candidate }) => ({
        batch: candidate,
        challan: {
          _id: 'challan-yield-variance',
          challanNo: 'CH-YIELD-01',
          status: 'draft',
          challanType: 'production_transfer',
          warehouseId: '333333333333333333333333',
          warehouseName: 'Production House',
          destinationWarehouseId: '222222222222222222222222',
          destinationWarehouseName: 'Finished Goods'
        }
      }));

      const res = await request(app)
        .patch('/api/batch-productions/batch-yield-variance-not-waste/complete')
        .send({ actualYieldQty: 95, warehouseId: '222222222222222222222222' });

      expect(res.status).toBe(200);
      expect(batch.wasteQty).toBe(0);
      expect(batch.wasteReason).toBe('');
      expect(batch.variancePercent).toBe(-5);
    });

    test('blocks skipped critical stages without a documented reason', async () => {
      const batch = {
        _id: 'batch-completion-gate-2',
        status: 'qc_hold',
        productId: '333333333333333333333333',
        plannedQty: 100,
        stages: [{
          name: 'Mixing',
          status: 'skipped',
          performedBy: 'operator-1',
          verifiedBy: 'reviewer-1',
          verifiedAt: new Date(),
          notes: ''
        }],
        save: jest.fn()
      };
      BatchProduction.findById.mockResolvedValue(batch);
      Product.find.mockReturnValue(withLimit(queryResult([{ _id: '333333333333333333333333', name: 'Test Product', mrp: 10 }])));

      const res = await request(app)
        .patch('/api/batch-productions/batch-completion-gate-2/complete')
        .send({
          actualYieldQty: 100,
          qcPassedBy: 'QC Analyst',
          warehouseId: '222222222222222222222222'
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('STAGE_EXECUTION_EVIDENCE_INCOMPLETE');
      expect(res.body.missingEvidence).toContain('Documented skip reason is missing: Mixing');
      expect(Warehouse.findById).not.toHaveBeenCalled();
      expect(batch.save).not.toHaveBeenCalled();
    });
  });

  describe('specification-driven QC approval gate', () => {
    test('allows manufacturing completion while the separate QC Testing stage remains pending', async () => {
      const batch = {
        _id: 'batch-qc-stage-pending', status: 'in_progress',
        productId: '666666666666666666666666', plannedQty: 100,
        stages: [
          { name: 'Mixing', status: 'completed', performedBy: 'operator-1', performedByName: 'Operator One',
            verifiedBy: 'reviewer-1', verifiedAt: new Date(), isDualSigned: true,
            operatorTrainingRecordId: 'training-1', equipmentId: 'equipment-1', equipmentCalibrationStatus: 'valid' },
          { name: 'QC Testing', status: 'pending' }
        ],
        packagingMode: 'packed_by_vendor', packagingDeducted: false, save: jest.fn()
      };
      BatchProduction.findById.mockResolvedValue(batch);
      Product.find.mockReturnValue(withLimit(queryResult([{ _id: '666666666666666666666666', name: 'Test Product', mrp: 10 }])));
      Warehouse.findById.mockResolvedValue(null);

      const res = await request(app)
        .patch('/api/batch-productions/batch-qc-stage-pending/complete')
        .send({ actualYieldQty: 100, warehouseId: '222222222222222222222222' });

      expect(res.status).toBe(404);
      expect(res.body.error).toContain('storage warehouse');
      expect(batch.stages[1].status).toBe('pending');
      expect(batch.save).not.toHaveBeenCalled();
    });

    test('rejects a size-wise yield split that does not reconcile to total actual yield', async () => {
      BatchProduction.findById.mockResolvedValue({
        _id: 'batch-yield-mismatch', status: 'in_progress',
        productId: '777777777777777777777777', plannedQty: 100, stages: [],
        save: jest.fn()
      });
      const res = await request(app)
        .patch('/api/batch-productions/batch-yield-mismatch/complete')
        .send({
          actualYieldQty: 100,
          yields: [{ productId: '777777777777777777777777', actualYieldQty: 80 }],
          warehouseId: '222222222222222222222222'
        });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('YIELD_SPLIT_MISMATCH');
      expect(Warehouse.findById).not.toHaveBeenCalled();
    });

    test('requires a reason for recorded wastage', async () => {
      BatchProduction.findById.mockResolvedValue({
        _id: 'batch-waste-reason', status: 'in_progress',
        productId: '888888888888888888888888', plannedQty: 100, stages: [],
        save: jest.fn()
      });
      const res = await request(app)
        .patch('/api/batch-productions/batch-waste-reason/complete')
        .send({
          actualYieldQty: 95,
          wasteQty: 5,
          warehouseId: '222222222222222222222222'
        });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('WASTE_REASON_REQUIRED');
      expect(Warehouse.findById).not.toHaveBeenCalled();
    });


    test('does not accept finished-product QC results before batch completion', async () => {
      BatchProduction.findById.mockResolvedValue({
        _id: 'batch-qc-before-completion',
        status: 'in_progress',
        releasedBy: null,
        save: jest.fn()
      });

      const res = await request(app)
        .patch('/api/batch-productions/batch-qc-before-completion/qc-tests')
        .send({ tests: [{ code: 'IDENTITY', result: 'Conforms', status: 'pass' }] });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('BATCH_COMPLETION_REQUIRED');
      expect(ProductQualitySpecification.findById).not.toHaveBeenCalled();
    });

    test('does not persist legacy QC summary values supplied during manufacturing completion', async () => {
      const productId = '666666666666666666666667';
      const destinationWarehouse = { _id: '222222222222222222222222', name: 'Finished Goods' };
      const productionWarehouse = { _id: '333333333333333333333333', name: 'Production House' };
      const batch = {
        _id: '666666666666666666666668',
        batchNo: 'BATCH-QC-ISOLATION',
        status: 'in_progress',
        productId,
        plannedQty: 100,
        rawMaterialCost: 10,
        overheadCost: 0,
        jobWorkCharges: 0,
        updatedAt: new Date(),
        packagingMode: 'packed_by_vendor',
        packagingDeducted: false,
        stages: [{
          name: 'Mixing',
          status: 'completed',
          performedBy: 'operator-1',
          performedByName: 'Operator One',
          verifiedBy: 'reviewer-1',
          verifiedAt: new Date(),
          isDualSigned: true,
          operatorTrainingRecordId: 'training-1',
          equipmentId: 'equipment-1',
          equipmentCalibrationStatus: 'valid'
        }]
      };
      BatchProduction.findById.mockResolvedValue(batch);
      Product.find.mockReturnValue(withLimit(queryResult([{ _id: productId, name: 'QC Isolation Product', mrp: 10, price: 10, size: 'Std' }])));
      Warehouse.findById.mockResolvedValue(destinationWarehouse);
      Warehouse.findOne.mockResolvedValue(productionWarehouse);

      const res = await request(app)
        .patch('/api/batch-productions/666666666666666666666668/complete')
        .send({
          actualYieldQty: 100,
          warehouseId: destinationWarehouse._id,
          organoleptic: 'Pass',
          moistureContent: 3.2,
          moistureLimit: 'NMT 5%',
          ashValue: 1.1,
          pHValue: 6.5,
          heavyMetals: 'Pass',
          microbialLimit: 'Pass',
          labReportRef: 'UNVERIFIED-REPORT-REF'
        });

      expect(res.status).toBe(200);
      expect(batch.qcStatus).toBe('pending');
      expect(batch.qcPassedByUser).toBeNull();
      expect(batch.qcPassedBy).toBe('');
      expect(batch.qcParameters).toEqual({});
      expect(batch.qcTests).toBeUndefined();
      expect(completeProductionReceiptAndCreateTransfer).toHaveBeenCalled();
      expect(completeProductionReceiptAndCreateTransfer.mock.calls[0][0].batch.qcParameters).toEqual({});
    });

    test('does not allow the completion request to self-approve QC using legacy fields', async () => {
      const batch = {
        _id: 'batch-qc-bypass-1',
        status: 'in_progress',
        productId: '444444444444444444444444',
        plannedQty: 100,
        stages: [],
        packagingMode: 'self_packed',
        packagingDeducted: false,
        save: jest.fn()
      };
      BatchProduction.findById.mockResolvedValue(batch);
      Product.find.mockReturnValue(withLimit(queryResult([{ _id: '444444444444444444444444', name: 'Test Product', mrp: 10 }])));

      const res = await request(app)
        .patch('/api/batch-productions/batch-qc-bypass-1/complete')
        .send({
          actualYieldQty: 100,
          qcPassedBy: 'QC Analyst',
          qcStatus: 'approved',
          warehouseId: '222222222222222222222222'
        });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SPECIFICATION_QC_DISPOSITION_REQUIRED');
      expect(Warehouse.findById).not.toHaveBeenCalled();
      expect(batch.packagingDeducted).toBe(false);
      expect(batch.save).not.toHaveBeenCalled();
    });

    test('does not allow the completion request to reject QC without recorded specification test failures', async () => {
      const batch = {
        _id: 'batch-qc-reject-bypass-1',
        status: 'in_progress',
        productId: '555555555555555555555555',
        plannedQty: 100,
        stages: [],
        packagingMode: 'self_packed',
        packagingDeducted: false,
        save: jest.fn()
      };
      BatchProduction.findById.mockResolvedValue(batch);
      Product.find.mockReturnValue(withLimit(queryResult([{ _id: '555555555555555555555555', name: 'Test Product', mrp: 10 }])));

      const res = await request(app)
        .patch('/api/batch-productions/batch-qc-reject-bypass-1/complete')
        .send({
          actualYieldQty: 100,
          qcStatus: 'rejected',
          warehouseId: '222222222222222222222222'
        });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SPECIFICATION_QC_DISPOSITION_REQUIRED');
      expect(Warehouse.findById).not.toHaveBeenCalled();
      expect(batch.packagingDeducted).toBe(false);
      expect(batch.save).not.toHaveBeenCalled();
    });
  });

  describe('independent finished-batch QA release', () => {
    const makeReleaseBatch = () => ({
      _id: 'batch-release-1',
      batchNo: 'BATCH-RELEASE-1',
      productId: 'product-release-1',
      qcSpecificationId: 'spec-release-1',
      status: 'completed',
      qcStatus: 'approved',
      bmrApprovedBy: 'bmr-approver',
      bmrApprovedAt: new Date(),
      plannedQty: 100,
      bomSnapshot: { formulationBasis: 100, ingredients: [{ rawMaterialId: 'rm-1', itemType: 'formulation', qtyRequired: 10, stageName: 'Mixing' }] },
      ingredientsConsumed: [{
        rawMaterialId: 'rm-1', rawMaterialEntryId: 'entry-1', qtyConsumed: 10,
        qtyWasted: 0, batchNo: 'LOT-1', stageIndex: 0, dispensingNo: 'DSP-1'
      }],
      qcPassedBy: 'QC Analyst',
      qcPassedByUser: 'qc-analyst-1',
      qcTests: [{
        code: 'IDENTITY', status: 'pass', result: 'Conforms',
        testedBy: 'qc-analyst-1', testedByName: 'QC Analyst', testedAt: new Date()
      }],
      stages: [{ name: 'Mixing', status: 'completed', isDualSigned: true, performedBy: 'mixing-operator', verifiedBy: 'mixing-reviewer', verifiedAt: new Date() }],
      save: jest.fn().mockResolvedValue(true)
    });
    const mockVerifiedDispensing = () => {
      MaterialDispensing.find.mockReturnValue(withLimit({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue([{
        dispensingNo: 'DSP-1', batchNo: 'BATCH-RELEASE-1', stageIndex: 0, stageName: 'Mixing',
        status: 'verified', dispensedBy: 'material-operator',
        verifiedBy: 'material-reviewer', verifiedAt: new Date(),
        items: [{ rawMaterialEntryId: 'entry-1', rawMaterialId: 'rm-1', lotNo: 'LOT-1', qtyDispensed: 10, qtyWasted: 0 }]
      }]) }));
    };
    const makeClearances = () => ['manufacturing', 'filling', 'packing'].map(phase => ({
      phase, cleared: true, submittedBy: 'line-operator', submittedAt: new Date(), clearedBy: 'clearance-reviewer', clearedAt: new Date(), verifiedBy: 'clearance-reviewer', verifiedAt: new Date(),
      checklist: { equipmentCleaned: true, previousMaterialsRemoved: true, previousLabelsDocumentsRemoved: true, areaVisuallyInspected: true }
    }));
    const mockRetentionSample = () => RetentionSample.find.mockReturnValue(withLimit({
      session: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([{
        batchNo: 'BATCH-RELEASE-1',
        productId: 'product-release-1',
        qtyRetained: 2,
        storageLocation: 'QC Retention Shelf A',
        retainedBy: 'qc-custodian-1',
        retainedAt: new Date(),
        retentionUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
        status: 'stored'
      }])
    }));
    const mockVerifiedDispensingWithPackaging = () => MaterialDispensing.find.mockReturnValue(withLimit({
      session: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([{
        dispensingNo: 'DSP-1', batchNo: 'BATCH-RELEASE-1', stageIndex: 0, stageName: 'Mixing',
        status: 'verified', dispensedBy: 'material-operator',
        verifiedBy: 'material-reviewer', verifiedAt: new Date(),
        items: [
          { rawMaterialEntryId: 'entry-1', rawMaterialId: 'rm-1', lotNo: 'LOT-1', qtyDispensed: 10, qtyWasted: 0 },
          { rawMaterialEntryId: 'entry-pack-1', rawMaterialId: 'pack-1', lotNo: 'PACK-LOT-1', qtyDispensed: 10, qtyWasted: 0 }
        ]
      }])
    }));
    const approvedSpec = {
      _id: 'spec-release-1', productId: 'product-release-1', status: 'approved',
      approvedBy: 'spec-approver', approvedAt: new Date(), tests: [{ code: 'IDENTITY', mandatory: true }]
    };

    test('blocks market release when a skipped stage lacks independent verification', async () => {
      const batch = makeReleaseBatch();
      batch.stages[0] = { name: 'Mixing', status: 'skipped', notes: 'Not applicable to this formulation', performedBy: 'operator-1', verifiedBy: null, verifiedAt: null };
      BatchProduction.findById.mockResolvedValue(batch);

      const res = await request(app).patch('/api/batch-productions/batch-release-1/release').set('x-test-user', 'qa-reviewer-1').send({});

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('completed or skipped critical manufacturing stage requires independent');
      expect(ProductQualitySpecification.findById).not.toHaveBeenCalled();
      expect(batch.save).not.toHaveBeenCalled();
    });

    test('blocks market release when a skipped stage has no documented reason', async () => {
      const batch = makeReleaseBatch();
      batch.stages[0] = { name: 'Mixing', status: 'skipped', notes: '', performedBy: 'operator-1', verifiedBy: 'reviewer-1', verifiedAt: new Date() };
      BatchProduction.findById.mockResolvedValue(batch);

      const res = await request(app).patch('/api/batch-productions/batch-release-1/release').set('x-test-user', 'qa-reviewer-1').send({});

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('skipped critical manufacturing stage requires a documented reason');
      expect(ProductQualitySpecification.findById).not.toHaveBeenCalled();
      expect(batch.save).not.toHaveBeenCalled();
    });

    test('blocks the QC analyst from releasing their own batch', async () => {
      const batch = makeReleaseBatch();
      BatchProduction.findById.mockResolvedValue(batch);
      ProductQualitySpecification.findById.mockReturnValue({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(approvedSpec) });
      LineClearance.find.mockReturnValue(withLimit({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(makeClearances()) }));
      mockVerifiedDispensing();

      const res = await request(app).patch('/api/batch-productions/batch-release-1/release').set('x-test-user', 'qc-analyst-1').send({});

      expect(res.status).toBe(409);
      expect(res.body.error).toContain('QC analyst cannot release');
      expect(batch.save).not.toHaveBeenCalled();
    });

    test('allows a distinct QA releaser only after complete QC and line-clearance evidence', async () => {
      const batch = makeReleaseBatch();
      BatchProduction.findById.mockResolvedValue(batch);
      ProductQualitySpecification.findById.mockReturnValue({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(approvedSpec) });
      LineClearance.find.mockReturnValue(withLimit({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(makeClearances()) }));
      mockVerifiedDispensing();
      mockRetentionSample();
      BatchProduction.findOne.mockReturnValue({ session: jest.fn().mockResolvedValue(batch) });
      InventoryEntry.updateMany.mockResolvedValue({ modifiedCount: 1 });
      const res = await request(app).patch('/api/batch-productions/batch-release-1/release').set('x-test-user', 'qa-reviewer-1').send({});

      expect(res.status).toBe(200);
      expect(batch.releasedBy).toBe('qa-reviewer-1');
      expect(batch.releasedByName).toBe('Independent QA Reviewer');
      expect(batch.releasedAt).toBeInstanceOf(Date);
      expect(batch.save).toHaveBeenCalled();
    });

    test('blocks market release while a QC failure Deviation/CAPA remains open', async () => {
      const batch = makeReleaseBatch();
      BatchProduction.findById.mockResolvedValue(batch);
      ProductQualitySpecification.findById.mockReturnValue({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(approvedSpec) });
      LineClearance.find.mockReturnValue(withLimit({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(makeClearances()) }));
      mockVerifiedDispensing();
      mockRetentionSample();
      DeviationCapa.find.mockReturnValue(withLimit({
        lean: jest.fn().mockResolvedValue([{
          _id: 'deviation-open-1', deviationNo: 'DEV-00001', sourceTestCode: 'IDENTITY', status: 'open'
        }]),
        session: jest.fn().mockReturnThis()
      }));

      const res = await request(app).patch('/api/batch-productions/batch-release-1/release').set('x-test-user', 'qa-reviewer-1').send({});

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('BATCH_DEVIATION_OPEN');
      expect(res.body.deviations[0].deviationNo).toBe('DEV-00001');
      expect(batch.save).not.toHaveBeenCalled();
    });

    test('blocks market release when no current stored retention sample exists', async () => {
      const batch = makeReleaseBatch();
      BatchProduction.findById.mockResolvedValue(batch);
      ProductQualitySpecification.findById.mockReturnValue({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(approvedSpec) });
      LineClearance.find.mockReturnValue(withLimit({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(makeClearances()) }));
      mockVerifiedDispensing();
      RetentionSample.find.mockReturnValue(withLimit({ lean: jest.fn().mockResolvedValue([]) }));

      const res = await request(app).patch('/api/batch-productions/batch-release-1/release').set('x-test-user', 'qa-reviewer-1').send({});

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('RETENTION_SAMPLE_INCOMPLETE');
      expect(res.body.missingEvidence[0]).toContain('current, stored retention sample');
      expect(batch.save).not.toHaveBeenCalled();
    });

    test('blocks market release of self-packed batches without a passed reconciliation for every formula packaging material', async () => {
      const batch = makeReleaseBatch();
      batch.packagingMode = 'self_packed';
      batch.bomSnapshot.ingredients.push({
        rawMaterialId: 'pack-1', itemType: 'packaging', qtyRequired: 1, stageName: 'Mixing'
      });
      batch.ingredientsConsumed.push({
        rawMaterialId: 'pack-1', rawMaterialEntryId: 'entry-pack-1', qtyConsumed: 10,
        qtyWasted: 0, batchNo: 'PACK-LOT-1', stageIndex: 0, dispensingNo: 'DSP-1'
      });
      BatchProduction.findById.mockResolvedValue(batch);
      ProductQualitySpecification.findById.mockReturnValue({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(approvedSpec) });
      LineClearance.find.mockReturnValue(withLimit({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(makeClearances()) }));
      mockVerifiedDispensingWithPackaging();
      mockRetentionSample();

      const res = await request(app).patch('/api/batch-productions/batch-release-1/release').set('x-test-user', 'qa-reviewer-1').send({});

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('PACKAGING_RECONCILIATION_INCOMPLETE');
      expect(res.body.missingEvidence.some(item => item.includes('reconciliation is missing'))).toBe(true);
      expect(batch.save).not.toHaveBeenCalled();
    });

    test('blocks release when formula material consumption is missing or short', async () => {
      const batch = makeReleaseBatch();
      batch.ingredientsConsumed = [];
      BatchProduction.findById.mockResolvedValue(batch);
      ProductQualitySpecification.findById.mockReturnValue({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(approvedSpec) });
      LineClearance.find.mockReturnValue(withLimit({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(makeClearances()) }));
      MaterialDispensing.find.mockReturnValue(withLimit({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue([]) }));
    DeviationCapa.find.mockReturnValue(withLimit({ lean: jest.fn().mockResolvedValue([]), session: jest.fn().mockReturnThis() }));
      const res = await request(app).patch('/api/batch-productions/batch-release-1/release').set('x-test-user', 'qa-reviewer-1').send({});
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('MATERIAL_GENEALOGY_INCOMPLETE');
      expect(res.body.missingEvidence.some(item => item.includes('below the pinned formula requirement'))).toBe(true);
      expect(batch.save).not.toHaveBeenCalled();
    });

    test('blocks release when consumed quantity differs from the verified dispensing record', async () => {
      const batch = makeReleaseBatch();
      batch.ingredientsConsumed[0].qtyConsumed = 11;
      BatchProduction.findById.mockResolvedValue(batch);
      ProductQualitySpecification.findById.mockReturnValue({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(approvedSpec) });
      LineClearance.find.mockReturnValue(withLimit({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(makeClearances()) }));
      mockVerifiedDispensing();

      const res = await request(app).patch('/api/batch-productions/batch-release-1/release').set('x-test-user', 'qa-reviewer-1').send({});

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('MATERIAL_GENEALOGY_INCOMPLETE');
      expect(res.body.missingEvidence.some(item => item.includes('does not reconcile with independently verified dispensing quantity'))).toBe(true);
      expect(batch.save).not.toHaveBeenCalled();
    });

    test('blocks release when consumed wastage differs from the verified dispensing record', async () => {
      const batch = makeReleaseBatch();
      batch.ingredientsConsumed[0].qtyWasted = 1;
      batch.ingredientsConsumed[0].wastageReason = 'Unmatched spillage note';
      BatchProduction.findById.mockResolvedValue(batch);
      ProductQualitySpecification.findById.mockReturnValue({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(approvedSpec) });
      LineClearance.find.mockReturnValue(withLimit({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(makeClearances()) }));
      mockVerifiedDispensing();

      const res = await request(app).patch('/api/batch-productions/batch-release-1/release').set('x-test-user', 'qa-reviewer-1').send({});

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('MATERIAL_GENEALOGY_INCOMPLETE');
      expect(res.body.missingEvidence.some(item => item.includes('does not reconcile with independently verified dispensing evidence'))).toBe(true);
      expect(batch.save).not.toHaveBeenCalled();
    });

    test('blocks release while material dispensing awaits independent verification', async () => {
      const batch = makeReleaseBatch();
      BatchProduction.findById.mockResolvedValue(batch);
      ProductQualitySpecification.findById.mockReturnValue({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(approvedSpec) });
      LineClearance.find.mockReturnValue(withLimit({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(makeClearances()) }));
      MaterialDispensing.find.mockReturnValue(withLimit({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue([{
        dispensingNo: 'DSP-1', status: 'pending_verification', dispensedBy: 'material-operator',
        verifiedBy: null, verifiedAt: null,
        items: [{ rawMaterialEntryId: 'entry-1', rawMaterialId: 'rm-1', qtyDispensed: 10 }]
      }]) }));
      const res = await request(app).patch('/api/batch-productions/batch-release-1/release').set('x-test-user', 'qa-reviewer-1').send({});
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('MATERIAL_GENEALOGY_INCOMPLETE');
      expect(res.body.missingEvidence.some(item => item.includes('not independently verified'))).toBe(true);
      expect(batch.save).not.toHaveBeenCalled();
    });

    test('rejects a QC test result without tester identity or timestamp', async () => {
      const batch = makeReleaseBatch();
      batch.qcTests[0].testedBy = null;
      batch.qcTests[0].testedByName = '';
      batch.qcTests[0].testedAt = null;
      BatchProduction.findById.mockResolvedValue(batch);
      ProductQualitySpecification.findById.mockReturnValue({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(approvedSpec) });

      const res = await request(app).patch('/api/batch-productions/batch-release-1/release').send({});

      expect(res.status).toBe(400);
      expect(res.body.tests).toEqual(['IDENTITY']);
      expect(batch.save).not.toHaveBeenCalled();
    });

    test('blocks market release when a verified dispensing record belongs to a different batch', async () => {
      const batch = makeReleaseBatch();
      BatchProduction.findById.mockResolvedValue(batch);
      ProductQualitySpecification.findById.mockReturnValue({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(approvedSpec) });
      LineClearance.find.mockReturnValue(withLimit({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(makeClearances()) }));
      mockRetentionSample();
      DeviationCapa.find.mockReturnValue(withLimit({ lean: jest.fn().mockResolvedValue([]), session: jest.fn().mockReturnThis() }));
      MaterialDispensing.find.mockReturnValue(withLimit({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue([{
        dispensingNo: 'DSP-1', batchNo: 'ANOTHER-BATCH', stageIndex: 0, stageName: 'Mixing',
        status: 'verified', dispensedBy: 'material-operator',
        verifiedBy: 'material-reviewer', verifiedAt: new Date(),
        items: [{ rawMaterialEntryId: 'entry-1', rawMaterialId: 'rm-1', lotNo: 'LOT-1', qtyDispensed: 10, qtyWasted: 0 }]
      }]) }));

      const res = await request(app).patch('/api/batch-productions/batch-release-1/release')
        .set('x-test-user', 'qa-reviewer-1').send({});

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('MATERIAL_GENEALOGY_INCOMPLETE');
      expect(res.body.missingEvidence.some(item => item.includes('invalid batch or manufacturing-stage reference'))).toBe(true);
      expect(batch.save).not.toHaveBeenCalled();
    });

    test('blocks market release when the same dispensing record identifier is repeated', async () => {
      const batch = makeReleaseBatch();
      BatchProduction.findById.mockResolvedValue(batch);
      ProductQualitySpecification.findById.mockReturnValue({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(approvedSpec) });
      LineClearance.find.mockReturnValue(withLimit({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(makeClearances()) }));
      mockRetentionSample();
      DeviationCapa.find.mockReturnValue(withLimit({ lean: jest.fn().mockResolvedValue([]), session: jest.fn().mockReturnThis() }));
      const record = {
        dispensingNo: 'DSP-DUPLICATE', batchNo: 'BATCH-RELEASE-1', stageIndex: 0, stageName: 'Mixing',
        status: 'verified', dispensedBy: 'material-operator',
        verifiedBy: 'material-reviewer', verifiedAt: new Date(),
        items: [{ rawMaterialEntryId: 'entry-1', rawMaterialId: 'rm-1', lotNo: 'LOT-1', qtyDispensed: 10, qtyWasted: 0 }]
      };
      MaterialDispensing.find.mockReturnValue(withLimit({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue([record, { ...record, _id: 'duplicate-record-id' }]) }));

      const res = await request(app).patch('/api/batch-productions/batch-release-1/release')
        .set('x-test-user', 'qa-reviewer-1').send({});

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('MATERIAL_GENEALOGY_INCOMPLETE');
      expect(res.body.missingEvidence.some(item => item.includes('Duplicate material dispensing record identifier'))).toBe(true);
      expect(batch.save).not.toHaveBeenCalled();
    });

    test('blocks market release when a batch consumption genealogy line is duplicated', async () => {
      const batch = makeReleaseBatch();
      batch.ingredientsConsumed.push({ ...batch.ingredientsConsumed[0] });
      BatchProduction.findById.mockResolvedValue(batch);
      ProductQualitySpecification.findById.mockReturnValue({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(approvedSpec) });
      LineClearance.find.mockReturnValue(withLimit({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(makeClearances()) }));
      mockVerifiedDispensing();
      mockRetentionSample();
      DeviationCapa.find.mockReturnValue(withLimit({ lean: jest.fn().mockResolvedValue([]), session: jest.fn().mockReturnThis() }));

      const res = await request(app).patch('/api/batch-productions/batch-release-1/release')
        .set('x-test-user', 'qa-reviewer-1').send({});

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('MATERIAL_GENEALOGY_INCOMPLETE');
      expect(res.body.missingEvidence.some(item => item.includes('Duplicate batch consumption genealogy line'))).toBe(true);
      expect(batch.save).not.toHaveBeenCalled();
    });

    test('blocks market release when one verified dispensing record repeats the same stock-lot line', async () => {
      const batch = makeReleaseBatch();
      BatchProduction.findById.mockResolvedValue(batch);
      ProductQualitySpecification.findById.mockReturnValue({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(approvedSpec) });
      LineClearance.find.mockReturnValue(withLimit({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue(makeClearances()) }));
      mockRetentionSample();
      DeviationCapa.find.mockReturnValue(withLimit({ lean: jest.fn().mockResolvedValue([]), session: jest.fn().mockReturnThis() }));
      MaterialDispensing.find.mockReturnValue(withLimit({ session: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue([{
        dispensingNo: 'DSP-1', batchNo: 'BATCH-RELEASE-1', stageIndex: 0, stageName: 'Mixing',
        status: 'verified', dispensedBy: 'material-operator',
        verifiedBy: 'material-reviewer', verifiedAt: new Date(),
        items: [
          { rawMaterialEntryId: 'entry-1', rawMaterialId: 'rm-1', lotNo: 'LOT-1', qtyDispensed: 10, qtyWasted: 0 },
          { rawMaterialEntryId: 'entry-1', rawMaterialId: 'rm-1', lotNo: 'LOT-1', qtyDispensed: 10, qtyWasted: 0 }
        ]
      }]) }));

      const res = await request(app).patch('/api/batch-productions/batch-release-1/release')
        .set('x-test-user', 'qa-reviewer-1').send({});

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('MATERIAL_GENEALOGY_INCOMPLETE');
      expect(res.body.missingEvidence.some(item => item.includes('duplicate stock-lot line'))).toBe(true);
      expect(batch.save).not.toHaveBeenCalled();
    });

  });

});

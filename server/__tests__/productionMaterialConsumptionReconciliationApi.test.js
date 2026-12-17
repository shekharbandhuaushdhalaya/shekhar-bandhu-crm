const request = require('supertest');
const { withLimit } = require('./helpers/mockQuery');
const express = require('express');
const BatchProduction = require('../models/BatchProduction');
const MaterialDispensing = require('../models/MaterialDispensing');
const RolePermission = require('../models/RolePermission');
const batchProductionRouter = require('../routes/manufacturing/batchProductions');

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  req.user = { id: 'test-user', role: 'admin', permissions: ['manufacturing:view'] };
  next();
});
app.use('/api/batch-productions', batchProductionRouter);

describe('Production material consumption reconciliation API', () => {
  beforeEach(() => {
    jest.spyOn(RolePermission, 'getEffectivePermissions').mockResolvedValue({ permissions: ['*'] });
  });

  afterEach(() => jest.restoreAllMocks());

  it('reconciles pinned formula, independently verified dispensing and actual consumption', async () => {
    const batch = {
      _id: 'batch-1',
      batchNo: 'B-1',
      status: 'completed',
      plannedQty: 100,
      packagingMode: 'packed_by_vendor',
      bomSnapshot: {
        formulationBasis: 100,
        ingredients: [{ rawMaterialId: 'rm-1', itemType: 'formulation', qtyRequiredForBatch: 5, stageName: 'Mix' }]
      },
      stages: [{ name: 'Mix' }],
      ingredientsConsumed: [{
        rawMaterialId: 'rm-1', rawMaterialEntryId: 'entry-1', qtyConsumed: 5,
        qtyWasted: 0, batchNo: 'LOT-1', stageIndex: 0, dispensingNo: 'DSP-1'
      }]
    };
    const dispensing = {
      _id: 'dispensing-1',
      batchId: 'batch-1',
      batchNo: 'B-1',
      stageIndex: 0,
      stageName: 'Mix',
      status: 'verified',
      dispensedBy: 'user-1',
      verifiedBy: 'user-2',
      verifiedAt: new Date('2026-12-03T10:00:00.000Z'),
      dispensingNo: 'DSP-1',
      items: [{
        rawMaterialId: 'rm-1', rawMaterialEntryId: 'entry-1', lotNo: 'LOT-1',
        qtyDispensed: 5, qtyWasted: 0, wastageReason: ''
      }]
    };
    const batchQuery = {
      sort: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([batch])
    };
    const batchFind = jest.spyOn(BatchProduction, 'find').mockReturnValue(withLimit(batchQuery));
    const dispensingFind = jest.spyOn(MaterialDispensing, 'find').mockReturnValue(withLimit({
      lean: jest.fn().mockResolvedValue([dispensing])
    }));

    const response = await request(app)
      .get('/api/batch-productions/reconciliation/material-consumption')
      .query({ from: '2026-12-01', to: '2026-12-04', limit: 50 });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      ok: true,
      checkedBatches: 1,
      reconciledBatches: 1,
      discrepancyBatches: 0,
      discrepancyCount: 0,
      truncated: false,
      discrepancies: []
    });
    expect(batchFind).toHaveBeenCalledWith({
      status: { $ne: 'draft' },
      startDate: { $gte: new Date('2026-12-01T00:00:00.000Z'), $lt: new Date('2026-12-05T00:00:00.000Z') }
    });
    expect(dispensingFind).toHaveBeenCalledWith({ batchId: { $in: ['batch-1'] } });
    expect(JSON.stringify(response.body)).not.toContain('rm-1');
  });

  it('reports aggregate issue codes for missing dispensing and consumption evidence', async () => {
    const batch = {
      _id: 'batch-2',
      batchNo: 'B-2',
      status: 'in_progress',
      plannedQty: 100,
      packagingMode: 'packed_by_vendor',
      bomSnapshot: {
        formulationBasis: 100,
        ingredients: [{ rawMaterialId: 'rm-2', itemType: 'formulation', qtyRequiredForBatch: 8, stageName: 'Mix' }]
      },
      stages: [{ name: 'Mix' }],
      ingredientsConsumed: []
    };
    jest.spyOn(BatchProduction, 'find').mockReturnValue(withLimit({
      sort: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([batch])
    }));
    jest.spyOn(MaterialDispensing, 'find').mockReturnValue(withLimit({ lean: jest.fn().mockResolvedValue([]) }));

    const response = await request(app).get('/api/batch-productions/reconciliation/material-consumption');

    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(false);
    expect(response.body.discrepancyBatches).toBe(1);
    expect(response.body.discrepancies[0]).toMatchObject({
      batchNo: 'B-2',
      issueCodes: expect.arrayContaining([
        'MISSING_VERIFIED_DISPENSING',
        'CONSUMPTION_GENEALOGY_MISSING',
        'FORMULA_CONSUMPTION_SHORTFALL'
      ])
    });
    expect(JSON.stringify(response.body)).not.toContain('rm-2');
  });

  it('returns planned-versus-actual quantities and flags over-consumption without exposing material identifiers', async () => {
    const batch = { _id: 'batch-3', batchNo: 'B-3', status: 'completed', plannedQty: 100,
      bomSnapshot: { formulationBasis: 100, ingredients: [{ rawMaterialId: 'rm-secret', itemType: 'formulation', qtyRequiredForBatch: 5, stageName: 'Mix' }] },
      stages: [{ name: 'Mix' }], ingredientsConsumed: [{ rawMaterialId: 'rm-secret', rawMaterialEntryId: 'entry-3', qtyConsumed: 6, qtyWasted: 0, batchNo: 'LOT-3', stageIndex: 0, dispensingNo: 'DSP-3' }] };
    const dispensing = { _id: 'dispensing-3', batchId: 'batch-3', batchNo: 'B-3', stageIndex: 0, stageName: 'Mix', status: 'verified', dispensedBy: 'user-1', verifiedBy: 'user-2', verifiedAt: new Date('2026-12-03T10:00:00.000Z'), dispensingNo: 'DSP-3',
      items: [{ rawMaterialId: 'rm-secret', rawMaterialEntryId: 'entry-3', lotNo: 'LOT-3', qtyDispensed: 6, qtyWasted: 0, wastageReason: '' }] };
    jest.spyOn(BatchProduction, 'find').mockReturnValue(withLimit({ sort: jest.fn().mockReturnThis(), limit: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue([batch]) }));
    jest.spyOn(MaterialDispensing, 'find').mockReturnValue(withLimit({ lean: jest.fn().mockResolvedValue([dispensing]) }));
    const response = await request(app).get('/api/batch-productions/reconciliation/material-consumption');
    expect(response.status).toBe(200);
    expect(response.body.consumptionVariances).toEqual([{ batchNo: 'B-3', lines: [{ ingredientIndex: 0, stageName: 'Mix', plannedQty: 5, actualQty: 6, varianceQty: 1, variancePercent: 20, status: 'over' }] }]);
    expect(response.body.varianceLineCount).toBe(1);
    expect(JSON.stringify(response.body)).not.toContain('rm-secret');
  });
  it('rejects invalid date ranges before querying batches', async () => {
    const batchFind = jest.spyOn(BatchProduction, 'find');
    const response = await request(app)
      .get('/api/batch-productions/reconciliation/material-consumption')
      .query({ from: '2026-02-30', to: '2026-03-01' });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVALID_DATE_RANGE');
    expect(batchFind).not.toHaveBeenCalled();
  });
});

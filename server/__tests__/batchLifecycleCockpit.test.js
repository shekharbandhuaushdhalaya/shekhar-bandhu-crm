const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => {
  // Suites stub only the pieces they need; alias the OR-helper so the
  // batch stage route registers without a dedicated stub.
  const mod = ({
  authorize: () => (req, res, next) => { req.user = { id: 'user-1', role: 'admin', firmRole: 'admin', firmId: 'firm-1' }; next(); },
  getRolePermissions: jest.fn().mockResolvedValue(['*'])
});
  mod.authorizeAny = mod.authorize;
  return mod;
});
jest.mock('../models/BatchProduction');
jest.mock('../models/ProductQualitySpecification');
jest.mock('../models/LineClearance');
jest.mock('../models/MaterialDispensing');
jest.mock('../models/RetentionSample');
jest.mock('../models/DeviationCapa');
jest.mock('../models/Recall');
jest.mock('../models/InventoryEntry');
jest.mock('../models/Challan');
jest.mock('../models/Dispatch');
jest.mock('../models/Invoice');

const BatchProduction = require('../models/BatchProduction');
const ProductQualitySpecification = require('../models/ProductQualitySpecification');
const LineClearance = require('../models/LineClearance');
const MaterialDispensing = require('../models/MaterialDispensing');
const RetentionSample = require('../models/RetentionSample');
const DeviationCapa = require('../models/DeviationCapa');
const Recall = require('../models/Recall');
const InventoryEntry = require('../models/InventoryEntry');
const Challan = require('../models/Challan');
const Dispatch = require('../models/Dispatch');
const Invoice = require('../models/Invoice');
const router = require('../routes/manufacturing/batchProductions');

function rows(value) {
  const query = {
    select: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(value)
  };
  return query;
}

describe('read-only batch lifecycle cockpit', () => {
  const batchId = '65a000000000000000000001';
  const app = express();
  app.use('/api/batch-productions', router);

  beforeEach(() => {
    jest.clearAllMocks();
    const batch = {
      _id: batchId,
      batchNo: 'AY-2026-COCKPIT',
      productId: { _id: '65a000000000000000000002', name: 'Test Ayurvedic Product', sku: 'AY-01' },
      status: 'completed',
      plannedQty: 100,
      actualYieldQty: 96,
      expiryDate: new Date('2027-12-31T00:00:00.000Z'),
      stages: [{ name: 'Mixing & Blending', status: 'completed' }],
      bomSnapshot: { ingredients: [] },
      ingredientsConsumed: [],
      ingredientsReserved: [],
      qcStatus: 'pending',
      qcTests: [],
      batchVerification: { issuedAt: new Date('2026-12-01T00:00:00.000Z') }
    };
    BatchProduction.findById.mockReturnValue({
      populate: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(batch) })
    });
    ProductQualitySpecification.findById.mockReturnValue({ lean: jest.fn().mockResolvedValue(null) });
    LineClearance.find.mockReturnValue(rows([]));
    MaterialDispensing.find.mockReturnValue(rows([]));
    RetentionSample.find.mockReturnValue(rows([]));
    DeviationCapa.find.mockReturnValue(rows([]));
    Recall.find.mockReturnValue(rows([]));
    InventoryEntry.find.mockReturnValue(rows([]));
    Challan.find.mockReturnValue(rows([]));
    Dispatch.find.mockReturnValue(rows([]));
    Invoice.find.mockReturnValue(rows([]));
  });

  test('returns connected lifecycle evidence and explicit blockers without authorising release', async () => {
    const response = await request(app).get(`/api/batch-productions/${batchId}/cockpit`);

    expect(response.status).toBe(200);
    expect(response.body.batch.batchNo).toBe('AY-2026-COCKPIT');
    expect(response.body.lifecycle.bmr.approved).toBe(false);
    expect(response.body.lifecycle.qr.issued).toBe(true);
    expect(response.body.releaseReadiness.assessment).toBe('EVIDENCE_SNAPSHOT_ONLY');
    expect(response.body.releaseReadiness.blockers).toEqual(expect.arrayContaining([
      'PRE_EXECUTION_BMR_APPROVAL_MISSING',
      'APPROVED_PRODUCT_SPECIFICATION_MISSING',
      'INDEPENDENT_QA_DISPOSITION_MISSING',
      'LINE_CLEARANCE_INCOMPLETE',
      'RETENTION_SAMPLE_EVIDENCE_MISSING',
      'MATERIAL_DISPENSING_VERIFICATION_INCOMPLETE'
    ]));
    expect(response.body.releaseReadiness.authoritativeDecision).toMatch(/does not authorise release/i);
    expect(BatchProduction.findById).toHaveBeenCalledWith(batchId);
    expect(Recall.find).toHaveBeenCalledWith({ $or: [{ batchId }, { batchNo: 'AY-2026-COCKPIT' }] });
    expect(Dispatch.find).toHaveBeenCalledWith({ 'items.batchNo': 'AY-2026-COCKPIT' });
    expect(Invoice.find).toHaveBeenCalledWith({ type: 'sale', isFinalized: true, 'items.batchNo': 'AY-2026-COCKPIT' });
  });

  test('rejects malformed IDs before querying batch records', async () => {
    const response = await request(app).get('/api/batch-productions/not-an-object-id/cockpit');
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVALID_BATCH_ID');
    expect(BatchProduction.findById).not.toHaveBeenCalled();
  });

  test('returns 404 for a batch outside the current tenant scope', async () => {
    BatchProduction.findById.mockReturnValue({
      populate: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) })
    });
    const response = await request(app).get(`/api/batch-productions/${batchId}/cockpit`);
    expect(response.status).toBe(404);
  });
});

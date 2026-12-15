const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const BatchProduction = require('../models/BatchProduction');
const RawMaterial = require('../models/RawMaterial');
const labelReconciliation = require('../routes/manufacturing/batchProductions/labelReconciliation');
const batchQr = require('../routes/manufacturing/batchProductions/batchQr');

jest.mock('../middleware/authorize', () => {
  const mod = { authorize: () => (_req, _res, next) => next() };
  mod.authorizeAny = mod.authorize;
  return mod;
});

describe('packaging reconciliation and batch QR revocation', () => {
  jest.setTimeout(30000);

  let mongoServer;
  let app;
  let batch;
  let packagingId;

  const operator = { id: new mongoose.Types.ObjectId().toString(), name: 'Packaging Operator' };

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());

    app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.user = req.headers['x-test-verifier'] ? { id: new mongoose.Types.ObjectId().toString(), name: 'Independent Verifier' } : operator;
      next();
    });
    app.use('/api/batch-productions', labelReconciliation);
    app.use('/api/batch-productions', batchQr);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  beforeEach(async () => {
    await BatchProduction.deleteMany({});
    await RawMaterial.deleteMany({});

    const [packaging, other] = await RawMaterial.create([
      { name: 'Carton 10x10', sku: 'RM-CARTON-10', unit: 'pcs' },
      { name: 'Bottle 100ml', sku: 'RM-BOTTLE-100', unit: 'pcs' },
    ]);
    packagingId = String(packaging._id);

    batch = await BatchProduction.create({
      batchNo: 'B-001',
      productId: new mongoose.Types.ObjectId(),
      manufacturingUnitId: new mongoose.Types.ObjectId(),
      plannedQty: 100,
      status: 'in_progress',
      bomSnapshot: {
        ingredients: [
          { rawMaterialId: packaging._id, itemType: 'packaging', qty: 100 },
          { rawMaterialId: other._id, itemType: 'packaging', qty: 100 },
        ],
      },
      ingredientsConsumed: [
        { rawMaterialId: packaging._id, rawMaterialEntryId: new mongoose.Types.ObjectId(), batchNo: 'B-001', qtyConsumed: 100, dispensingNo: 'DISP-1' },
        { rawMaterialId: other._id, rawMaterialEntryId: new mongoose.Types.ObjectId(), batchNo: 'B-001', qtyConsumed: 100, dispensingNo: 'DISP-2' },
      ],
    });
  });

  const submit = (body) => request(app)
    .post(`/api/batch-productions/${batch._id}/label-reconciliation`)
    .send(body);

  test('records the reconciliation and computes the discrepancy from issued quantity', async () => {
    const response = await submit({ items: [{ rawMaterialId: packagingId, qtyUsed: 96, qtyDamaged: 2, qtyReturnedToStore: 1 }] });

    expect(response.status).toBe(201);
    const [record] = response.body.reconciledItems;
    expect(record.qtyIssued).toBe(100);
    expect(record.unaccountedQty).toBe(1);
    expect(record.discrepancyPct).toBe(1);
    expect(record.discrepancyFlagged).toBe(true);
    expect(record.auditStatus).toBe('pending');
    expect(record.reconciledByName).toBe('Packaging Operator');
  });

  test('refuses a material that is not in the pinned formula', async () => {
    const response = await submit({ items: [{ rawMaterialId: new mongoose.Types.ObjectId().toString(), qtyUsed: 1 }] });

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/pinned batch formula/);
  });

  test('refuses accounted quantity above what was dispensed', async () => {
    const response = await submit({ items: [{ rawMaterialId: packagingId, qtyUsed: 101 }] });

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/cannot exceed/);
  });

  test('refuses a second record for the same material', async () => {
    await submit({ items: [{ rawMaterialId: packagingId, qtyUsed: 100 }] });
    const response = await submit({ items: [{ rawMaterialId: packagingId, qtyUsed: 100 }] });

    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/already has a reconciliation record/);
  });

  test('the operator cannot verify their own reconciliation, a second user can', async () => {
    const created = await submit({ items: [{ rawMaterialId: packagingId, qtyUsed: 100 }] });
    const itemId = created.body.reconciledItems[0]._id;

    const self = await request(app)
      .patch(`/api/batch-productions/${batch._id}/label-reconciliation/${itemId}/verify`)
      .send({});
    expect(self.status).toBe(409);
    expect(self.body.error).toMatch(/cannot independently verify/);

    const independent = await request(app)
      .patch(`/api/batch-productions/${batch._id}/label-reconciliation/${itemId}/verify`)
      .set('x-test-verifier', 'yes')
      .send({});
    expect(independent.status).toBe(200);
    expect(independent.body.auditStatus).toBe('passed');
  });

  test('a discrepancy without an investigation note is refused at verification', async () => {
    const created = await submit({ items: [{ rawMaterialId: packagingId, qtyUsed: 90 }] });
    const itemId = created.body.reconciledItems[0]._id;

    const response = await request(app)
      .patch(`/api/batch-productions/${batch._id}/label-reconciliation/${itemId}/verify`)
      .set('x-test-verifier', 'yes')
      .send({});

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/investigation note/);
  });

  test('revoking a QR that was never issued reports the domain code', async () => {
    const response = await request(app)
      .patch(`/api/batch-productions/${batch._id}/batch-qr/revoke`)
      .send({ reason: 'Quality decision after market complaint' });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('BATCH_QR_NOT_ISSUED');
  });

  test('a revocation reason shorter than ten characters is refused', async () => {
    const response = await request(app)
      .patch(`/api/batch-productions/${batch._id}/batch-qr/revoke`)
      .send({ reason: 'short' });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('BATCH_QR_REVOCATION_REASON_REQUIRED');
  });

  test('an issued QR is revoked once and cannot be revoked twice', async () => {
    await BatchProduction.updateOne(
      { _id: batch._id },
      { $set: { 'batchVerification.tokenHash': 'hash-1', 'batchVerification.revokedAt': null } }
    );

    const first = await request(app)
      .patch(`/api/batch-productions/${batch._id}/batch-qr/revoke`)
      .send({ reason: 'Quality decision after market complaint' });
    expect(first.status).toBe(200);
    expect(first.body.success).toBe(true);

    const second = await request(app)
      .patch(`/api/batch-productions/${batch._id}/batch-qr/revoke`)
      .send({ reason: 'Quality decision after market complaint' });
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('BATCH_QR_ALREADY_REVOKED');
  });
});

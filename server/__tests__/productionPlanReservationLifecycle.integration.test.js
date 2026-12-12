process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-production-plan-lifecycle-secret-123456';

const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => {
  // Suites stub only the pieces they need; alias the OR-helper so the
  // batch stage route registers without a dedicated stub.
  const mod = ({
  authorize: () => (req, res, next) => next()
});
  mod.authorizeAny = mod.authorize;
  return mod;
});

const Firm = require('../models/Firm');
const ManufacturingUnit = require('../models/ManufacturingUnit');
const Warehouse = require('../models/Warehouse');
const Product = require('../models/Product');
const RawMaterial = require('../models/RawMaterial');
const BillOfMaterials = require('../models/BillOfMaterials');
const RawMaterialEntry = require('../models/RawMaterialEntry');
const ProductionPlan = require('../models/ProductionPlan');
const BatchProduction = require('../models/BatchProduction');
const RawMaterialLedger = require('../models/RawMaterialLedger');
const { runWithTenant } = require('../utils/tenantContext');
const productionPlansRouter = require('../routes/manufacturing/productionPlans');
const batchProductionsRouter = require('../routes/manufacturing/batchProductions');
const materialDispensingRouter = require('../routes/manufacturing/materialDispensing');

let replSet;

describe('Production plan reservation lifecycle transaction integration', () => {
  let app;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    await mongoose.connect(replSet.getUri());
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = {
        id: req.headers['x-user-id'],
        name: req.headers['x-user-name'] || 'Lifecycle Test User'
      };
      next();
    });
    app.use('/api/production-plans', productionPlansRouter);
    app.use('/api/batch-productions', batchProductionsRouter);
    app.use('/api/batch-productions', materialDispensingRouter);
  }, 90000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (replSet) await replSet.stop();
  });

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
  });

  it('rejects multi-size yields that the production-plan snapshot cannot preserve', async () => {
    const response = await request(app)
      .post('/api/production-plans')
      .send({
        title: 'Reject unpinned yield variants',
        manufacturingUnitId: new mongoose.Types.ObjectId().toString(),
        manufacturingUnitName: 'Lifecycle Integration Unit',
        plannedBatches: [{
          productId: new mongoose.Types.ObjectId().toString(),
          productName: 'Multi-size Product',
          plannedQty: 120,
          plannedYields: [
            { productId: new mongoose.Types.ObjectId().toString(), plannedQty: 100, size: '500 ml' },
            { productId: new mongoose.Types.ObjectId().toString(), plannedQty: 20, size: '1 L' }
          ]
        }]
      });

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/cannot include plannedYields/);
  });

  it('does not approve a production plan using raw-material stock with unknown expiry', async () => {
    const firm = await Firm.create({ name: 'Unknown Expiry Plan Firm', active: true });
    const makerId = new mongoose.Types.ObjectId();
    const approverId = new mongoose.Types.ObjectId();
    const seeded = await runWithTenant({ firmId: firm._id }, async () => {
      const unit = await ManufacturingUnit.create({ name: 'Unknown Expiry Unit', code: 'MFG-UNKNOWN-EXPIRY' });
      const warehouse = await Warehouse.create({ name: 'Unknown Expiry Store', type: 'manufacturing', manufacturingUnitId: unit._id });
      const product = await Product.create({ name: 'Unknown Expiry Product', sku: 'PROD-UNKNOWN-EXPIRY', size: '1 kg' });
      const material = await RawMaterial.create({ name: 'Unknown Expiry Herb', sku: 'RM-UNKNOWN-EXPIRY', unit: 'kg', category: 'Herb', materialType: 'raw_material' });
      const entry = await RawMaterialEntry.create({
        rawMaterialId: material._id, batchNo: 'UNKNOWN-EXPIRY-LOT', qty: 100, reservedQty: 0,
        issuedQty: 0, warehouseId: warehouse._id, warehouseName: warehouse.name, qcStatus: 'approved'
      });
      await BillOfMaterials.create({
        productId: product._id, recipeName: 'Unknown expiry formula', isDefault: true,
        formulationBasis: 100, formulationBasisUnit: 'kg',
        ingredients: [{ rawMaterialId: material._id, qtyRequired: 10, itemType: 'formulation', stageName: 'Mixing' }],
        stages: [{ name: 'Mixing', targetDurationHours: 2 }]
      });
      const planResponse = await request(app).post('/api/production-plans')
        .set('x-user-id', makerId.toString()).set('x-user-name', 'Plan Maker')
        .send({
          title: 'Unknown expiry plan', manufacturingUnitId: unit._id.toString(),
          manufacturingUnitName: unit.name, startDate: '2026-12-01T00:00:00.000Z',
          endDate: '2026-12-15T00:00:00.000Z',
          plannedBatches: [{ productId: product._id.toString(), productName: product.name, plannedQty: 100 }]
        });
      expect(planResponse.status).toBe(201);
      expect(planResponse.body.rawMaterialSufficiencyStatus).toBe('shortage_detected');
      return { plan: planResponse.body, entry };
    });
    const approval = await runWithTenant({ firmId: firm._id }, () => request(app)
      .patch('/api/production-plans/' + seeded.plan._id + '/status')
      .set('x-user-id', approverId.toString()).set('x-user-name', 'Independent Approver')
      .send({ status: 'approved' }));
    expect(approval.status).toBe(409);
    expect(approval.body.code).toBe('PLAN_MATERIALS_NOT_SUFFICIENT');
    const state = await runWithTenant({ firmId: firm._id }, async () => ({
      entry: await RawMaterialEntry.findById(seeded.entry._id).lean(),
      plan: await ProductionPlan.findById(seeded.plan._id).lean()
    }));
    expect(state.entry.reservedQty).toBe(0);
    expect(state.plan.status).toBe('draft');
    expect(state.plan.materialReservations).toHaveLength(0);
  });

  it('approves, transfers, dispenses and cancels a planned batch without double reservation or leaked stock', async () => {
    const firm = await Firm.create({ name: 'Production Plan Lifecycle Integration Firm', active: true });
    const makerId = new mongoose.Types.ObjectId();
    const approverId = new mongoose.Types.ObjectId();
    const operatorId = new mongoose.Types.ObjectId();
    const reviewerId = new mongoose.Types.ObjectId();

    const seeded = await runWithTenant({ firmId: firm._id }, async () => {
      const manufacturingUnit = await ManufacturingUnit.create({
        name: 'Lifecycle Integration Unit',
        code: 'MFG-PLAN-LIFECYCLE-INT'
      });
      const warehouse = await Warehouse.create({
        name: 'Lifecycle Integration Manufacturing Store',
        type: 'manufacturing',
        manufacturingUnitId: manufacturingUnit._id
      });
      const product = await Product.create({
        name: 'Lifecycle Integration Product',
        sku: 'PROD-PLAN-LIFECYCLE-INT',
        size: '1 kg'
      });
      const material = await RawMaterial.create({
        name: 'Lifecycle Integration Herb',
        sku: 'RM-PLAN-LIFECYCLE-INT',
        unit: 'kg',
        category: 'Herb',
        materialType: 'raw_material'
      });
      const entry = await RawMaterialEntry.create({
        rawMaterialId: material._id,
        batchNo: 'PLAN-LIFECYCLE-LOT-01',
        qty: 100,
        reservedQty: 0,
        issuedQty: 0,
        purchaseRate: 2,
        warehouseId: warehouse._id,
        warehouseName: warehouse.name,
        qcStatus: 'approved',
        expiryDate: new Date('2027-12-31T00:00:00.000Z')
      });
      await BillOfMaterials.create({
        productId: product._id,
        recipeName: 'Pinned lifecycle formula',
        isDefault: true,
        formulationBasis: 100,
        formulationBasisUnit: 'kg',
        ingredients: [{
          rawMaterialId: material._id,
          qtyRequired: 10,
          itemType: 'formulation',
          stageName: 'Mixing'
        }],
        stages: [{ name: 'Mixing', targetDurationHours: 2 }]
      });
      const planResponse = await request(app)
        .post('/api/production-plans')
        .set('x-user-id', makerId.toString())
        .set('x-user-name', 'Production Planner')
        .send({
          title: 'Reservation handoff integration plan',
          manufacturingUnitId: manufacturingUnit._id.toString(),
          manufacturingUnitName: manufacturingUnit.name,
          startDate: '2026-11-30T00:00:00.000Z',
          endDate: '2026-12-07T00:00:00.000Z',
          plannedBatches: [{
            productId: product._id.toString(),
            productName: product.name,
            plannedQty: 100
          }]
        });
      expect(planResponse.status).toBe(201);
      const plan = planResponse.body;
      expect(plan.plannedBatches[0].bomSnapshot.formulationOutputQty).toBe(100);
      expect(plan.plannedBatches[0].bomSnapshot.formulationOutputUnit).toBe('kg');
      return { manufacturingUnit, warehouse, product, material, entry, plan };
    });

    const approved = await runWithTenant({ firmId: firm._id }, async () => await request(app)
        .patch('/api/production-plans/' + seeded.plan._id + '/status')
        .set('x-user-id', approverId.toString())
        .set('x-user-name', 'Independent Plan Approver')
        .send({ status: 'approved' })
    );
    expect(approved.status).toBe(200);
    const afterApproval = await runWithTenant({ firmId: firm._id }, async () => ({
      entry: await RawMaterialEntry.findById(seeded.entry._id).lean(),
      plan: await ProductionPlan.findById(seeded.plan._id).lean()
    }));
    expect(afterApproval.entry.reservedQty).toBe(10);
    expect(afterApproval.plan.materialReservations).toHaveLength(1);
    expect(afterApproval.plan.status).toBe('approved');

    const created = await runWithTenant({ firmId: firm._id }, async () => await request(app)
        .post('/api/batch-productions')
        .set('x-user-id', operatorId.toString())
        .set('x-user-name', 'Batch Creator')
        .send({
          batchNo: 'PLAN-LIFECYCLE-BATCH-01',
          productId: seeded.product._id.toString(),
          plannedQty: 100,
          manufacturingUnitId: seeded.manufacturingUnit._id.toString(),
          productionPlanId: seeded.plan._id.toString(),
          plannedBatchIndex: 0
        })
    );
    expect(created.status).toBe(201);
    const batchId = created.body._id;
    const afterHandoff = await runWithTenant({ firmId: firm._id }, async () => ({
      entry: await RawMaterialEntry.findById(seeded.entry._id).lean(),
      plan: await ProductionPlan.findById(seeded.plan._id).lean(),
      batch: await BatchProduction.findById(batchId).lean()
    }));
    expect(afterHandoff.entry.reservedQty).toBe(10);
    expect(afterHandoff.plan.materialReservations).toHaveLength(0);
    expect(afterHandoff.plan.status).toBe('in_production');
    expect(afterHandoff.plan.batchIds.map(String)).toContain(String(batchId));
    expect(afterHandoff.batch.ingredientsReserved).toHaveLength(1);
    expect(afterHandoff.batch.ingredientsReserved[0].qtyReserved).toBe(10);
    expect(String(afterHandoff.batch.productionPlanId)).toBe(String(seeded.plan._id));
    expect(afterHandoff.batch.plannedBatchIndex).toBe(0);

    const prematurePlanCompletion = await runWithTenant({ firmId: firm._id }, async () => await request(app)
        .patch('/api/production-plans/' + seeded.plan._id + '/status')
        .set('x-user-id', approverId.toString())
        .set('x-user-name', 'Independent Plan Approver')
        .send({ status: 'completed' })
    );
    expect(prematurePlanCompletion.status).toBe(409);
    expect(prematurePlanCompletion.body.code).toBe('PLAN_BATCHES_NOT_COMPLETED');
    expect((await runWithTenant({ firmId: firm._id }, () => ProductionPlan.findById(seeded.plan._id).lean())).status).toBe('in_production');

    const prematurePlanCancel = await runWithTenant({ firmId: firm._id }, async () => await request(app)
        .patch('/api/production-plans/' + seeded.plan._id + '/status')
        .set('x-user-id', approverId.toString())
        .set('x-user-name', 'Independent Plan Approver')
        .send({ status: 'cancelled' })
    );
    expect(prematurePlanCancel.status).toBe(409);
    expect((await runWithTenant({ firmId: firm._id }, () => RawMaterialEntry.findById(seeded.entry._id).lean())).reservedQty).toBe(10);

    await runWithTenant({ firmId: firm._id }, async () => {
      await BatchProduction.updateOne(
        { _id: batchId },
        { $set: { status: 'in_progress', 'stages.0.status': 'in_progress' } }
      );
    });

    const dispensing = await runWithTenant({ firmId: firm._id }, async () => await request(app)
        .post('/api/batch-productions/' + batchId + '/dispensings')
        .set('x-user-id', operatorId.toString())
        .set('x-user-name', 'Dispensing Operator')
        .send({
          stageIndex: 0,
          items: [{
            rawMaterialId: seeded.material._id.toString(),
            rawMaterialEntryId: seeded.entry._id.toString(),
            qtyDispensed: 4
          }]
        })
    );
    expect(dispensing.status).toBe(201);

    const verified = await runWithTenant({ firmId: firm._id }, async () => await request(app)
        .patch('/api/batch-productions/' + batchId + '/dispensings/' + dispensing.body._id + '/verify')
        .set('x-user-id', reviewerId.toString())
        .set('x-user-name', 'Independent Dispensing Reviewer')
        .send({ notes: 'Integration verification' })
    );
    expect(verified.status).toBe(200);

    const afterDispensing = await runWithTenant({ firmId: firm._id }, () =>
      RawMaterialEntry.findById(seeded.entry._id).lean()
    );
    expect(afterDispensing.qty).toBe(96);
    expect(afterDispensing.reservedQty).toBe(6);
    expect(afterDispensing.issuedQty).toBe(4);

    const cancelled = await runWithTenant({ firmId: firm._id }, async () => await request(app)
        .patch('/api/batch-productions/' + batchId + '/cancel')
        .set('x-user-id', approverId.toString())
        .set('x-user-name', 'Cancellation Approver')
        .set('Idempotency-Key', 'plan-lifecycle-cancel-01')
        .send({ reason: 'Verify reservation release lifecycle' })
    );
    expect(cancelled.status).toBe(200);
    const finalState = await runWithTenant({ firmId: firm._id }, async () => ({
      entry: await RawMaterialEntry.findById(seeded.entry._id).lean(),
      batch: await BatchProduction.findById(batchId).lean(),
      ledger: await RawMaterialLedger.find({ rawMaterialId: seeded.material._id }).lean()
    }));
    expect(finalState.entry.qty).toBe(100);
    expect(finalState.entry.reservedQty).toBe(0);
    expect(finalState.entry.issuedQty).toBe(0);
    expect(finalState.batch.status).toBe('cancelled');
    expect(finalState.batch.ingredientsReserved).toHaveLength(0);
    expect(finalState.ledger.map(item => item.type).sort()).toEqual(['IN', 'OUT']);

    const cancelledPlan = await runWithTenant({ firmId: firm._id }, async () => await request(app)
        .patch('/api/production-plans/' + seeded.plan._id + '/status')
        .set('x-user-id', approverId.toString())
        .set('x-user-name', 'Independent Plan Approver')
        .send({ status: 'cancelled' })
    );
    expect(cancelledPlan.status).toBe(200);
    expect(cancelledPlan.body.status).toBe('cancelled');
    const finalPlan = await runWithTenant({ firmId: firm._id }, () =>
      ProductionPlan.findById(seeded.plan._id).lean()
    );
    expect(finalPlan.materialReservations).toHaveLength(0);
    expect(finalPlan.status).toBe('cancelled');
  });
});

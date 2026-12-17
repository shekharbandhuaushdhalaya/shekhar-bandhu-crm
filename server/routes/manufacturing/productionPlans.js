const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const mongoose = require('mongoose');
const ProductionPlan = require('../../models/ProductionPlan');
const BatchProduction = require('../../models/BatchProduction');
const BillOfMaterials = require('../../models/BillOfMaterials');
const RawMaterialEntry = require('../../models/RawMaterialEntry');
const { resolveManufacturingWarehouse } = require('../../services/manufacturingWarehouseService');
const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const RawMaterial = require('../../models/RawMaterial');
const Product = require('../../models/Product');
const { calculateFormulationOutput, calculateBatchIngredientRequirement } = require('../../utils/productionFormula');
const { getPlannedBatchIngredientRequirements } = require('../../services/productionPlanReservationService');
const { loadProductionPlanReadData } = require('../../services/productionPlanReadService');
const { loadProductionPlanApprovalReadData } = require('../../services/productionPlanApprovalReadService');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { sendInternalError } = require('../../utils/sendInternalError');
const { BusinessError, respondWithError, safeMessage } = require('../../utils/httpErrors');

const planSchemas = {
  create: z.object({
    title: z.string().optional(),
    manufacturingUnitId: z.string().optional(),
    manufacturingUnitName: z.string().optional(),
    startDate: z.union([z.string(), z.number()]).optional(),
    endDate: z.union([z.string(), z.number()]).optional(),
    plannedBatches: z.array(z.unknown()).optional(),
    notes: z.string().optional(),
  }).passthrough(),
  status: z.object({
    status: z.string().optional(),
  }).passthrough().default({}),
};

const router = express.Router();

// GET /api/production-plans — List production plans
router.get('/', authorize('manufacturing:view'), async (req, res) => {
  try {
    const allowedKeys = new Set(['manufacturingUnitId', 'status', 'page', 'limit']);
    const unsupportedKey = Object.keys(req.query).find(key => !allowedKeys.has(key));
    if (unsupportedKey) return res.status(400).json({ error: `Unsupported production-plan filter: ${unsupportedKey}`, code: 'INVALID_PRODUCTION_PLAN_FILTER' });
    const { manufacturingUnitId, status } = req.query;
    const filter = {};
    if (manufacturingUnitId !== undefined) {
      if (typeof manufacturingUnitId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(manufacturingUnitId) || !mongoose.Types.ObjectId.isValid(manufacturingUnitId)) {
        return res.status(400).json({ error: 'Invalid manufacturingUnitId filter', code: 'INVALID_PRODUCTION_PLAN_UNIT' });
      }
      filter.manufacturingUnitId = manufacturingUnitId;
    }
    if (status !== undefined) {
      if (typeof status !== 'string' || !['draft', 'approved', 'in_production', 'completed', 'cancelled'].includes(status)) {
        return res.status(400).json({ error: 'Invalid production-plan status filter', code: 'INVALID_PRODUCTION_PLAN_STATUS' });
      }
      filter.status = status;
    }
    const paginated = req.query.page !== undefined || req.query.limit !== undefined;
    let page = 1, limit = 50;
    if (paginated) {
      const pageValue = req.query.page === undefined ? '1' : req.query.page;
      const limitValue = req.query.limit === undefined ? '50' : req.query.limit;
      if (typeof pageValue !== 'string' || !/^[1-9]\d*$/.test(pageValue) ||
          typeof limitValue !== 'string' || !/^[1-9]\d*$/.test(limitValue) ||
          !Number.isSafeInteger(Number(pageValue)) || !Number.isSafeInteger(Number(limitValue)) || Number(limitValue) > 100) {
        return res.status(400).json({ error: 'page and limit must be positive integers; limit cannot exceed 100', code: 'INVALID_PRODUCTION_PLAN_PAGINATION' });
      }
      page = Number(pageValue);
      limit = Number(limitValue);
    }
    let query = ProductionPlan.find(filter).sort({ startDate: 1 });
    if (!paginated) return res.json(await query.lean());
    const [items, total] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit).lean(),
      ProductionPlan.countDocuments(filter)
    ]);
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/production-plans — Create new production plan & run aggregate raw material sufficiency check
router.post('/', authorize('manufacturing:create'), idempotency, validate(planSchemas.create), async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const { title, manufacturingUnitId, manufacturingUnitName, startDate, endDate, plannedBatches, notes } = body;
    if (typeof title !== 'string' || !title.trim() || title.trim().length > 160 ||
        typeof manufacturingUnitName !== 'string' || !manufacturingUnitName.trim() || manufacturingUnitName.trim().length > 120 ||
        typeof manufacturingUnitId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(manufacturingUnitId) || !mongoose.Types.ObjectId.isValid(manufacturingUnitId) ||
        !Array.isArray(plannedBatches) || plannedBatches.length === 0 || plannedBatches.length > 100) {
      return res.status(400).json({ error: 'A valid title, manufacturing unit, and 1–100 planned batches are required', code: 'INVALID_PRODUCTION_PLAN_INPUT' });
    }
    if (notes !== undefined && (typeof notes !== 'string' || notes.length > 2000)) {
      return res.status(400).json({ error: 'Production-plan notes must not exceed 2000 characters', code: 'INVALID_PRODUCTION_PLAN_NOTES' });
    }

    const parsedStartDate = new Date(startDate || Date.now());
    const parsedEndDate = new Date(endDate || Date.now() + 7 * 24 * 60 * 60 * 1000);
    if (Number.isNaN(parsedStartDate.getTime()) || Number.isNaN(parsedEndDate.getTime())) {
      return res.status(400).json({ error: 'startDate and endDate must be valid dates' });
    }
    if (parsedEndDate < parsedStartDate) {
      return res.status(400).json({ error: 'endDate cannot be earlier than startDate' });
    }
    const allowedBatchKeys = new Set(['productId', 'productName', 'plannedQty', 'plannedYields', 'targetBatchNo', 'estimatedDays']);
    for (const [index, batch] of plannedBatches.entries()) {
      if (!batch || typeof batch !== 'object' || Array.isArray(batch) || Object.keys(batch).some(key => !allowedBatchKeys.has(key))) {
        return res.status(400).json({ error: `plannedBatches[${index}] contains an unsupported field or invalid row`, code: 'INVALID_PRODUCTION_PLAN_BATCH' });
      }
      const quantity = Number(batch.plannedQty);
      if (typeof batch.productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(batch.productId) || !mongoose.Types.ObjectId.isValid(batch.productId) ||
          !Number.isFinite(quantity) || !Number.isInteger(quantity) || quantity < 1) {
        return res.status(400).json({ error: `plannedBatches[${index}] must include a valid productId and plannedQty of at least 1`, code: 'INVALID_PRODUCTION_PLAN_BATCH' });
      }
      if (batch.productName !== undefined && (typeof batch.productName !== 'string' || !batch.productName.trim() || batch.productName.trim().length > 160)) {
        return res.status(400).json({ error: `plannedBatches[${index}].productName must be 1–160 characters`, code: 'INVALID_PRODUCTION_PLAN_BATCH' });
      }
      if (batch.targetBatchNo !== undefined && (typeof batch.targetBatchNo !== 'string' || batch.targetBatchNo.length > 100)) {
        return res.status(400).json({ error: `plannedBatches[${index}].targetBatchNo must not exceed 100 characters`, code: 'INVALID_PRODUCTION_PLAN_BATCH' });
      }
      if (batch.estimatedDays !== undefined && (!Number.isInteger(Number(batch.estimatedDays)) || Number(batch.estimatedDays) < 1 || Number(batch.estimatedDays) > 365)) {
        return res.status(400).json({ error: `plannedBatches[${index}].estimatedDays must be an integer from 1 to 365`, code: 'INVALID_PRODUCTION_PLAN_BATCH' });
      }
      // ProductionPlan stores one pinned product quantity and formula snapshot per batch.
      // Reject yield variants rather than silently dropping them and reserving the wrong formula quantity.
      if (batch.plannedYields !== undefined && batch.plannedYields !== null) {
        return res.status(400).json({
          error: `plannedBatches[${index}] cannot include plannedYields; production-plan batches must use one pinned product size and quantity`
        });
      }
    }

    const fy = `${new Date().getFullYear() % 100}-${(new Date().getFullYear() + 1) % 100}`;
    const planNo = await generateAtomicDocumentNumber(`productionPlan_${fy}`, `PLN/${fy}/`, 5);
    const manufacturingWarehouse = await resolveManufacturingWarehouse(manufacturingUnitId);

    // Resolve all read-only recipe, product, material and stock data in bounded bulk queries.
    // This preserves the existing per-product recipe preference and stock eligibility filters.
    const productIds = [...new Set(plannedBatches.map(batch => String(batch.productId).toLowerCase()))];
    const readData = await loadProductionPlanReadData({
      productIds,
      warehouseId: manufacturingWarehouse._id,
      models: { BillOfMaterials, Product, RawMaterial, RawMaterialEntry }
    });

    // Aggregate total raw material requirements across all planned batches.
    const rawMaterialNeeds = new Map(); // rawMaterialId -> totalNeeded
    const pinnedBatches = [];

    for (const pb of plannedBatches) {
      const productId = String(pb.productId).toLowerCase();
      const bom = readData.bomByProductId.get(productId);
      if (!bom) {
        return res.status(400).json({ error: `No active recipe found for planned product ${pb.productName || pb.productId}` });
      }
      if (!Array.isArray(bom.ingredients) || bom.ingredients.length === 0) {
        return res.status(400).json({ error: `Active recipe for ${pb.productName || pb.productId} has no ingredients` });
      }
      const basis = Number(bom.formulationBasis) || 100;
      if (!Number.isFinite(basis) || basis <= 0) return res.status(400).json({ error: 'Active recipe has an invalid formulation basis' });
      const product = readData.productsById.get(productId);
      if (!product) return res.status(400).json({ error: `Planned product was not found: ${pb.productName || pb.productId}` });
      let formulationOutput;
      try {
        formulationOutput = calculateFormulationOutput({
          plannedQty: Number(pb.plannedQty),
          formulationBasis: basis,
          formulationBasisUnit: bom.formulationBasisUnit || 'ml',
          productSize: product.size
        });
      } catch (error) {
        return res.status(400).json({ error: `Cannot convert production quantity for ${product.name}: ${error.message}` });
      }
      const multiplier = formulationOutput.scale;
      const snapshotIngredients = [];
      for (const ing of bom.ingredients) {
        const rmId = ing.rawMaterialId ? ing.rawMaterialId.toString() : null;
        if (!rmId) return res.status(400).json({ error: `Active recipe for ${pb.productName || pb.productId} contains an ingredient without a raw-material reference` });
        const requiredPerYield = Number(ing.qtyRequired);
        if (!Number.isFinite(requiredPerYield) || requiredPerYield < 0) {
          return res.status(400).json({ error: `Active recipe for ${pb.productName || pb.productId} has an invalid ingredient quantity` });
        }
        const material = readData.materialsById.get(rmId);
        if (!material) return res.status(400).json({ error: `Active recipe references a missing raw material: ${rmId}` });
        const isPackaging = ing.itemType === 'packaging' || Boolean(ing.isPrintedMaterial) ||
          material.materialType === 'packaging' || material.category === 'Packaging' ||
          material.category === 'Packaging Material';
        snapshotIngredients.push({
          rawMaterialId: ing.rawMaterialId,
          qtyRequired: requiredPerYield,
          itemType: isPackaging ? 'packaging' : (ing.itemType || 'formulation'),
          stageName: ing.stageName || '',
          isPrintedMaterial: Boolean(ing.isPrintedMaterial)
        });
        const needed = calculateBatchIngredientRequirement({
          qtyRequired: requiredPerYield,
          isPackaging,
          plannedQty: Number(pb.plannedQty),
          formulationScale: multiplier
        });
        rawMaterialNeeds.set(rmId, (rawMaterialNeeds.get(rmId) || 0) + needed);
      }
      pinnedBatches.push({
        productId: pb.productId,
        productName: String(pb.productName || product.name).trim(),
        plannedQty: Number(pb.plannedQty),
        targetBatchNo: String(pb.targetBatchNo || '').trim(),
        estimatedDays: pb.estimatedDays === undefined ? 7 : Number(pb.estimatedDays),
        bomId: bom._id,
        bomSnapshot: {
          recipeName: bom.recipeName,
          recipeUpdatedAt: bom.updatedAt,
          formulationBasis: basis,
          formulationBasisUnit: bom.formulationBasisUnit || '',
          formulationOutputQty: formulationOutput.outputQty,
          formulationOutputUnit: formulationOutput.outputUnit,
          formulationStandardRef: bom.formulationStandardRef || '',
          ingredients: snapshotIngredients,
          stages: (bom.stages || []).map(stage => ({ name: stage.name, targetDurationHours: stage.targetDurationHours || 8 })),
          overheadCost: Number(bom.overheadCost || 0)
        }
      });
    }

    // Aggregate eligible lot balances once, then compare each material's requirement.
    let shortageDetected = false;
    const shortageDetails = [];
    for (const [rmId, requiredQty] of rawMaterialNeeds.entries()) {
      const material = readData.materialsById.get(rmId);
      const rmName = material ? material.name : 'Raw Material';
      const availableQty = readData.availableQtyByMaterialId.get(rmId) || 0;
      if (availableQty < requiredQty) {
        shortageDetected = true;
        shortageDetails.push({
          rawMaterialName: rmName,
          requiredQty: Number(requiredQty.toFixed(2)),
          availableQty: Number(availableQty.toFixed(2)),
          shortageQty: Number((requiredQty - availableQty).toFixed(2))
        });
      }
    }

    const plan = await ProductionPlan.create({
      planNo,
      title: title.trim(),
      manufacturingUnitId,
      manufacturingUnitName: manufacturingUnitName.trim(),
      startDate: parsedStartDate,
      endDate: parsedEndDate,
      plannedBatches: pinnedBatches,
      rawMaterialSufficiencyStatus: shortageDetected ? 'shortage_detected' : 'sufficient',
      shortageDetails,
      status: 'draft',
      plannerName: req.user ? req.user.name : 'System',
      createdByUserId: req.user?.id || null,
      notes: notes ? notes.trim() : ''
    });

    res.status(201).json(plan);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the production plan request' });
  }
});

// PATCH /api/production-plans/:id/status — Update plan status with atomic material reservation
router.patch('/:id/status', authorize('manufacturing:edit'), idempotency, validate(planSchemas.status), async (req, res) => {
  const { withTransaction } = require('../../utils/withTransaction');
  try {
    const { status } = req.body;
    const allowedStatuses = ['draft', 'approved', 'in_production', 'completed', 'cancelled'];
    if (!allowedStatuses.includes(status)) return res.status(400).json({ error: 'Invalid production plan status' });
    const transitions = { draft: ['approved', 'cancelled'], approved: ['in_production', 'cancelled'], in_production: ['completed', 'cancelled'], completed: [], cancelled: [] };
    const updated = await withTransaction(async session => {
      const plan = await ProductionPlan.findById(req.params.id).session(session);
      if (!plan) { const e = new Error('Production plan not found'); e.code = 'PLAN_NOT_FOUND'; throw e; }
      if (!(transitions[plan.status] || []).includes(status)) { const e = new Error('Invalid production plan transition: ' + plan.status + ' -> ' + status); e.code = 'INVALID_PLAN_TRANSITION'; throw e; }
      if (status === 'in_production' && (plan.batchIds || []).length !== (plan.plannedBatches || []).length) {
        const e = new Error('All planned batches must be created and linked before the plan can enter production');
        e.code = 'PLAN_BATCHES_NOT_CREATED';
        throw e;
      }
      if (status === 'completed') {
        const batchIds = plan.batchIds || [];
        if (batchIds.length !== (plan.plannedBatches || []).length) {
          const e = new Error('Every planned batch must be created before the production plan can be completed');
          e.code = 'PLAN_BATCHES_NOT_COMPLETED';
          throw e;
        }
        const linkedBatches = await BatchProduction.find({ _id: { $in: batchIds } }).limit(batchIds.length)
          .select('status').session(session).lean();
        if (linkedBatches.length !== batchIds.length || linkedBatches.some(batch => batch.status !== 'completed')) {
          const e = new Error('Every linked production batch must be completed before the production plan can be completed');
          e.code = 'PLAN_BATCHES_NOT_COMPLETED';
          throw e;
        }
      }

      if (status === 'approved') {
        const approverId = req.user?.id;
        if (!approverId) { const e = new Error('Authenticated approver identity is required'); e.code = 'APPROVER_REQUIRED'; throw e; }
        if (plan.createdByUserId && String(plan.createdByUserId) === String(approverId)) { const e = new Error('The plan creator cannot approve their own production plan'); e.code = 'PLAN_MAKER_CHECKER_REQUIRED'; throw e; }
        const warehouse = await resolveManufacturingWarehouse(plan.manufacturingUnitId);
        if (!warehouse?._id) { const e = new Error('Manufacturing warehouse could not be resolved'); e.code = 'PLAN_WAREHOUSE_UNAVAILABLE'; throw e; }

        const needs = new Map();
        for (const batch of plan.plannedBatches || []) {
          const snapshot = batch.bomSnapshot;
          if (!batch.bomId || !snapshot || !Array.isArray(snapshot.ingredients) || !snapshot.ingredients.length) {
            const error = new Error('This production plan has no pinned formula snapshot. Recreate the draft before approval.');
            error.code = 'PLAN_RECIPE_SNAPSHOT_REQUIRED';
            throw error;
          }
          try {
            for (const requirement of getPlannedBatchIngredientRequirements(batch)) {
              const id = String(requirement.rawMaterialId);
              needs.set(id, (needs.get(id) || 0) + requirement.qtyNeeded);
            }
          } catch (cause) {
            const error = new Error(cause.message || 'Pinned recipe contains an invalid material requirement');
            error.code = 'PLAN_RECIPE_INVALID';
            throw error;
          }
        }

        const reservations = [];
        const shortages = [];
        // Approval is read-heavy: load every required material and eligible lot once,
        // then retain FEFO allocation per material. Reservation writes stay sequential
        // and conditional inside this transaction.
        const approvalReadData = await loadProductionPlanApprovalReadData({
          rawMaterialIds: [...needs.keys()],
          warehouseId: warehouse._id,
          models: { RawMaterial, RawMaterialEntry },
          session,
          now: new Date()
        });
        for (const [rawMaterialId, requiredQty] of needs) {
          const material = approvalReadData.materialsById.get(rawMaterialId);
          let remaining = requiredQty;
          const entries = approvalReadData.entriesByMaterialId.get(rawMaterialId) || [];
          // Lots are pre-sorted FEFO by the read service; only known, unexpired stock is eligible.
          for (const entry of entries) {
            if (remaining <= 1e-9) break;
            const available = Math.max(0, Number(entry.qty || 0) - Number(entry.reservedQty || 0));
            const take = Math.min(remaining, available);
            if (take <= 1e-9) continue;
            const result = await RawMaterialEntry.updateOne({
              _id: entry._id, qcStatus: 'approved', warehouseId: warehouse._id,
              expiryDate: { $gt: new Date() },
              $expr: { $gte: [{ $subtract: ['$qty', { $ifNull: ['$reservedQty', 0] }] }, take] }
            }, { $inc: { reservedQty: take } }, { session });
            if (result.modifiedCount !== 1) continue;
            reservations.push({ rawMaterialId, rawMaterialEntryId: entry._id, batchNo: entry.batchNo, qty: take });
            remaining -= take;
          }
          if (remaining > 1e-6) shortages.push({
            rawMaterialName: material?.name || 'Raw Material',
            requiredQty: Number(requiredQty.toFixed(3)),
            availableQty: Number((requiredQty - remaining).toFixed(3)),
            shortageQty: Number(remaining.toFixed(3))
          });
        }
        if (shortages.length) {
          const e = new Error('Live raw-material availability is insufficient; no stock was reserved and the plan remains unapproved');
          e.code = 'PLAN_MATERIALS_NOT_SUFFICIENT';
          e.shortageDetails = shortages;
          throw e;
        }
        plan.materialReservations = reservations;
        plan.rawMaterialSufficiencyStatus = 'sufficient';
        plan.shortageDetails = [];
        plan.approvedByUserId = approverId;
        plan.approvedByName = req.user?.name || req.user?.email || 'Approver';
        plan.approvedAt = new Date();
      }

      if (status === 'cancelled' && Array.isArray(plan.batchIds) && plan.batchIds.length) {
        const linkedBatches = await BatchProduction.find({ _id: { $in: plan.batchIds } }).limit(plan.batchIds.length)
          .select('status').session(session).lean();
        const allBatchesCancelled = linkedBatches.length === plan.batchIds.length &&
          linkedBatches.every(batch => batch.status === 'cancelled');
        if (!allBatchesCancelled) {
          const e = new Error('Cancel or reconcile every linked production batch before cancelling the production plan');
          e.code = 'PLAN_BATCHES_ALREADY_CREATED';
          throw e;
        }
      }

      if (status === 'cancelled' && Array.isArray(plan.materialReservations) && plan.materialReservations.length) {
        for (const reservation of plan.materialReservations) {
          const result = await RawMaterialEntry.updateOne({
            _id: reservation.rawMaterialEntryId, reservedQty: { $gte: reservation.qty }
          }, { $inc: { reservedQty: -reservation.qty } }, { session });
          if (result.modifiedCount !== 1) {
            const e = new Error('Could not safely release a production reservation; investigate stock ledger before retrying');
            e.code = 'RESERVATION_RELEASE_CONFLICT';
            throw e;
          }
        }
        plan.materialReservations = [];
      }
      plan.status = status;
      await plan.save({ session });
      return plan;
    });
    res.json(updated);
  } catch (err) {
    if (err.code === 'PLAN_MATERIALS_NOT_SUFFICIENT') {
      const plan = await ProductionPlan.findById(req.params.id);
      if (plan && plan.status === 'draft') {
        plan.rawMaterialSufficiencyStatus = 'shortage_detected';
        plan.shortageDetails = err.shortageDetails || [];
        await plan.save();
      }
      return respondWithError(
        res,
        new BusinessError(err.message, { status: 409, code: err.code, extra: { shortageDetails: err.shortageDetails || [] } }),
        req,
        { message: 'Unable to complete the production plan request' }
      );
    }
    const statusCode = err.code === 'PLAN_NOT_FOUND' ? 404
      : ['INVALID_PLAN_TRANSITION', 'PLAN_MAKER_CHECKER_REQUIRED', 'PLAN_WAREHOUSE_UNAVAILABLE', 'PLAN_RECIPE_UNAVAILABLE', 'PLAN_RECIPE_SNAPSHOT_REQUIRED', 'PLAN_RECIPE_INVALID', 'RESERVATION_RELEASE_CONFLICT', 'PLAN_BATCHES_ALREADY_CREATED', 'PLAN_BATCHES_NOT_CREATED', 'PLAN_BATCHES_NOT_COMPLETED'].includes(err.code) ? 409
      : err.code === 'APPROVER_REQUIRED' ? 403 : 500;
    if (statusCode >= 500) {
      return respondWithError(res, err, req, { message: 'Unable to complete the production plan request', code: err.code });
    }
    res.status(statusCode).json({ error: safeMessage(err, 'Unable to complete the production plan operation'), code: err.code });
  }
});
module.exports = router;

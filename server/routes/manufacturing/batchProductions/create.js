const express = require('express');
const BatchProduction = require('../../../models/BatchProduction');
const BillOfMaterials = require('../../../models/BillOfMaterials');
const { BusinessError } = require('../../../utils/httpErrors');
const Product = require('../../../models/Product');
const ProductionPlan = require('../../../models/ProductionPlan');
const RawMaterial = require('../../../models/RawMaterial');
const RawMaterialEntry = require('../../../models/RawMaterialEntry');
const { authorize } = require('../../../middleware/authorize');
const { calculateBatchIngredientRequirement } = require('../../../utils/productionFormula');
const { calculateFormulationOutput } = require('../../../utils/productionFormula');
const idempotency = require('../../../middleware/requiredIdempotency');
const { loadBatchReservationReadData } = require('../../../services/batchReservationReadService');
const mongoose = require('mongoose');
const { normalizeUnit } = require('../../../utils/productionFormula');
const { resolveManufacturingWarehouse } = require('../../../services/manufacturingWarehouseService');
const { safeMessage } = require('../../../utils/httpErrors');
const schemas = require('../../../validation/schemas');
const { transferPlanReservations } = require('../../../services/productionPlanReservationService');
const { validate } = require('../../../middleware/validate');

const router = express.Router();

// POST /api/batch-productions — Start a new batch production run
router.post('/', authorize('manufacturing:create'), validate(schemas.batchProductionSchema), idempotency, async (req, res) => {
  try {
    const { productId, plannedQty, batchNo, manufacturingUnitId, productionType, jobWorkMode, packagingMode, jobWorkerId, jobWorkerName, jobWorkerChallanRef, plannedYields, expiryDate, productionPlanId, plannedBatchIndex } = req.body;
    if ((productionPlanId && !Number.isInteger(plannedBatchIndex)) || (!productionPlanId && plannedBatchIndex !== undefined)) {
      return res.status(400).json({ error: 'productionPlanId and plannedBatchIndex must be supplied together' });
    }
    if (productionPlanId && plannedYields && plannedYields.length) {
      return res.status(400).json({ error: 'Production-plan batches must use the pinned planned quantity, not ad-hoc yield variants' });
    }

    // If multi-size yields are provided, compute total plannedQty from them
    let effectivePlannedQty = plannedQty;
    let effectiveYields = null;
    if (plannedYields && Array.isArray(plannedYields) && plannedYields.length > 0) {
      // Deduplicate by productId (first occurrence wins)
      const seen = new Set();
      const uniqueYields = plannedYields.filter(y => {
        const key = y.productId ? y.productId.toString() : '';
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      effectivePlannedQty = uniqueYields.reduce((sum, y) => sum + Number(y.plannedQty), 0);
      effectiveYields = uniqueYields.map(y => ({
        productId: y.productId,
        plannedQty: Number(y.plannedQty),
        size: y.size || ''
      }));
    }

    if (typeof productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(productId) ||
        typeof manufacturingUnitId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(manufacturingUnitId) ||
        (productionPlanId !== undefined && (typeof productionPlanId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(productionPlanId))) ||
        (req.body.bomId !== undefined && (typeof req.body.bomId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.body.bomId))) ||
        typeof batchNo !== 'string' || batchNo.trim().length === 0 || batchNo.length > 100 ||
        (plannedYields !== undefined && (!Array.isArray(plannedYields) || plannedYields.some(y => !y || typeof y.productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(y.productId))))) {
      return res.status(400).json({ error: 'Product, manufacturing unit, optional plan/recipe, batch number or yield identifiers are invalid' });
    }

    const valPlanned = Number(effectivePlannedQty);
    if (isNaN(valPlanned) || valPlanned <= 0) {
      return res.status(400).json({ error: 'Planned quantity must be a positive number' });
    }

    const { runWithTransaction } = require('../../../utils/transactionHelper');

    const newBatch = await runWithTransaction(async (session) => {
      if (productionPlanId && !session) {
        throw new Error('Production-plan reservation handoff requires MongoDB replica-set transactions; no batch was created');
      }
      const ManufacturingUnit = require('../../../models/ManufacturingUnit');
      const mfgUnit = await ManufacturingUnit.findById(manufacturingUnitId).session(session);
      if (!mfgUnit) throw new BusinessError('Manufacturing unit not found');
      const manufacturingWarehouse = await resolveManufacturingWarehouse(manufacturingUnitId, session);

      const existingBatch = await BatchProduction.findOne({ batchNo: batchNo.trim().toUpperCase() }).session(session);
      if (existingBatch) {
        throw new BusinessError(`Production batch number ${batchNo} already exists`);
      }

      const prod = await Product.findById(productId).session(session);
      if (!prod) throw new BusinessError('Finished product not found');

      let linkedPlan = null;
      let linkedPlannedBatch = null;
      if (productionPlanId && jobWorkMode === 'direct_purchase') throw new BusinessError('A reserved production-plan batch cannot use direct-purchase job-work mode');
      if (productionPlanId) {
        linkedPlan = await ProductionPlan.findById(new mongoose.Types.ObjectId(productionPlanId)).session(session);
        if (!linkedPlan) throw new BusinessError('Production plan not found');
        if (!['approved', 'in_production'].includes(linkedPlan.status)) throw new BusinessError('Only an approved production plan can create its planned batches');
        linkedPlannedBatch = (linkedPlan.plannedBatches || [])[plannedBatchIndex];
        if (!linkedPlannedBatch) throw new BusinessError('plannedBatchIndex does not exist on this production plan');
        if (String(linkedPlannedBatch.productId) !== String(productId) || Number(linkedPlannedBatch.plannedQty) !== valPlanned ||
          String(linkedPlan.manufacturingUnitId) !== String(manufacturingUnitId)) {
          throw new BusinessError('Batch product, quantity or manufacturing unit does not match the approved production plan');
        }
        if (linkedPlan.batchIds?.length >= linkedPlan.plannedBatches.length) throw new BusinessError('All planned batches have already been created');
        if (!Number.isInteger(Number(plannedBatchIndex)) || Number(plannedBatchIndex) < 0 || Number(plannedBatchIndex) > 1000) throw new BusinessError('Invalid planned batch index');
        const existingPlannedBatch = await BatchProduction.findOne({
          productionPlanId: { $eq: linkedPlan._id }, plannedBatchIndex: { $eq: Number(plannedBatchIndex) }
        }).session(session);
        if (existingPlannedBatch) throw new BusinessError('This planned batch has already been created');
      }

      // If multi-size yields specified, validate each product belongs to this product family
      if (effectiveYields) {
        const yieldIds = effectiveYields.map(y => y.productId);
        const familyProducts = await Product.find({ _id: { $in: yieldIds }, $or: [{ _id: productId }, { parentId: productId }] }).limit(yieldIds.length).session(session);
        const foundIds = familyProducts.map(c => c._id.toString());
        for (const y of effectiveYields) {
          if (!foundIds.includes(y.productId.toString())) {
            throw new BusinessError(`Product ${y.productId} is not a valid size variant of ${prod.name}`);
          }
          // Copy size from product
          const match = familyProducts.find(c => c._id.toString() === y.productId.toString());
          if (match) y.size = match.size || '';
        }
      }

      let bom;
      if (linkedPlan) {
        const snapshot = linkedPlannedBatch.bomSnapshot;
        if (!linkedPlannedBatch.bomId || !snapshot || !Array.isArray(snapshot.ingredients) || !snapshot.ingredients.length) {
          throw new BusinessError('The planned batch has no valid pinned recipe snapshot');
        }
        bom = {
          _id: linkedPlannedBatch.bomId,
          productId: linkedPlannedBatch.productId,
          recipeName: snapshot.recipeName,
          recipeVersion: snapshot.recipeUpdatedAt ? new Date(snapshot.recipeUpdatedAt).toISOString() : 'pinned',
          formulationBasis: snapshot.formulationBasis,
          formulationBasisUnit: snapshot.formulationBasisUnit,
          ingredients: snapshot.ingredients,
          stages: snapshot.stages || [],
          overheadCost: snapshot.overheadCost || 0,
          isActive: true
        };
      } else {
        if (req.body.bomId) {
          bom = await BillOfMaterials.findById(new mongoose.Types.ObjectId(req.body.bomId)).session(session);
          if (!bom) throw new BusinessError('Selected recipe formulation was not found');
        } else {
          bom = await BillOfMaterials.findOne({ productId, isDefault: true }).session(session);
          if (!bom) bom = await BillOfMaterials.findOne({ productId }).session(session);
        }
        if (!bom) throw new BusinessError(`No Bill of Materials configured for product: ${prod.name}`);
        if (String(bom.productId) !== String(productId)) throw new BusinessError('Selected recipe does not belong to the selected product');
        if (bom.isActive === false) throw new BusinessError(`The Bill of Materials recipe "${bom.recipeName}" for "${prod.name}" is currently inactive.`);
      }

      const isDirectPurchase = jobWorkMode === 'direct_purchase';

      // Formulation ingredient quantities on the BOM are expressed as
      // "qty per formulationBasis output units" — e.g. per 100ml for syrups, per 10 pcs for tablets.
      // formulationBasis defaults to 100 for backwards compatibility.
      const FORMULATION_BASIS = Number(bom.formulationBasis || 100);
      const FORMULATION_BASIS_UNIT = bom.formulationBasisUnit || 'ml';
      let formulationOutput;
      if (linkedPlan) {
        const pinnedOutputQty = Number(linkedPlannedBatch.bomSnapshot.formulationOutputQty);
        const pinnedOutputUnit = linkedPlannedBatch.bomSnapshot.formulationOutputUnit;
        if (!Number.isFinite(pinnedOutputQty) || pinnedOutputQty <= 0 || !pinnedOutputUnit ||
          normalizeUnit(pinnedOutputUnit) !== normalizeUnit(FORMULATION_BASIS_UNIT)) {
          const error = new Error('This production plan uses an older or incompatible formula snapshot without a verified output-unit conversion. Recreate the draft plan before starting its batch.');
          error.code = 'INVALID_FORMULATION_CONVERSION';
          throw error;
        }
        formulationOutput = {
          outputQty: pinnedOutputQty,
          outputUnit: pinnedOutputUnit,
          scale: pinnedOutputQty / FORMULATION_BASIS
        };
      } else {
        formulationOutput = calculateFormulationOutput({
          plannedQty: valPlanned,
          formulationBasis: FORMULATION_BASIS,
          formulationBasisUnit: FORMULATION_BASIS_UNIT,
          productSize: prod.size,
          yields: effectiveYields
        });
      }
      if (!Number.isFinite(formulationOutput.scale) || formulationOutput.scale <= 0) {
        throw new BusinessError('The converted production output does not match the selected BOM formulation basis');
      }
      const defaultStages = [
        { name: 'Raw Material Verification & Weighing', targetDurationHours: 2 },
        { name: 'Primary Processing (Swasan/Mardan)', targetDurationHours: 4 },
        { name: 'Mixing & Blending', targetDurationHours: 4 },
        { name: 'Forming (Vati/Gutika)', targetDurationHours: 4 },
        { name: 'Drying', targetDurationHours: 8 },
        { name: 'QC Testing', targetDurationHours: 4 },
        { name: 'Packaging & Labeling', targetDurationHours: 4 }
      ];
      const customStages = bom.stages && bom.stages.length > 0 ? bom.stages : defaultStages;
      const firstStageName = customStages[0] && customStages[0].name
        ? customStages[0].name
        : 'Raw Material Verification & Weighing';
      const packagingStage = customStages.find(stage => /pack|label/i.test(stage.name || '')) || customStages[customStages.length - 1];
      const packagingStageName = packagingStage && packagingStage.name ? packagingStage.name : firstStageName;
      const blockGroup = [];
      const ingredientSnapshots = [];
      const reservationReadData = await loadBatchReservationReadData({
        ingredients: bom.ingredients || [],
        warehouseId: manufacturingWarehouse._id,
        models: { RawMaterial, RawMaterialEntry },
        session,
        includeStock: !isDirectPurchase && !linkedPlan,
        now: new Date()
      });

      for (const ing of (bom.ingredients || [])) {
        if (!ing.rawMaterialId) throw new BusinessError('Every BOM ingredient must reference a raw material');
        const rm = reservationReadData.materialsById.get(String(ing.rawMaterialId).toLowerCase());
        if (!rm) throw new BusinessError('Raw material referenced by BOM was not found: ' + String(ing.rawMaterialId));

        const isPackaging = linkedPlan
          ? (ing.itemType === 'packaging' || ing.isPrintedMaterial === true)
          : (ing.itemType === 'packaging' || ing.isPrintedMaterial === true ||
            rm.materialType === 'packaging' ||
            rm.category === 'Packaging' ||
            rm.category === 'Packaging Material');
        const stageName = ing.stageName && ing.stageName.trim()
          ? ing.stageName.trim()
          : (isPackaging ? packagingStageName : firstStageName);
        const qtyNeeded = calculateBatchIngredientRequirement({
          qtyRequired: Number(ing.qtyRequired || 0),
          isPackaging,
          plannedQty: valPlanned,
          formulationScale: formulationOutput.scale
        });
        ingredientSnapshots.push({
          rawMaterialId: ing.rawMaterialId,
          itemType: isPackaging ? 'packaging' : 'formulation',
          qtyRequired: Number(ing.qtyRequired || 0),
          qtyRequiredForBatch: qtyNeeded,
          stageName
        });
        if (!isDirectPurchase && qtyNeeded > 0) {
          blockGroup.push({
            rawMaterialId: ing.rawMaterialId,
            rmName: rm.name,
            unit: rm.unit || 'Kg',
            qtyNeeded,
            stageName
          });
        }
      }

      // All raw materials, including previously "immediate" untagged ingredients,
      // remain reserved until weighed and independently verified through dispensing.
      const ingredientsConsumed = [];
      const ingredientsReserved = [];
      let rawMaterialCost = 0;

      if (!isDirectPurchase) {
        if (linkedPlan) {
          const transferred = transferPlanReservations(linkedPlan, blockGroup);
          const reservationEntryIds = [...new Set(transferred.map(item => String(item.rawMaterialEntryId)))];
          const reservationEntries = reservationEntryIds.length
            ? await RawMaterialEntry.find({ _id: { $in: reservationEntryIds } }).limit(reservationEntryIds.length).session(session)
            : [];
          const reservationEntriesById = new Map(
            reservationEntries.map(entry => [String(entry._id), entry])
          );
          for (const reservation of transferred) {
            const entry = reservationEntriesById.get(String(reservation.rawMaterialEntryId));
            if (!entry || String(entry.rawMaterialId) !== String(reservation.rawMaterialId) ||
              String(entry.warehouseId) !== String(manufacturingWarehouse._id) ||
              entry.qcStatus !== 'approved' || Number(entry.qty || 0) < reservation.qtyReserved ||
              Number(entry.reservedQty || 0) < reservation.qtyReserved ||
              (!entry.expiryDate || new Date(entry.expiryDate) <= new Date())) {
              throw new BusinessError('A plan-reserved stock lot is no longer eligible or has an inconsistent reserved balance; no batch was created');
            }
            ingredientsReserved.push(reservation);
          }
        } else {
          for (const item of blockGroup) {
            const entries = reservationReadData.entriesByMaterialId.get(String(item.rawMaterialId).toLowerCase()) || [];

            const totalAvailable = entries.reduce((sum, entry) =>
              sum + Math.max(0, Number(entry.qty || 0) - Number(entry.reservedQty || 0)), 0);
            if (totalAvailable + 0.0001 < item.qtyNeeded) {
              throw Object.assign(new Error('Insufficient available stock for raw material: ' + item.rmName +
                '. Needed: ' + item.qtyNeeded.toFixed(2) + ' ' + item.unit +
                ', Available: ' + totalAvailable.toFixed(2) + ' ' + item.unit +
                ' (excluding stock reserved for other runs)'), { statusCode: 400 });
            }

            let needed = item.qtyNeeded;
            for (const entry of entries) {
              if (needed <= 0.0001) break;
              const available = Math.max(0, Number(entry.qty || 0) - Number(entry.reservedQty || 0));
              if (available <= 0.0001) continue;
              const reserve = Number(Math.min(needed, available).toFixed(2));
              if (reserve <= 0) continue;
              entry.reservedQty = Number((Number(entry.reservedQty || 0) + reserve).toFixed(2));
              await entry.save({ session });
              ingredientsReserved.push({
                rawMaterialId: item.rawMaterialId,
                rawMaterialEntryId: entry._id,
                qtyReserved: reserve,
                batchNo: entry.batchNo,
                stageName: item.stageName
              });
              needed = Number((needed - reserve).toFixed(2));
            }
            if (needed > 0.0001) throw Object.assign(new Error('Unable to reserve the full required quantity for raw material: ' + item.rmName), { statusCode: 400 });
          }
        }
      }

      // Scaled overhead calculation — same fixed per-100-output-unit basis as formulation ingredients
      const overheadScale = formulationOutput.scale;
      const computedOverhead = (bom.overheadCost || 0) * overheadScale;

      const batchStages = customStages.map((st) => {
        const startedAt = null;
        const targetDurationHours = st.targetDurationHours || (st.targetDurationDays ? st.targetDurationDays * 24 : 8);
        let targetCompletionDate = null;
        if (startedAt) {
          targetCompletionDate = new Date(startedAt.getTime() + targetDurationHours * 60 * 60 * 1000);
        }
        return {
          name: st.name,
          targetDurationDays: Math.ceil(targetDurationHours / 24),  // legacy field
          targetDurationHours,
          status: 'pending',
          startedAt,
          targetCompletionDate
        };
      });

      const [newBatchDoc] = await BatchProduction.create([{
        batchNo: batchNo.trim().toUpperCase(),
        productionPlanId: linkedPlan ? linkedPlan._id : undefined,
        plannedBatchIndex: linkedPlan ? plannedBatchIndex : undefined,
        productId,
        bomId: bom._id,
        bomSnapshot: {
          recipeName: bom.recipeName || '',
          recipeVersion: bom.recipeVersion || `v${bom.__v || 0}`,
          formulationBasis: bom.formulationBasis || 100,
          formulationBasisUnit: bom.formulationBasisUnit || 'ml',
          formulationOutputQty: formulationOutput.outputQty,
          formulationOutputUnit: formulationOutput.outputUnit,
          ingredients: ingredientSnapshots,
          overheadCost: bom.overheadCost || 0,
          stages: (bom.stages || []).map(s => ({ name: s.name, targetDurationHours: s.targetDurationHours || (s.targetDurationDays ? s.targetDurationDays * 24 : 8) }))
        },
        manufacturingUnitId,
        manufacturingUnitName: mfgUnit.name,
        plannedQty: valPlanned,
        plannedYields: effectiveYields || [],
        status: 'draft',
        stages: batchStages,
        ingredientsConsumed,
        ingredientsReserved,
        rawMaterialCost: Number(rawMaterialCost.toFixed(2)),
        overheadCost: Number(computedOverhead.toFixed(2)),
        productionType: productionType || 'in_house',
        jobWorkMode: jobWorkMode || 'none',
        packagingMode: packagingMode || 'packed_by_vendor',
        jobWorkerId: jobWorkerId || null,
        jobWorkerName: jobWorkerName || '',
        jobWorkerChallanRef: jobWorkerChallanRef || '',
        expiryDate: expiryDate ? new Date(expiryDate) : null,
        startDate: new Date()
      }], { session });

      if (linkedPlan) {
        linkedPlan.batchIds = [...(linkedPlan.batchIds || []), newBatchDoc._id];
        if (linkedPlan.batchIds.length === linkedPlan.plannedBatches.length) linkedPlan.status = 'in_production';
        await linkedPlan.save({ session });
      }

      return newBatchDoc;
    });

    if (req.io) {
      req.io.emit('mfg_batch_created', newBatch);
      req.io.emit('inventory_updated', { type: 'raw_material_reserved', batchNo: newBatch.batchNo });
    }

    res.status(201).json(newBatch);
  } catch (err) {
    const statusCode = err.statusCode || (err.code === 'PLAN_RESERVATION_HANDOFF_INCOMPLETE' ? 409 : (err.code === 'INVALID_FORMULATION_CONVERSION' ? 400 : 500));
    res.status(statusCode).json({ error: safeMessage(err, 'Unable to complete the batch operation'), code: err.code });
  }
});

module.exports = router;

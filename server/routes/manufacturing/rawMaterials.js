const express = require('express');
const { readSearch } = require('../../utils/queryParams');
const { z } = require('zod');
const mongoose = require('mongoose');
const RawMaterial = require('../../models/RawMaterial');
const RawMaterialEntry = require('../../models/RawMaterialEntry');
const RawMaterialLedger = require('../../models/RawMaterialLedger');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/requiredIdempotency');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const numeric = z.union([z.number(), z.string()]);
const rmSchemas = {
  herbResolve: z.object({ name: z.string().optional(), herbName: z.string().optional(), query: z.string().optional() }).passthrough(),
  voidEntry: z.object({ reason: z.string().optional() }).passthrough().default({}),
  purchase: z.object({
    vendorId: z.string().optional(),
    vendorName: z.string().optional(),
    date: z.union([z.string(), z.number()]).optional(),
    items: z.array(z.unknown()).optional(),
    warehouseId: z.string().optional(),
    manufacturingUnitId: z.string().optional(),
  }).passthrough(),
  adjustStock: z.object({
    newStockLevel: numeric.optional(),
    reason: z.string().optional(),
    warehouseId: z.string().optional(),
    manufacturingUnitId: z.string().optional(),
  }).passthrough(),
};

const entries = require('./rawMaterialEntries');
const purchases = require('./rawMaterialPurchases');

const { resolveRawMaterialWarehouse } = require('./rawMaterialWarehouse');
const { safeMessage } = require('../../utils/httpErrors');

const router = express.Router();
const { withTransaction } = require('../../utils/withTransaction');
const { logAction } = require('../../utils/auditLogger');
const RawMaterialQuarantine = require('../../models/RawMaterialQuarantine');
const MaterialDispensing = require('../../models/MaterialDispensing');
const GoodsReceivedNote = require('../../models/GoodsReceivedNote');
const SupplierReturn = require('../../models/SupplierReturn');
const PurchaseOrder = require('../../models/PurchaseOrder');
const PurchaseRequisition = require('../../models/PurchaseRequisition');
const BillOfMaterials = require('../../models/BillOfMaterials');
const BatchProduction = require('../../models/BatchProduction');
const ProductionPlan = require('../../models/ProductionPlan');
const Invoice = require('../../models/Invoice');
const { getFirmId } = require('../../utils/tenantContext');

const { resolveHerbDetails } = require('../../utils/botanicalLookup');
const { sendInternalError } = require('../../utils/sendInternalError');

const getRawMaterialReferenceChecks = rawMaterialId => [
  { label: 'stock entry history', model: RawMaterialEntry, filter: { rawMaterialId } },
  { label: 'stock ledger history', model: RawMaterialLedger, filter: { rawMaterialId } },
  { label: 'quarantine records', model: RawMaterialQuarantine, filter: { rawMaterialId } },
  { label: 'material dispensing records', model: MaterialDispensing, filter: { 'items.rawMaterialId': rawMaterialId } },
  { label: 'goods received notes', model: GoodsReceivedNote, filter: { 'items.rawMaterialId': rawMaterialId } },
  { label: 'supplier returns', model: SupplierReturn, filter: { 'items.rawMaterialId': rawMaterialId } },
  { label: 'purchase orders', model: PurchaseOrder, filter: { 'items.rawMaterialId': rawMaterialId } },
  { label: 'purchase requisitions', model: PurchaseRequisition, filter: { 'items.rawMaterialId': rawMaterialId } },
  { label: 'bills of materials', model: BillOfMaterials, filter: { 'ingredients.rawMaterialId': rawMaterialId } },
  { label: 'production batches', model: BatchProduction, filter: { $or: [
    { 'bomSnapshot.ingredients.rawMaterialId': rawMaterialId },
    { 'ingredientsConsumed.rawMaterialId': rawMaterialId },
    { 'ingredientsReserved.rawMaterialId': rawMaterialId },
    { 'stages.lossItems.rawMaterialId': rawMaterialId },
    { 'labelReconciliation.rawMaterialId': rawMaterialId },
  ] } },
  { label: 'production plans', model: ProductionPlan, filter: { $or: [
    { 'plannedBatches.bomSnapshot.ingredients.rawMaterialId': rawMaterialId },
    { 'materialReservations.rawMaterialId': rawMaterialId },
  ] } },
  { label: 'invoices', model: Invoice, filter: { 'items.rawMaterialId': rawMaterialId } },
];

async function findRawMaterialReferences(rawMaterialId) {
  return (await Promise.all(getRawMaterialReferenceChecks(rawMaterialId).map(async check => ({
    label: check.label,
    count: await check.model.countDocuments(check.filter),
  })))).filter(reference => reference.count > 0);
}



// GET /api/raw-materials/herb-service/lookup & GET /api/raw-materials/botanical-lookup
router.get(['/botanical-lookup', '/herb-service/lookup'], authorize('manufacturing:view'), async (req, res) => {
  try {
    const name = readSearch(req.query);
    if (!name) return res.status(400).json({ error: 'Herb name query parameter is required' });
    const info = await resolveHerbDetails(name);
    res.json(info);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/raw-materials/herb-service/resolve — API Service to resolve herb scientific name & metadata
router.post('/herb-service/resolve', authorize('manufacturing:view'), validate(rmSchemas.herbResolve), async (req, res) => {
  try {
    const name = req.body.name || req.body.herbName || req.body.query;
    if (!name) return res.status(400).json({ error: 'Herb name is required in request body' });
    const info = await resolveHerbDetails(name);
    res.json(info);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/raw-materials — List raw materials with optional pagination & filtering
router.get('/', authorize('manufacturing:view'), async (req, res) => {
  try {
    const { warehouseId, simple, search, page, limit } = req.query;
    // Treat search input as literal text (not a caller-supplied regular expression).
    const searchTerm = typeof search === 'string' ? search.trim().slice(0, 100) : '';
    const escapedSearch = searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const filter = escapedSearch ? {
      $or: [
        { name: { $regex: escapedSearch, $options: 'i' } },
        { sku: { $regex: escapedSearch, $options: 'i' } },
        { category: { $regex: escapedSearch, $options: 'i' } },
        { materialType: { $regex: escapedSearch, $options: 'i' } },
        { botanicalName: { $regex: escapedSearch, $options: 'i' } },
        { acceptedScientificName: { $regex: escapedSearch, $options: 'i' } },
        { commonNames: { $regex: escapedSearch, $options: 'i' } },
        { botanicalSynonyms: { $regex: escapedSearch, $options: 'i' } },
        { partUsed: { $regex: escapedSearch, $options: 'i' } },
      ]
    } : {};

    const pageNum = Number.parseInt(page, 10);
    const limitNum = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 50));
    const isPaginated = !isNaN(pageNum) && pageNum > 0;

    const rawMaterialFields = 'name sku unit materialType packagingType materialGrade specification category isScheduleE1 minReorder cleaningLossPercent botanicalName acceptedScientificName family genus species botanicalAuthority taxonomicRank taxonomicStatus botanicalSynonyms commonNames taxonomySource taxonomyVerifiedAt therapeuticUses rasa virya vipaka guna dosage botanicalDescription partUsed pharmacopoeialStandard monographRef createdAt updatedAt';
    let query = RawMaterial.find(filter).select(rawMaterialFields).sort({ name: 1 });
    if (isPaginated) {
      query = query.skip((pageNum - 1) * limitNum).limit(limitNum);
    }

    // Fetch the page and its count together; the count uses the same filter
    // and does not depend on the returned material rows.
    const [rawMaterials, total] = await Promise.all([
      query.lean(),
      isPaginated ? RawMaterial.countDocuments(filter) : Promise.resolve(null)
    ]);

    if (simple === 'true') {
      if (isPaginated) {
        return res.json({
          data: rawMaterials,
          total,
          page: pageNum,
          limit: limitNum,
          totalPages: Math.ceil(total / limitNum)
        });
      }
      return res.json(rawMaterials);
    }

    // Enrich only the materials in this result page. The previous unbounded
    // aggregation grouped every stock entry even when the caller requested a
    // small page; keep the same quantity/reservation arithmetic and warehouse
    // scope while constraining the input set to the returned material IDs.
    const stockMaterialIds = rawMaterials.map(material => material._id);
    const matchStage = { rawMaterialId: { $in: stockMaterialIds } };
    if (warehouseId && warehouseId !== 'all') {
      matchStage.warehouseId = warehouseId;
    }
    const stockAgg = stockMaterialIds.length
      ? await RawMaterialEntry.aggregate([
        { $match: matchStage },
        {
          $group: {
            _id: '$rawMaterialId',
            totalQty: { $sum: '$qty' },
            totalReserved: { $sum: { $ifNull: ['$reservedQty', 0] } }
          }
        }
      ])
      : [];
    const stockMap = {};
    stockAgg.forEach(s => {
      const stockLevel = Number((s.totalQty || 0).toFixed(2));
      const blockedQty = Number((s.totalReserved || 0).toFixed(2));
      const availableQty = Math.max(0, Number((stockLevel - blockedQty).toFixed(2)));
      stockMap[s._id.toString()] = { stockLevel, blockedQty, availableQty };
    });

    const enriched = rawMaterials.map(rm => {
      const data = stockMap[rm._id.toString()] || { stockLevel: 0, blockedQty: 0, availableQty: 0 };
      return {
        ...rm,
        stockLevel: data.stockLevel,
        blockedQty: data.blockedQty,
        availableQty: data.availableQty
      };
    });

    if (isPaginated) {
      return res.json({
        data: enriched,
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum)
      });
    }

    res.json(enriched);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/raw-materials — Create raw material definition
router.post('/', authorize('manufacturing:create'), validate(schemas.rawMaterialSchema), idempotency, async (req, res) => {
  try {
    const { name, unit, minReorder, category, materialType } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Name is required' });
    }

    const formattedName = name.trim().replace(/\s+/g, ' ').toUpperCase();
    const resolvedUnit = unit || 'kg';
    const resolvedMaterialType = materialType || (category === 'Packaging' || category === 'Packaging Material' ? 'packaging' : (category === 'Excipient' ? 'excipient' : 'raw_material'));
    const resolvedCategory = category || (resolvedMaterialType === 'packaging' ? 'Packaging' : resolvedMaterialType === 'excipient' ? 'Excipient' : 'Herb');

    // Auto-populate botanical/scientific details if missing
    let botanicalName = req.body.botanicalName;
    let botanicalProfile = null;
    let partUsed = req.body.partUsed;
    let pharmacopoeialStandard = req.body.pharmacopoeialStandard;

    if (!botanicalName || !botanicalName.trim()) {
      const autoBotanical = await resolveHerbDetails(formattedName);
      botanicalProfile = autoBotanical;
      if (autoBotanical.botanicalName) {
        botanicalName = autoBotanical.botanicalName;
        if (!partUsed) partUsed = autoBotanical.partUsed;
        if (!pharmacopoeialStandard) pharmacopoeialStandard = autoBotanical.pharmacopoeialStandard;
      }
    }

    // Application-level duplicate check (case- and whitespace-insensitive name + unit + category)
    const duplicate = await RawMaterial.findDuplicateByName(formattedName, {
      unit: resolvedUnit,
      category: resolvedCategory
    });

    if (duplicate) {
      return res.status(409).json({
        error: `Raw material "${duplicate.name}" with unit "${duplicate.unit}" and category "${duplicate.category}" already exists (SKU: ${duplicate.sku}).`,
        existingId: duplicate._id,
        existingSku: duplicate.sku,
        existingName: duplicate.name,
        existingUnit: duplicate.unit,
        existingCategory: duplicate.category
      });
    }

    const { generateRawMaterialSku } = require('../../utils/skuGenerator');
    let computedSku = generateRawMaterialSku(formattedName);
    let skuConflict = await RawMaterial.findOne({ sku: computedSku }).lean();
    let counter = 1;
    while (skuConflict) {
      computedSku = `${generateRawMaterialSku(formattedName)}-${counter}`;
      skuConflict = await RawMaterial.findOne({ sku: computedSku }).lean();
      counter++;
    }

    const newRM = await RawMaterial.create({
      ...req.body,
      name: formattedName,
      sku: computedSku,
      unit: resolvedUnit,
      minReorder: Number(minReorder) || 0,
      category: resolvedCategory,
      materialType: resolvedMaterialType,
      packagingType: req.body.packagingType || '',
      materialGrade: req.body.materialGrade || '',
      specification: req.body.specification || '',
      botanicalName: botanicalName || '',
      partUsed: partUsed || '',
      pharmacopoeialStandard: pharmacopoeialStandard || 'API',
      acceptedScientificName: req.body.acceptedScientificName || (botanicalProfile && botanicalProfile.acceptedScientificName) || botanicalName || '',
      family: req.body.family || (botanicalProfile && botanicalProfile.family) || '',
      genus: req.body.genus || (botanicalProfile && botanicalProfile.genus) || '',
      species: req.body.species || (botanicalProfile && botanicalProfile.species) || '',
      botanicalAuthority: req.body.botanicalAuthority || (botanicalProfile && botanicalProfile.botanicalAuthority) || '',
      taxonomicRank: req.body.taxonomicRank || (botanicalProfile && botanicalProfile.taxonomicRank) || '',
      taxonomicStatus: req.body.taxonomicStatus || (botanicalProfile && botanicalProfile.taxonomicStatus) || '',
      botanicalSynonyms: req.body.botanicalSynonyms || (botanicalProfile && botanicalProfile.botanicalSynonyms) || [],
      commonNames: req.body.commonNames || (botanicalProfile && botanicalProfile.commonNames) || [],
      taxonomySource: req.body.taxonomySource || (botanicalProfile && botanicalProfile.taxonomySource) || '',
      taxonomyVerifiedAt: req.body.taxonomyVerifiedAt || (botanicalProfile && botanicalProfile.taxonomyVerifiedAt) || null,
      therapeuticUses: req.body.therapeuticUses || (botanicalProfile && botanicalProfile.therapeuticUses) || [],
      rasa: req.body.rasa || (botanicalProfile && botanicalProfile.rasa) || [],
      virya: req.body.virya || (botanicalProfile && botanicalProfile.virya) || '',
      vipaka: req.body.vipaka || (botanicalProfile && botanicalProfile.vipaka) || '',
      guna: req.body.guna || (botanicalProfile && botanicalProfile.guna) || [],
      dosage: req.body.dosage || (botanicalProfile && botanicalProfile.dosage) || '',
      botanicalDescription: req.body.botanicalDescription || (botanicalProfile && botanicalProfile.description) || ''
    });

    res.status(201).json(newRM);
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        error: 'A raw material with the same name, unit, and category already exists.',
      });
    }
    sendInternalError(err, req, res);
  }
});

// PUT /api/raw-materials/:id — Update raw material definition
router.put('/:id', authorize('manufacturing:edit'), validate(schemas.rawMaterialSchema.partial()), idempotency, async (req, res) => {
  try {
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid raw material identifier' });
    const rawMaterialId = new mongoose.Types.ObjectId(req.params.id);
    const { name, unit, minReorder, category, materialType } = req.body;

    const existingRM = await RawMaterial.findById(req.params.id);
    if (!existingRM) return res.status(404).json({ error: 'Raw material not found' });

    let formattedName = existingRM.name;
    if (name !== undefined) {
      formattedName = name.trim().replace(/\s+/g, ' ').toUpperCase();
    }

    if (unit !== undefined && unit !== existingRM.unit) {
      const unitChangeReferences = await findRawMaterialReferences(existingRM._id);
      if (unitChangeReferences.length) {
        return res.status(409).json({
          error: 'Cannot change the unit while stock, purchasing, manufacturing, or historical records reference this raw material.',
          code: 'RAW_MATERIAL_UNIT_IN_USE',
          references: unitChangeReferences,
        });
      }
    }

    if (name !== undefined || unit !== undefined || category !== undefined) {
      const effectiveName = formattedName;
      const effectiveUnit = unit !== undefined ? unit : existingRM.unit;
      const effectiveCategory = category !== undefined ? category : existingRM.category;

      const duplicate = await RawMaterial.findDuplicateByName(effectiveName, {
        unit: effectiveUnit,
        category: effectiveCategory,
        excludeId: req.params.id
      });

      if (duplicate) {
        return res.status(409).json({
          error: `Another raw material "${duplicate.name}" with unit "${duplicate.unit}" and category "${duplicate.category}" already exists (SKU: ${duplicate.sku}).`,
          existingId: duplicate._id,
          existingSku: duplicate.sku,
          existingName: duplicate.name,
          existingUnit: duplicate.unit,
          existingCategory: duplicate.category
        });
      }
    }

    const updateFields = { ...req.body };
    if (name !== undefined) {
      updateFields.name = formattedName;
      const { generateRawMaterialSku } = require('../../utils/skuGenerator');
      let computedSku = generateRawMaterialSku(name);
      let skuConflict = await RawMaterial.findOne({ sku: computedSku, _id: { $ne: rawMaterialId } }).lean();
      let counter = 1;
      while (skuConflict) {
        computedSku = `${generateRawMaterialSku(name)}-${counter}`;
        skuConflict = await RawMaterial.findOne({ sku: computedSku, _id: { $ne: rawMaterialId } }).lean();
        counter++;
      }
      updateFields.sku = computedSku;
    }
    if (unit !== undefined) updateFields.unit = unit;
    if (minReorder !== undefined) updateFields.minReorder = Number(minReorder) || 0;
    if (category !== undefined) updateFields.category = category;
    if (materialType !== undefined) updateFields.materialType = materialType;
    if (updateFields.materialType === 'packaging') updateFields.category = 'Packaging';

    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid raw material identifier' });
    const updated = await RawMaterial.findById(rawMaterialId);
    if (!updated) return res.status(404).json({ error: 'Raw material not found' });
    Object.assign(updated, updateFields);
    await updated.save();
    res.json(updated);
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        error: 'A raw material with the same name, unit, and category already exists.',
      });
    }
    sendInternalError(err, req, res);
  }
});

// DELETE /api/raw-materials/:id — Delete raw material definition
router.delete('/:id', authorize('manufacturing:delete'), idempotency, async (req, res) => {
  try {
    const rawMaterial = await RawMaterial.findById(req.params.id);
    if (!rawMaterial) return res.status(404).json({ error: 'Raw material not found' });

    // Aggregate remaining stock quantity across all stock entries for this raw material
    const stockAgg = await RawMaterialEntry.aggregate([
      { $match: { rawMaterialId: new mongoose.Types.ObjectId(req.params.id) } },
      { $group: { _id: null, totalQty: { $sum: '$qty' } } }
    ]);
    const currentStock = stockAgg.length > 0 ? Number((stockAgg[0].totalQty || 0).toFixed(2)) : 0;

    // Safety rule: Raw material cannot be deleted if stock quantity > 0
    if (currentStock > 0) {
      return res.status(400).json({
        error: `Cannot delete raw material "${rawMaterial.name}". Remaining stock quantity is ${currentStock} ${rawMaterial.unit}. Stock must be 0 before deletion.`
      });
    }

    const rawMaterialId = rawMaterial._id;
    const blockingReferences = await findRawMaterialReferences(rawMaterialId);

    if (blockingReferences.length) {
      return res.status(409).json({
        error: 'Cannot delete raw material because historical or operational records still reference it.',
        code: 'RAW_MATERIAL_IN_USE',
        references: blockingReferences,
      });
    }

    const deleted = await RawMaterial.deleteOne({ _id: rawMaterialId });
    if (!deleted.deletedCount) return res.status(404).json({ error: 'Raw material not found' });

    if (req.io) {
      req.io.emit('raw_material_updated', { type: 'deleted', id: req.params.id });
    }
    res.json({ message: 'Raw material deleted successfully', id: req.params.id });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/raw-materials/entries — List all raw material stock entries (batches)
router.get('/entries', authorize('manufacturing:view'), entries.listEntries);

// GET /api/raw-materials/expiry-alerts — Get near-expiry raw materials
router.get('/expiry-alerts', authorize('manufacturing:view'), entries.listExpiryAlerts);

// POST /api/raw-materials/entries — Inward a batch of raw material (Raw material stock entry)
router.post('/entries', authorize('manufacturing:create'), validate(schemas.rawMaterialEntrySchema), idempotency, entries.createEntry);

// PATCH /api/raw-materials/entries/:id/qc-status — legacy endpoint retired to prevent QC bypass.
router.patch('/entries/:id/qc-status', authorize('manufacturing:qcApprove'), idempotency, entries.retiredQcStatus);

// POST /api/raw-materials/entries/:id/clean — Record cleaning/pre‑processing loss for a stock entry
router.post('/entries/:id/clean', authorize('manufacturing:edit'), validate(schemas.cleaningAdjustmentSchema), idempotency, entries.recordCleaning);

// DELETE /api/raw-materials/entries/:id — Void/Delete a stock entry
router.delete('/entries/:id', authorize('manufacturing:delete'), idempotency, validate(rmSchemas.voidEntry), entries.voidEntry);

// GET /api/raw-materials/:id/genealogy — Reverse trace: which finished batches used this raw material
router.get('/:id/genealogy', authorize('manufacturing:view'), async (req, res) => {
  try {
    const rawMaterial = await RawMaterial.findById(req.params.id);
    if (!rawMaterial) return res.status(404).json({ error: 'Raw material not found' });

    const BatchProduction = require('../../models/BatchProduction');
    const batches = await BatchProduction.find({
      'ingredientsConsumed.rawMaterialId': req.params.id
    })
      .populate('productId', 'name sku')
      .sort({ createdAt: -1 })
      .lean();

    const consumptions = batches.map(batch => {
      const relevant = batch.ingredientsConsumed.filter(
        ing => ing.rawMaterialId && ing.rawMaterialId.toString() === req.params.id
      );
      const totalConsumed = relevant.reduce((sum, ing) => sum + (ing.qtyConsumed || 0), 0);
      return {
        batchProductionId: batch._id,
        batchNo: batch.batchNo,
        productName: batch.productId ? batch.productId.name : 'Unknown',
        productSku: batch.productId ? batch.productId.sku : '',
        status: batch.status,
        totalConsumed,
        unit: rawMaterial.unit,
        startDate: batch.startDate,
        endDate: batch.endDate,
        plannedQty: batch.plannedQty,
        actualYieldQty: batch.actualYieldQty || 0,
        wasteQty: batch.wasteQty || 0,
        variancePercent: batch.variancePercent || 0
      };
    });

    res.json({
      rawMaterial: {
        _id: rawMaterial._id,
        name: rawMaterial.name,
        sku: rawMaterial.sku,
        unit: rawMaterial.unit,
        category: rawMaterial.category
      },
      totalBatchesUsedIn: consumptions.length,
      batches: consumptions
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/raw-materials/purchases — List purchases grouped by purchaseRef
router.get('/purchases/list', authorize('manufacturing:view'), purchases.listPurchases);

// POST /api/raw-materials/purchase — Create a bulk purchase (creates RawMaterialEntry records)
router.post('/purchase', authorize('manufacturing:create'), idempotency, validate(rmSchemas.purchase), purchases.createPurchase);

// POST /api/raw-materials/:id/adjust-stock — Adjust raw material stock level with audit reason
router.post('/:id/adjust-stock', authorize('manufacturing:edit'), idempotency, validate(rmSchemas.adjustStock), async (req, res) => {
  try {
    const { newStockLevel, reason, warehouseId, manufacturingUnitId } = req.body;
    if (newStockLevel === undefined || newStockLevel === null) {
      return res.status(400).json({ error: 'New stock level is required' });
    }
    const targetStock = Number(newStockLevel);
    if (isNaN(targetStock) || targetStock < 0) {
      return res.status(400).json({ error: 'New stock level must be a non-negative number' });
    }
    if (!reason || !reason.trim()) {
      return res.status(400).json({ error: 'Reason for adjustment is required' });
    }

    const result = await withTransaction(async session => {
      const rm = await RawMaterial.findById(req.params.id).session(session);
      if (!rm) throw Object.assign(new Error('Raw material not found'), { code: 'RAW_MATERIAL_NOT_FOUND' });
      const warehouse = await resolveRawMaterialWarehouse({ warehouseId, manufacturingUnitId, session });

      // Adjust one physical warehouse only; never silently rebalance stock across locations.
      const entries = await RawMaterialEntry.find({ rawMaterialId: req.params.id, warehouseId: warehouse._id }).sort({ expiryDate: 1, createdAt: 1 }).session(session);
      const currentStock = entries.reduce((s, e) => s + (e.qty || 0), 0);
      const diff = Number((targetStock - currentStock).toFixed(3));
      if (diff === 0) return { rm, currentStock, diff };

      if (diff < 0) {
        let toReduce = Math.abs(diff);
        for (const entry of entries) {
          if (toReduce <= 0.0001) break;
          const unreservedQty = Math.max(0, Number(entry.qty || 0) - Number(entry.reservedQty || 0));
          if (unreservedQty <= 0) continue;
          const reduce = Math.min(toReduce, unreservedQty);
          entry.qty = Number((Number(entry.qty || 0) - reduce).toFixed(3));
          entry.cleaningNotes = (entry.cleaningNotes ? entry.cleaningNotes + '\n' : '') + 'Stock Adjustment: -' + reduce + ' units on ' + new Date().toLocaleDateString() + ' Reason: ' + reason.trim();
          await entry.save({ session });
          toReduce -= reduce;
        }
        if (toReduce > 0.0001) throw Object.assign(new Error('Adjustment would reduce reserved or unavailable stock; release reservations or correct the count first'), { code: 'ADJUSTMENT_EXCEEDS_STOCK' });
      } else {
        // Keep unverified adjustment quantities separate from any QC-released lot.
        const adjustmentBatchNo = 'ADJ-' + new Date().toISOString().replace(/[-:.TZ]/g, '');
        await RawMaterialEntry.create([{
          rawMaterialId: rm._id, batchNo: adjustmentBatchNo, initialQty: diff, qty: diff,
          purchaseRate: 0, vendorName: 'Stock Adjustment - QC Pending',
          warehouseId: warehouse._id, warehouseName: warehouse.name, qcStatus: 'under_test',
          cleaningNotes: 'Positive stock adjustment pending QC on ' + new Date().toLocaleDateString() + ' Reason: ' + reason.trim()
        }], { session });
      }
      await RawMaterialLedger.create([{
        rawMaterialId: rm._id,
        warehouseId: warehouse._id,
        warehouseName: warehouse.name,
        type: 'ADJUSTMENT',
        qty: diff,
        balance: targetStock,
        reference: `ADJ:${rm._id}`,
        note: reason.trim(),
        movementKey: `${getFirmId() || 'firm'}:raw-adjust:${req.headers['idempotency-key'] || `${rm._id}:${Date.now()}`}`,
        createdBy: req.user?.name || 'System',
      }], { session });
      return { rm, currentStock, diff };
    });

    if (req.io) {
      req.io.emit('raw_material_updated', { type: 'stock_adjusted', id: result.rm._id });
    }
    await logAction({ action: 'RAW_MATERIAL_STOCK_ADJUSTED', description: `Adjusted raw-material stock by ${result.diff} units`, details: { id: result.rm._id, warehouseId, diff: result.diff, currentStock: result.currentStock, newStock: targetStock, reason: reason.trim() }, req });
    if (result.diff === 0) return res.json({ message: 'No adjustment needed', stockLevel: result.currentStock });
    res.json({ message: 'Stock adjusted successfully', diff: result.diff, currentStock: result.currentStock, newStock: targetStock });
  } catch (err) {
    const status = ['RAW_MATERIAL_NOT_FOUND','ADJUSTMENT_EXCEEDS_STOCK'].includes(err.code) ? 409 : 500;
    res.status(status).json({ error: safeMessage(err, 'Unable to complete the raw material operation'), code: err.code });
  }
});

module.exports = router;

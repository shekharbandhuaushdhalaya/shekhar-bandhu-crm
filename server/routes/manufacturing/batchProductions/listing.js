const express = require('express');
const BatchProduction = require('../../../models/BatchProduction');
const BillOfMaterials = require('../../../models/BillOfMaterials');
const Product = require('../../../models/Product');
const RawMaterial = require('../../../models/RawMaterial');
const RawMaterialEntry = require('../../../models/RawMaterialEntry');
const { authorize } = require('../../../middleware/authorize');
const { calculateBatchIngredientRequirement } = require('../../../utils/productionFormula');
const { calculateFormulationOutput } = require('../../../utils/productionFormula');
const { escapeRegex } = require('../../../utils/escapeRegex');
const { loadBatchPreviewReadData } = require('../../../services/batchProductionPreviewReadService');
const mongoose = require('mongoose');
const { resolveManufacturingWarehouse } = require('../../../services/manufacturingWarehouseService');
const { respondWithError } = require('../../../utils/httpErrors');
const { sendInternalError } = require('../../../utils/sendInternalError');

const router = express.Router();

// GET /api/batch-productions — List all batch production runs
// Supports ?limit=&skip=&status= for pagination and filtering
router.get('/', authorize('manufacturing:view'), async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    const hasLimit = req.query.limit !== undefined;
    const hasSkip = req.query.skip !== undefined;
    const limit = hasLimit ? Number(req.query.limit) : 0;
    const skip = hasSkip ? Number(req.query.skip) : 0;
    if ((hasLimit && (!Number.isSafeInteger(limit) || limit < 1 || limit > 500)) ||
        (hasSkip && (!Number.isSafeInteger(skip) || skip < 0)) ||
        (hasSkip && !hasLimit)) {
      return res.status(400).json({
        error: 'limit must be an integer from 1 to 500 and skip must be a non-negative integer used with limit',
        code: 'INVALID_BATCH_PAGINATION'
      });
    }
    const statusFilter = req.query.status;
    if (statusFilter !== undefined && (typeof statusFilter !== 'string' ||
        !['draft', 'in_progress', 'qc_hold', 'completed', 'cancelled', 'rejected'].includes(statusFilter))) {
      return res.status(400).json({ error: 'Invalid production batch status filter' });
    }
    const search = req.query.search;
    // Express 5's default simple query parser leaves bracket syntax as a
    // literal key (for example "search[$ne]") rather than a nested object.
    // Reject it explicitly so object/operator-shaped input is never ignored.
    if (Object.keys(req.query || {}).some(key => key.startsWith('search['))) {
      return res.status(400).json({ error: 'Batch search must be a plain text value', code: 'INVALID_BATCH_SEARCH' });
    }
    if (search !== undefined && (typeof search !== 'string' || !search.trim() || search.trim().length > 80)) {
      return res.status(400).json({ error: 'Batch search must be 1–80 characters', code: 'INVALID_BATCH_SEARCH' });
    }
    const filter = statusFilter ? { status: { $eq: statusFilter } } : {};
    if (typeof search === 'string') filter.batchNo = { $regex: escapeRegex(search.trim()), $options: 'i' };
    let query = BatchProduction.find(filter)
      .select('-bomSnapshot.stages')
      .populate('productId', 'name sku size packing')
      .populate('ingredientsConsumed.rawMaterialId', 'name sku unit')
      .sort({ createdAt: -1 });
    // Apply pagination while this is still a Mongoose query; lean() returns
    // the execution promise and must therefore be called after query options.
    if (limit > 0) query = query.skip(skip).limit(limit);
    const batches = await query.lean();
    const total = await BatchProduction.countDocuments(filter);
    const { canSeeInventoryValue, stripManufacturingValues } = require('../../../utils/valueVisibility');
    const visible = (await canSeeInventoryValue(req)) ? batches : stripManufacturingValues(batches);
    if (limit > 0) {
      res.json({ data: visible, total, limit, skip });
    } else {
      res.json(visible);
    }
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/batch-productions/preview — Calculate dry-run projected raw material consumption before starting batch
router.get('/preview', authorize('manufacturing:view'), async (req, res) => {
  try {
    const { productId, plannedQty, bomId, manufacturingUnitId } = req.query;
    if (typeof productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(productId) ||
        (bomId !== undefined && (typeof bomId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(bomId))) ||
        typeof plannedQty !== 'string' || !/^[0-9]+(?:\.[0-9]+)?$/.test(plannedQty) || !Number.isFinite(Number(plannedQty)) || Number(plannedQty) <= 0 ||
        (manufacturingUnitId !== undefined && (typeof manufacturingUnitId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(manufacturingUnitId)))) {
      return res.status(400).json({ error: 'Valid productId, optional bomId and manufacturing unit, and positive plannedQty are required' });
    }

    const prod = await Product.findById(productId);
    if (!prod) return res.status(404).json({ error: 'Product not found' });

    let bom;
    if (bomId) {
      bom = await BillOfMaterials.findById(new mongoose.Types.ObjectId(bomId));
    } else {
      bom = await BillOfMaterials.findOne({ productId, isDefault: true }) || await BillOfMaterials.findOne({ productId });
    }
    if (!bom) return res.status(404).json({ error: `No Bill of Materials recipe found for ${prod.name}` });

    const valPlanned = Number(plannedQty);
    if (!Number.isFinite(valPlanned) || valPlanned <= 0) {
      return res.status(400).json({ error: 'plannedQty must be a positive number' });
    }
    if (String(bom.productId) !== String(productId)) {
      return res.status(400).json({ error: 'Selected recipe does not belong to the selected product' });
    }
    const FORMULATION_BASIS = Number(bom.formulationBasis || 100);
    let formulationOutput;
    try {
      formulationOutput = calculateFormulationOutput({
        plannedQty: valPlanned,
        formulationBasis: FORMULATION_BASIS,
        formulationBasisUnit: bom.formulationBasisUnit || 'ml',
        productSize: prod.size
      });
    } catch (error) {
      return respondWithError(res, error, req, { message: 'Unable to complete the production batch request' });
    }

    const projectedConsumption = [];
    let isStockSufficient = true;
    const previewReadData = await loadBatchPreviewReadData({
      ingredients: bom.ingredients || [],
      manufacturingUnitId,
      models: { RawMaterial, RawMaterialEntry },
      resolveManufacturingWarehouse
    });

    for (const ing of (bom.ingredients || [])) {
      const rawMaterialId = String(ing.rawMaterialId || '').toLowerCase();
      const rm = previewReadData.materialsById.get(rawMaterialId);
      if (!rm) continue;

      const isPackaging = ing.itemType === 'packaging' ||
        rm.materialType === 'packaging' || rm.category === 'Packaging' ||
        rm.category === 'Packaging Material' || ing.isPrintedMaterial === true;
      const qtyNeeded = calculateBatchIngredientRequirement({
        qtyRequired: Number(ing.qtyRequired || 0),
        isPackaging,
        plannedQty: valPlanned,
        formulationScale: formulationOutput.scale
      });
      const totalAvailable = previewReadData.availableQtyByMaterialId.get(rawMaterialId) || 0;

      const isSufficient = totalAvailable >= qtyNeeded;
      if (!isSufficient) isStockSufficient = false;

      projectedConsumption.push({
        rawMaterialId: rm._id,
        rawMaterialName: rm.name,
        unit: rm.unit || 'Kg',
        qtyNeeded: Number(qtyNeeded.toFixed(2)),
        totalAvailable: Number(totalAvailable.toFixed(2)),
        isSufficient,
        shortage: isSufficient ? 0 : Number((qtyNeeded - totalAvailable).toFixed(2))
      });
    }

    res.json({
      productName: prod.name,
      recipeName: bom.recipeName || 'Default Recipe',
      plannedQty: valPlanned,
      formulationOutputQty: formulationOutput.outputQty,
      formulationOutputUnit: formulationOutput.outputUnit,
      isStockSufficient,
      ingredients: projectedConsumption
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;

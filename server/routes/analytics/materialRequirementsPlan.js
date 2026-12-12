const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const Product = require('../../models/Product');
const RawMaterial = require('../../models/RawMaterial');
const RawMaterialEntry = require('../../models/RawMaterialEntry');
const BillOfMaterials = require('../../models/BillOfMaterials');
const ProductionPlan = require('../../models/ProductionPlan');
const Warehouse = require('../../models/Warehouse');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { computeDemandForecast } = require('./demandForecasting');
const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const { sendInternalError } = require('../../utils/sendInternalError');

const mrpSchemas = {
  createPlans: z.object({
    productIds: z.array(z.string()).optional(),
  }).passthrough(),
};

const router = express.Router();

// GET /api/analytics/material-requirements-plan — Material Requirements Plan (MRP) calculation
router.get('/', authorize('report:view'), async (req, res) => {
  try {
    const forecasts = await computeDemandForecast();
    const shortfallProducts = forecasts.filter(f => f.reorderRecommended && f.recommendedReorderQtyBoxes > 0);

    // Map rawMaterialId -> { rawMaterialId, requiredForProduction, drivenByProducts: Map<productId, obj> }
    const rmRequirements = new Map();

    for (const sp of shortfallProducts) {
      const pId = sp.productId ? sp.productId.toString() : null;
      if (!pId) continue;

      const shortfallUnits = sp.recommendedReorderQtyBoxes;

      // Find primary/default active BOM for the product
      let bom = await BillOfMaterials.findOne({ productId: pId, isDefault: true, isActive: true }).lean();
      if (!bom) {
        bom = await BillOfMaterials.findOne({ productId: pId, isActive: true }).lean();
      }

      if (!bom || !Array.isArray(bom.ingredients)) continue;

      const formulationBasis = bom.formulationBasis || 100;

      for (const ing of bom.ingredients) {
        // Scope strictly to formulation-type ingredients
        if (ing.itemType && ing.itemType !== 'formulation') continue;
        const rmId = ing.rawMaterialId ? ing.rawMaterialId.toString() : null;
        if (!rmId) continue;

        const qtyReq = ing.qtyRequired || 0;
        const requiredQtyForProduct = Number((qtyReq * (shortfallUnits / formulationBasis)).toFixed(4));

        if (!rmRequirements.has(rmId)) {
          rmRequirements.set(rmId, {
            rawMaterialId: rmId,
            requiredForProduction: 0,
            drivenByProductsMap: new Map()
          });
        }

        const rmData = rmRequirements.get(rmId);
        rmData.requiredForProduction += requiredQtyForProduct;

        if (!rmData.drivenByProductsMap.has(pId)) {
          rmData.drivenByProductsMap.set(pId, {
            productId: sp.productId,
            productName: sp.productName,
            shortfallUnits,
            requiredQtyForProduct: 0
          });
        }

        const prodDriven = rmData.drivenByProductsMap.get(pId);
        prodDriven.requiredQtyForProduct = Number((prodDriven.requiredQtyForProduct + requiredQtyForProduct).toFixed(4));
      }
    }

    // Fetch all RawMaterials to include those with stock below minReorder.
    // Load their approved lots in one tenant-scoped query instead of issuing one
    // RawMaterialEntry.find() per material (an N+1 read pattern).
    const allRawMaterials = await RawMaterial.find({}).lean();
    const entriesByRawMaterial = new Map();
    if (allRawMaterials.length > 0) {
      const rawMaterialIds = allRawMaterials.map(rm => rm._id);
      const approvedEntries = await RawMaterialEntry.find({
        rawMaterialId: { $in: rawMaterialIds },
        qcStatus: 'approved'
      }).sort({ createdAt: -1 }).lean();

      for (const entry of approvedEntries) {
        const entryRawMaterialId = entry.rawMaterialId ? entry.rawMaterialId.toString() : '';
        if (!entriesByRawMaterial.has(entryRawMaterialId)) entriesByRawMaterial.set(entryRawMaterialId, []);
        entriesByRawMaterial.get(entryRawMaterialId).push(entry);
      }
    }

    const now = new Date();
    const suggestions = [];

    for (const rm of allRawMaterials) {
      const rmId = rm._id.toString();
      const reqData = rmRequirements.get(rmId);
      const requiredForProduction = reqData ? Number(reqData.requiredForProduction.toFixed(4)) : 0;
      const minReorderThreshold = rm.minReorder || 0;

      // Entries are grouped from a single descending-createdAt query, preserving
      // the prior per-material lot order and preferred-vendor selection.
      const entries = entriesByRawMaterial.get(rmId) || [];
      let currentAvailableStock = 0;
      let preferredVendor = { vendorId: null, vendorName: '' };

      for (const entry of entries) {
        // Exclude expired lots
        if (entry.expiryDate && new Date(entry.expiryDate) < now) continue;

        const availableInLot = Math.max(0, (entry.qty || 0) - (entry.reservedQty || 0));
        currentAvailableStock += availableInLot;

        if (!preferredVendor.vendorId && !preferredVendor.vendorName && (entry.vendorId || entry.vendorName)) {
          preferredVendor = {
            vendorId: entry.vendorId || null,
            vendorName: entry.vendorName || ''
          };
        }
      }

      currentAvailableStock = Number(currentAvailableStock.toFixed(4));

      // Formula: max(0, requiredForProduction - availableStock, minReorder - availableStock)
      const prodShortfall = requiredForProduction - currentAvailableStock;
      const safetyShortfall = minReorderThreshold - currentAvailableStock;
      const suggestedPurchaseQty = Number(Math.max(0, prodShortfall, safetyShortfall).toFixed(4));

      // Only include raw materials that either have production demand OR have a suggested purchase quantity
      if (requiredForProduction > 0 || suggestedPurchaseQty > 0) {
        const drivenByProducts = reqData ? Array.from(reqData.drivenByProductsMap.values()) : [];

        suggestions.push({
          rawMaterialId: rm._id,
          rawMaterialName: rm.name,
          unit: rm.unit || 'kg',
          category: rm.category || 'General',
          requiredForProduction,
          currentAvailableStock,
          minReorderThreshold,
          suggestedPurchaseQty,
          drivenByProducts,
          preferredVendor
        });
      }
    }

    // Sort suggestions descending by suggestedPurchaseQty, then requiredForProduction
    suggestions.sort((a, b) => b.suggestedPurchaseQty - a.suggestedPurchaseQty || b.requiredForProduction - a.requiredForProduction);

    res.json({
      generatedAt: new Date().toISOString(),
      suggestions
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/analytics/material-requirements-plan/create-production-plans — Create draft production plans for shortfall products
router.post('/create-production-plans', authorize('manufacturing:create'), idempotency, validate(mrpSchemas.createPlans), async (req, res) => {
  try {
    const { productIds } = req.body;
    const forecasts = await computeDemandForecast();

    let targetProducts = [];
    if (Array.isArray(productIds) && productIds.length > 0) {
      const idSet = new Set(productIds.map(id => id.toString()));
      targetProducts = forecasts.filter(f => idSet.has(f.productId.toString()) && f.reorderRecommended && f.recommendedReorderQtyBoxes > 0);
    } else {
      targetProducts = forecasts.filter(f => f.reorderRecommended && f.recommendedReorderQtyBoxes > 0);
    }

    if (targetProducts.length === 0) {
      return res.status(400).json({ error: 'No valid shortfall products found to generate production plans.' });
    }

    // Resolve required master data before writing any plans, preventing partial
    // plan creation when a selected product has no active recipe.
    const defaultWh = await Warehouse.findOne({ isDefault: true }).lean() ||
      await Warehouse.findOne().lean();
    if (!defaultWh?._id) {
      return res.status(422).json({ error: 'A manufacturing warehouse must be configured before creating production plans.', code: 'MRP_WAREHOUSE_REQUIRED' });
    }

    const targetsWithBom = [];
    const missingBomProducts = [];
    for (const target of targetProducts) {
      const productId = target.productId.toString();
      const bom = await BillOfMaterials.findOne({ productId, isDefault: true, isActive: true }).lean() ||
        await BillOfMaterials.findOne({ productId, isActive: true }).lean();
      if (!bom || !Array.isArray(bom.ingredients) || bom.ingredients.length === 0) {
        missingBomProducts.push({ productId, productName: target.productName });
        continue;
      }
      targetsWithBom.push({ target, bom });
    }
    if (missingBomProducts.length) {
      return res.status(422).json({
        error: 'Active bill of materials are required for every selected product; no production plans were created.',
        code: 'MRP_BOM_REQUIRED',
        products: missingBomProducts
      });
    }

    const whId = defaultWh._id;
    const whName = defaultWh.name;
    const createdPlans = [];
    const currentYear = new Date().getFullYear();
    const fy = `${currentYear % 100}-${(currentYear + 1) % 100}`;

    for (const { target: tp, bom } of targetsWithBom) {
      const planNo = await generateAtomicDocumentNumber(`productionPlanNo_${fy}`, `PLN/${fy}/`, 5);
      const plannedQty = tp.recommendedReorderQtyBoxes;

      const plan = await ProductionPlan.create({
        planNo,
        title: `MRP Plan - ${tp.productName}`,
        manufacturingUnitId: whId,
        manufacturingUnitName: whName,
        startDate: new Date(),
        endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        plannedBatches: [
          {
            productId: tp.productId,
            productName: tp.productName,
            plannedQty,
            targetBatchNo: '',
            estimatedDays: 7,
            bomId: bom._id,
            bomSnapshot: {
              recipeName: bom.recipeName || 'Standard Recipe',
              recipeUpdatedAt: bom.updatedAt || new Date(),
              formulationBasis: bom.formulationBasis || 100,
              formulationBasisUnit: bom.formulationBasisUnit || '',
              formulationOutputQty: bom.formulationOutputQty ?? null,
              formulationOutputUnit: bom.formulationOutputUnit || '',
              formulationStandardRef: bom.formulationStandardRef || '',
              ingredients: (bom.ingredients || []).map(ingredient => ({
                rawMaterialId: ingredient.rawMaterialId,
                qtyRequired: ingredient.qtyRequired,
                itemType: ingredient.itemType || 'formulation',
                stageName: ingredient.stageName || '',
                isPrintedMaterial: Boolean(ingredient.isPrintedMaterial)
              })),
              stages: (bom.stages || []).map(stage => ({
                name: stage.name,
                targetDurationHours: stage.targetDurationHours
              })),
              overheadCost: bom.overheadCost || 0
            }
          }
        ],
        rawMaterialSufficiencyStatus: 'not_checked',
        shortageDetails: [],
        status: 'draft',
        plannerName: req.user ? req.user.name : 'MRP System',
        notes: `Auto-generated from Material Requirements Plan based on projected demand shortfall of ${plannedQty} boxes.`
      });

      createdPlans.push(plan);
    }

    res.status(201).json({
      message: `Created ${createdPlans.length} draft production plan(s).`,
      count: createdPlans.length,
      plans: createdPlans
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;

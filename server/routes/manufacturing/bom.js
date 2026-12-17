const express = require('express');
const mongoose = require('mongoose');
const BillOfMaterials = require('../../models/BillOfMaterials');
const Product = require('../../models/Product');
const RawMaterial = require('../../models/RawMaterial');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const { sendInternalError } = require('../../utils/sendInternalError');
const { BusinessError } = require('../../utils/httpErrors');
const router = express.Router();

// GET /api/bom — List all BOM formulations
router.get('/', authorize('manufacturing:view'), async (req, res) => {
  try {
    const unsupportedKey = Object.keys(req.query).find(key => !['page', 'limit'].includes(key));
    if (unsupportedKey) return res.status(400).json({ error: `Unsupported BOM filter: ${unsupportedKey}`, code: 'INVALID_BOM_FILTER' });
    const isPaginated = req.query.page !== undefined || req.query.limit !== undefined;
    let page = 1, limit = 50;
    if (isPaginated) {
      const pageValue = req.query.page === undefined ? '1' : req.query.page;
      const limitValue = req.query.limit === undefined ? '50' : req.query.limit;
      if (typeof pageValue !== 'string' || !/^[1-9]\d*$/.test(pageValue) ||
          typeof limitValue !== 'string' || !/^[1-9]\d*$/.test(limitValue) ||
          !Number.isSafeInteger(Number(pageValue)) || !Number.isSafeInteger(Number(limitValue)) || Number(limitValue) > 100) {
        return res.status(400).json({ error: 'page and limit must be positive integers; limit cannot exceed 100', code: 'INVALID_BOM_PAGINATION' });
      }
      page = Number(pageValue); limit = Number(limitValue);
    }
    let query = BillOfMaterials.find({})
      .populate('productId', 'name sku size')
      .populate('ingredients.rawMaterialId', 'name sku unit materialType packagingType materialGrade specification category');
    if (!isPaginated) return res.json(await query.lean());
    query = query.skip((page - 1) * limit).limit(limit);
    const [boms, total] = await Promise.all([query.lean(), BillOfMaterials.countDocuments({})]);
    res.json({ data: boms, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/bom/:productId — Get BOM formulation for a specific product
router.get('/:productId', authorize('manufacturing:view'), async (req, res) => {
  try {
    const { all } = req.query;
    if (all === 'true') {
      const boms = await BillOfMaterials.find({ productId: req.params.productId })
        .populate('productId', 'name sku size')
        .populate('ingredients.rawMaterialId', 'name sku unit materialType packagingType materialGrade specification category')
        .lean();
      return res.json(boms);
    }

    let bom = await BillOfMaterials.findOne({ productId: req.params.productId, isDefault: true })
      .populate('productId', 'name sku size')
      .populate('ingredients.rawMaterialId', 'name sku unit materialType packagingType materialGrade specification category')
      .lean();
    if (!bom) {
      bom = await BillOfMaterials.findOne({ productId: req.params.productId })
        .populate('productId', 'name sku size')
        .populate('ingredients.rawMaterialId', 'name sku unit materialType packagingType materialGrade specification category')
        .lean();
    }
    if (!bom) return res.status(404).json({ error: 'Formulation not configured for this product' });
    res.json(bom);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/bom — Configure a BOM formulation
router.post('/', authorize('manufacturing:create'), validate(schemas.bomSchema), idempotency, async (req, res) => {
  try {
    const { productId, recipeName, isDefault, batchYieldSize, ingredients, isActive, productionNotes, overheadCost, stages, defaultProductionType, defaultJobWorkMode, defaultPackagingMode, defaultJobWorkerId, formulationBasis, formulationBasisUnit } = req.body;
    if (typeof productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(productId) ||
        !batchYieldSize || !Array.isArray(ingredients) || ingredients.length === 0 ||
        ingredients.some(ing => !ing || typeof ing.rawMaterialId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(ing.rawMaterialId))) {
      return res.status(400).json({ error: 'Missing required formulation fields' });
    }

    const productObjectId = new mongoose.Types.ObjectId(productId);
    const prod = await Product.findById(productObjectId);
    if (!prod) return res.status(404).json({ error: 'Finished product not found' });

    // Validate ingredients list
    const validatedIngredients = ingredients.map(ing => {
      const qty = Number(ing.qtyRequired);
      if (!ing.rawMaterialId || isNaN(qty) || qty <= 0) {
        throw new BusinessError('Invalid ingredient structure or quantity');
      }
      return {
        rawMaterialId: ing.rawMaterialId,
        qtyRequired: qty,
        itemType: ing.itemType === 'packaging' || ing.itemType === 'formulation'
          ? ing.itemType
          : 'formulation',
        stageName: ing.stageName || '',
        isPrintedMaterial: !!ing.isPrintedMaterial
      };
    });

    // Packaging is a first-class BOM component. If an older client omits itemType,
    // derive it from the material master so bottles, caps, labels, cartons, etc.
    // are still deducted as packaging rather than formulation ingredients.
    const materialIds = validatedIngredients.map(i => new mongoose.Types.ObjectId(i.rawMaterialId));
    const materialDocs = await RawMaterial.find({ _id: { $in: materialIds } }).limit(materialIds.length)
      .select('_id materialType category')
      .lean();
    const materialMap = new Map(materialDocs.map(m => [m._id.toString(), m]));
    validatedIngredients.forEach(ing => {
      const mat = materialMap.get(ing.rawMaterialId.toString());
      if (mat && (mat.materialType === 'packaging' || mat.category === 'Packaging' || mat.category === 'Packaging Material')) {
        ing.itemType = 'packaging';
      }
    });

    // Validate stages list if provided
    let validatedStages = undefined;
    if (stages && Array.isArray(stages)) {
      validatedStages = stages.map(st => {
        if (!st.name) throw new BusinessError('Stage name is required');
        const duration = Number(st.targetDurationDays);
        if (isNaN(duration) || duration <= 0) throw new BusinessError('Stage target duration must be a positive number');
        return {
          name: st.name.trim(),
          targetDurationHours: duration
        };
      });
    }

    const name = (recipeName || 'Standard Recipe').trim();
    const isDef = isDefault || false;

    // Check if BOM already exists for this product and name
    let bom = await BillOfMaterials.findOne({ productId: { $eq: productObjectId }, recipeName: { $eq: name } });
    const yieldBase = Number(batchYieldSize) && Number(batchYieldSize) > 0 ? Number(batchYieldSize) : 100;
    if (bom) {
      // Update existing BOM
      bom.batchYieldSize = yieldBase;
      bom.ingredients = validatedIngredients;
      bom.isDefault = isDef;
      if (isActive !== undefined) bom.isActive = isActive;
      if (productionNotes !== undefined) bom.productionNotes = productionNotes;
      if (overheadCost !== undefined) bom.overheadCost = Number(overheadCost);
      if (validatedStages !== undefined) bom.stages = validatedStages;
      if (formulationBasis !== undefined) bom.formulationBasis = Number(formulationBasis) || 100;
      if (formulationBasisUnit !== undefined) bom.formulationBasisUnit = formulationBasisUnit || 'ml';
      if (defaultProductionType !== undefined) bom.defaultProductionType = defaultProductionType;
      if (defaultJobWorkMode !== undefined) bom.defaultJobWorkMode = defaultJobWorkMode;
      if (defaultPackagingMode !== undefined) bom.defaultPackagingMode = defaultPackagingMode;
      if (defaultJobWorkerId !== undefined) bom.defaultJobWorkerId = defaultJobWorkerId || null;
      await bom.save();
    } else {
      bom = await BillOfMaterials.create({
        productId,
        recipeName: name,
        isDefault: isDef,
        batchYieldSize: yieldBase,
        ingredients: validatedIngredients,
        isActive: isActive !== undefined ? isActive : true,
        productionNotes: productionNotes || '',
        overheadCost: overheadCost !== undefined ? Number(overheadCost) : 0,
        formulationBasis: Number(formulationBasis) || 100,
        formulationBasisUnit: formulationBasisUnit || 'ml',
        stages: validatedStages || [],
        defaultProductionType: defaultProductionType || 'in_house',
        defaultJobWorkMode: defaultJobWorkMode || 'none',
        defaultPackagingMode: defaultPackagingMode || 'self_packed',
        defaultJobWorkerId: defaultJobWorkerId || null
      });
    }

    // Toggle defaults
    if (bom.isDefault) {
      await BillOfMaterials.updateMany(
        { productId: { $eq: productObjectId }, _id: { $ne: bom._id } },
        { $set: { isDefault: false } }
      );
    }
    // Automatically update Product's ingredients field with percentage proportions (formulation materials only)
    const populatedBom = await BillOfMaterials.findById(bom._id).populate('ingredients.rawMaterialId', 'name category');
    if (populatedBom && populatedBom.ingredients && populatedBom.ingredients.length > 0) {
      const formulationIngredients = populatedBom.ingredients.filter(ing => {
        const mat = ing.rawMaterialId;
        const isPkg = ing.itemType === 'packaging' || (mat && (mat.materialType === 'packaging' || mat.category === 'Packaging' || mat.category === 'Packaging Material'));
        return !isPkg;
      });
      const totalQty = formulationIngredients.reduce((sum, ing) => sum + (ing.qtyRequired || 0), 0);
      if (totalQty > 0) {
        const ingredientsString = formulationIngredients
          .map(ing => {
            const pct = ((ing.qtyRequired / totalQty) * 100).toFixed(1);
            const name = ing.rawMaterialId ? ing.rawMaterialId.name : 'Unknown Material';
            return `${name} (${pct}%)`;
          })
          .join(', ');
        prod.ingredients = ingredientsString;
        await prod.save();
      } else {
        prod.ingredients = '';
        await prod.save();
      }
    }

    if (req.io) {
      req.io.emit('bom_updated', { type: 'created', id: bom._id });
    }
    res.status(201).json(bom);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// DELETE /api/bom/:id — Delete BOM formulation
router.delete('/:id', authorize('manufacturing:delete'), idempotency, async (req, res) => {
  try {
    const deleted = await BillOfMaterials.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Formulation not found' });
    if (req.io) {
      req.io.emit('bom_updated', { type: 'deleted', id: req.params.id });
    }
    res.json({ message: 'Formulation deleted successfully', id: req.params.id });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;

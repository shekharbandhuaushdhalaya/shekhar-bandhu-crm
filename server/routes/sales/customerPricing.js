const express = require('express');
const { z } = require('zod');
const CustomerPricing = require('../../models/CustomerPricing');
const Product = require('../../models/Product');
const RawMaterial = require('../../models/RawMaterial');
const Customer = require('../../models/Customer');
const { authorize } = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const idempotency = require('../../middleware/idempotency');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');

const pricingMatrixSchemas = {
  tradeMatrix: z.object({}).passthrough(),
};

const router = express.Router();

// Helper: Calculate effective pricing for an item based on customer rules & quantity
function calculateEffectivePricing(rule, standardPrice, qty) {
  let effectiveRate = standardPrice;
  let effectiveDiscountPercent = 0;
  let pricingSource = 'standard';
  let appliedTier = null;

  if (rule) {
    // Check if promotional validity expired
    if (rule.validUntil && new Date(rule.validUntil) < new Date()) {
      return {
        standardPrice,
        effectiveRate,
        effectiveDiscountPercent,
        finalUnitPrice: standardPrice,
        pricingSource: 'expired',
        appliedTier: null
      };
    }

    // 1. Base custom rate or base discount percent
    if (rule.customRate !== null && rule.customRate !== undefined) {
      effectiveRate = rule.customRate;
      pricingSource = 'custom_rate';
    }
    if (rule.discountPercent > 0) {
      effectiveDiscountPercent = rule.discountPercent;
      pricingSource = 'custom_discount';
    }

    // 2. Volume Tiers Evaluation (highest matching minQty <= qty)
    if (rule.volumeTiers && rule.volumeTiers.length > 0) {
      const sortedTiers = [...rule.volumeTiers].sort((a, b) => b.minQty - a.minQty);
      const matchingTier = sortedTiers.find(t => qty >= t.minQty);

      if (matchingTier) {
        appliedTier = matchingTier;
        pricingSource = 'volume_tier';
        if (matchingTier.fixedRate !== null && matchingTier.fixedRate !== undefined) {
          effectiveRate = matchingTier.fixedRate;
        }
        if (matchingTier.discountPercent > 0) {
          effectiveDiscountPercent = matchingTier.discountPercent;
        }
      }
    }
  }

  // Final line rate after applying effective discount %
  const finalUnitPrice = Number((effectiveRate * (1 - effectiveDiscountPercent / 100)).toFixed(2));

  return {
    standardPrice,
    effectiveRate,
    effectiveDiscountPercent,
    finalUnitPrice,
    pricingSource,
    appliedTier
  };
}

const DEFAULT_TRADE_MATRIX = {
  super_stockist: 45,
  distributor: 35,
  retailer: 20,
  hospital: 15,
  direct: 0,
  other: 0
};

// A firm's saved matrix may predate a category, so resolve against the defaults.
const resolveTradeMatrix = saved => ({ ...DEFAULT_TRADE_MATRIX, ...(saved || {}) });

// GET /api/customer-pricing/trade-matrix — Retrieve trade category discount matrix
router.get('/trade-matrix', authorize('pricing:view'), async (req, res) => {
  try {
    const SystemSettings = require('../../models/SystemSettings');
    const settings = await SystemSettings.findOne().lean() || {};
    res.json(resolveTradeMatrix(settings.tradeDiscountMatrix));
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/customer-pricing/trade-matrix — Update trade category discount matrix
router.post('/trade-matrix', authorize('pricing:edit'), idempotency, validate(pricingMatrixSchemas.tradeMatrix), async (req, res) => {
  try {
    const SystemSettings = require('../../models/SystemSettings');
    const matrix = req.body;
    let settings = await SystemSettings.findOne();
    if (!settings) {
      settings = new SystemSettings({});
    }
    settings.tradeDiscountMatrix = resolveTradeMatrix(matrix);
    await settings.save();
    res.json({ success: true, tradeDiscountMatrix: settings.tradeDiscountMatrix });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/customer-pricing/resolve — Resolution engine for billing UI auto-fill
router.post('/resolve', authorize('pricing:view'), validate(schemas.pricingResolveSchema), async (req, res) => {
  try {
    const { customerId, items } = req.body;
    if (typeof customerId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(customerId) ||
        !Array.isArray(items) || items.some(item => !item || !(
          (typeof item.productId === 'string' && /^[a-fA-F0-9]{24}$/.test(item.productId)) ||
          (typeof item.rawMaterialId === 'string' && /^[a-fA-F0-9]{24}$/.test(item.rawMaterialId))
        ) || (item.qty !== undefined && (!Number.isFinite(Number(item.qty)) || Number(item.qty) <= 0)))) {
      return res.status(400).json({ error: 'Customer pricing requires valid customer, item and quantity values' });
    }

    const customer = await Customer.findOne({ _id: { $eq: customerId } }).lean();
    const customerDefaultDiscount = customer ? (customer.discountPercent || 0) : 0;
    const tradeCategory = customer ? (customer.tradeCategory || 'distributor') : 'distributor';

    const SystemSettings = require('../../models/SystemSettings');
    const settings = await SystemSettings.findOne().lean() || {};
    const tradeMatrix = resolveTradeMatrix(settings.tradeDiscountMatrix);

    const categoryDiscount = customer && customer.tradeDiscountOverride !== null && customer.tradeDiscountOverride !== undefined
      ? customer.tradeDiscountOverride
      : (tradeMatrix[tradeCategory] !== undefined ? tradeMatrix[tradeCategory] : (tradeMatrix.direct ?? 0));

    const productIds = items.filter(item => item.productId).map(item => item.productId);
    const rawMaterialIds = items.filter(item => item.rawMaterialId).map(item => item.rawMaterialId);

    // One read per collection instead of two per line item: a fifty-line quote
    // used to cost a hundred round trips.
    const [products, rawMaterials, rules] = await Promise.all([
      productIds.length ? Product.find({ _id: { $in: productIds } }).lean() : [],
      rawMaterialIds.length ? RawMaterial.find({ _id: { $in: rawMaterialIds } }).lean() : [],
      CustomerPricing.find({
        customerId: { $eq: customerId },
        $or: [
          { productId: { $in: productIds } },
          { rawMaterialId: { $in: rawMaterialIds } },
        ],
      }).lean(),
    ]);

    const productById = new Map(products.map(product => [String(product._id), product]));
    const rawMaterialById = new Map(rawMaterials.map(rawMaterial => [String(rawMaterial._id), rawMaterial]));
    const ruleByProduct = new Map();
    const ruleByRawMaterial = new Map();
    for (const rule of rules) {
      if (rule.productId) ruleByProduct.set(String(rule.productId), rule);
      if (rule.rawMaterialId) ruleByRawMaterial.set(String(rule.rawMaterialId), rule);
    }

    const resolvedItems = items.map(item => {
      const { productId, rawMaterialId, qty = 1 } = item;
      let rule = null;
      let standardPrice = 0;
      let itemName = '';
      let itemCode = '';
      let unit = '';

      if (productId) {
        rule = ruleByProduct.get(String(productId)) || null;
        const prod = productById.get(String(productId));
        if (prod) {
          standardPrice = prod.price || prod.mrp || 0;
          itemName = prod.name;
          itemCode = prod.sku;
          unit = prod.unit || 'pcs';
        }
      } else if (rawMaterialId) {
        rule = ruleByRawMaterial.get(String(rawMaterialId)) || null;
        const rm = rawMaterialById.get(String(rawMaterialId));
        if (rm) {
          standardPrice = 0;
          itemName = rm.name;
          itemCode = rm.sku;
          unit = rm.unit || 'kg';
        }
      }

      const pricing = calculateEffectivePricing(rule, standardPrice, Number(qty));

      // Fallback to customer Trade Category Discount Matrix if no specific product rule discount applied
      if (!rule && pricing.effectiveDiscountPercent === 0) {
        const effectiveDisc = categoryDiscount > 0 ? categoryDiscount : customerDefaultDiscount;
        if (effectiveDisc > 0) {
          pricing.effectiveDiscountPercent = effectiveDisc;
          pricing.pricingSource = categoryDiscount > 0 ? 'trade_category_matrix' : 'customer_default_discount';
          pricing.finalUnitPrice = Number((pricing.effectiveRate * (1 - effectiveDisc / 100)).toFixed(2));
        }
      }

      return {
        productId: productId || null,
        rawMaterialId: rawMaterialId || null,
        name: itemName,
        sku: itemCode,
        unit,
        qty: Number(qty),
        standardPrice: pricing.standardPrice,
        effectiveRate: pricing.effectiveRate,
        discountPercent: pricing.effectiveDiscountPercent,
        finalUnitPrice: pricing.finalUnitPrice,
        totalAmount: Number((pricing.finalUnitPrice * Number(qty)).toFixed(2)),
        pricingSource: pricing.pricingSource,
        appliedTier: pricing.appliedTier,
        appliedTradeCategory: tradeCategory
      };
    });

    res.json({
      customerId,
      customerDefaultDiscount,
      tradeCategory,
      appliedCategoryDiscount: categoryDiscount,
      items: resolvedItems
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/customer-pricing/:customerId — Get all special pricing rules for a customer
router.get('/:customerId', authorize('pricing:view'), async (req, res) => {
  try {
    if (typeof req.params.customerId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.customerId)) return res.status(400).json({ error: 'Invalid customer identifier' });
    const pricing = await CustomerPricing.find({ customerId: { $eq: req.params.customerId } })
      .populate('productId', 'name sku mrp price category unit')
      .populate('rawMaterialId', 'name sku unit category')
      .lean();
    res.json(pricing);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// PUT /api/customer-pricing/:customerId — Upsert customer pricing rule for product or raw material
router.put('/:customerId', authorize('pricing:edit'), validate(schemas.customerPricingSchema), idempotency, async (req, res) => {
  try {
    const parsedPricing = schemas.customerPricingSchema.safeParse(req.body);
    if (!parsedPricing.success) return res.status(400).json({ error: 'Invalid customer pricing rule' });
    const { productId, rawMaterialId, customRate, discountPercent, volumeTiers, validUntil } = parsedPricing.data;
    const customerId = req.params.customerId;
    if (typeof customerId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(customerId) ||
        (productId !== undefined && (typeof productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(productId))) ||
        (rawMaterialId !== undefined && (typeof rawMaterialId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(rawMaterialId)))) {
      return res.status(400).json({ error: 'Invalid customer or item identifier' });
    }

    if (!productId && !rawMaterialId) {
      return res.status(400).json({ error: 'Either productId or rawMaterialId must be specified' });
    }

    const query = { customerId: { $eq: customerId } };
    if (productId) query.productId = { $eq: productId };
    if (rawMaterialId) query.rawMaterialId = { $eq: rawMaterialId };

    // The item has to be in $set, not only in the filter: the schema defaults productId and
    // rawMaterialId to null, and Mongoose's setDefaultsOnInsert writes those defaults into the
    // upsert, overriding the copy MongoDB takes from the filter. Without this an inserted rule
    // carries no item at all and prices nothing.
    const update = {
      ...(productId ? { productId } : { rawMaterialId }),
      customRate: customRate !== undefined && customRate !== null ? Number(customRate) : null,
      discountPercent: discountPercent !== undefined ? Number(discountPercent) : 0,
      volumeTiers: volumeTiers || [],
      validUntil: validUntil ? new Date(validUntil) : null
    };

    const pricing = await CustomerPricing.findOneAndUpdate(
      query,
      { $set: update },
      { upsert: true, returnDocument: 'after', runValidators: true }
    ).populate('productId', 'name sku price').populate('rawMaterialId', 'name sku');

    if (req.io) {
      req.io.emit('pricing_updated', { type: 'updated', customerId });
    }
    res.json(pricing);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the customer pricing request' });
  }
});

// DELETE /api/customer-pricing/:customerId/:itemType/:itemId — Delete pricing rule
router.delete('/:customerId/:itemType/:itemId', authorize('pricing:delete'), idempotency, async (req, res) => {
  try {
    const { customerId, itemType, itemId } = req.params;
    if (typeof customerId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(customerId) ||
        typeof itemId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(itemId)) return res.status(400).json({ error: 'Invalid customer or item identifier' });
    const query = { customerId: { $eq: customerId } };
    if (itemType === 'product') query.productId = { $eq: itemId };
    else if (itemType === 'rawMaterial') query.rawMaterialId = { $eq: itemId };
    else query._id = itemId;

    await CustomerPricing.findOneAndDelete(query);

    if (req.io) {
      req.io.emit('pricing_updated', { type: 'deleted', customerId });
    }
    res.json({ message: 'Special pricing removed' });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;

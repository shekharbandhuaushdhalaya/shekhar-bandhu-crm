const express = require('express');
const mongoose = require('mongoose');
const Product = require('../../models/Product');
const InventoryEntry = require('../../models/InventoryEntry');
const StockLedger = require('../../models/StockLedger');
const BillOfMaterials = require('../../models/BillOfMaterials');
const BatchProduction = require('../../models/BatchProduction');
const ProductionPlan = require('../../models/ProductionPlan');
const Invoice = require('../../models/Invoice');
const Order = require('../../models/Order');
const Quotation = require('../../models/Quotation');
const SalesReturn = require('../../models/SalesReturn');
const Challan = require('../../models/Challan');
const ProductRating = require('../../models/ProductRating');
const ProductQuery = require('../../models/ProductQuery');
const ProductQualitySpecification = require('../../models/ProductQualitySpecification');
const multer = require('multer');
const { isValidImageBuffer, uploadImageBuffer } = require('../../utils/imageUpload');
const { authorize } = require('../../middleware/authorize');
const { generateSku } = require('../../utils/skuGenerator');
const { getRolePermissions } = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const { z } = require('zod');
const { logAction } = require('../../utils/auditLogger');
const idempotency = require('../../middleware/idempotency');
const { escapeRegex } = require('../../utils/escapeRegex');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');

const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 }, fileFilter: (_req, file, cb) => cb(null, ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) });

const productExtraSchemas = {
  imageDelete: z.object({
    imageUrl: z.string().optional(),
  }).passthrough().default({}),
  generateSpc: z.object({
    stateCode: z.string().optional(),
    licenceType: z.string().optional(),
    licenceSerial: z.string().optional(),
    systemOfMedicine: z.string().optional(),
    productSerial: z.string().optional(),
    approvalYear: z.string().optional(),
  }).passthrough().default({}),
};

const router = express.Router();

// GET /api/products — List products with optional search filter and optional pagination
router.get('/', authorize('product:view'), async (req, res) => {
  try {
    const { search, page, limit } = req.query;
    if (search !== undefined && typeof search !== 'string') return res.status(400).json({ error: 'Invalid product search filter' });
    const filter = {};
    const safeSearch = typeof search === 'string' ? search.trim().slice(0, 100) : '';

    if (safeSearch) {
      const pattern = escapeRegex(safeSearch);
      filter.$or = [
        { name: { $regex: pattern, $options: 'i' } },
        { sku: { $regex: pattern, $options: 'i' } },
        { category: { $regex: pattern, $options: 'i' } },
        { size: { $regex: pattern, $options: 'i' } },
      ];
    }

    const pageNum = parseInt(page);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
    const isPaginated = !isNaN(pageNum) && pageNum > 0;

    const rolePerms = await getRolePermissions(req.user.firmRole || req.user.role, req.user.firmId || null);
    const canViewPricing = rolePerms.includes('product:viewPricing') || rolePerms.includes('*');
    const baseFields = 'name sku mrp discount discountLabel websitePromoActive stockLevel category minReorder hsnCode gstRate productType size colour shape weight vendorId vendorName image description disease ingredients suggestedDosage benefits rating ratingCount parentId specificProductCode spcComponents createdAt updatedAt';
    const productFields = canViewPricing ? `${baseFields} price` : baseFields;

    let query = Product.find(filter).select(productFields);
    query = query.sort({ createdAt: -1 });

    if (isPaginated) {
      query = query.skip((pageNum - 1) * limitNum).limit(limitNum);
    }

    const products = await query.lean();

    if (isPaginated) {
      const total = await Product.countDocuments(filter);
      return res.json({
        data: products,
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum)
      });
    }

    res.json(products);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

const normalizeTitleCase = (str) => {
  if (!str) return '';
  return str.trim().split(/\s+/).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
};

const normalizeWhitespace = (str) => {
  if (!str) return '';
  return str.trim().replace(/\s+/g, ' ');
};

const getNormalizedSpecs = (body) => {
  return {
    productType: normalizeTitleCase(body.productType),
    size: normalizeWhitespace(body.size),
    colour: normalizeTitleCase(body.colour),
    shape: normalizeTitleCase(body.shape),
    weight: normalizeWhitespace(body.weight)
  };
};

// POST /api/products — Create product and instantiate inventory record
router.post('/', authorize('product:create'), validate(schemas.productSchema), idempotency, async (req, res) => {
  try {
    const specs = getNormalizedSpecs(req.body);
    const existing = await Product.findOne(specs).collation({ locale: 'en', strength: 2 }).lean();
    if (existing) {
      return res.status(400).json({ error: 'A product with this combination of Type, Size, Colour, Shape, and Weight already exists.' });
    }

    if (req.body.parentId !== undefined && (typeof req.body.parentId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.body.parentId))) return res.status(400).json({ error: 'Invalid parent product identifier' });
    if (req.body.parentId) {
      const parent = await Product.findById(new mongoose.Types.ObjectId(req.body.parentId)).lean();
      if (parent) {
        req.body.name = parent.name;
        req.body.category = parent.category;
        req.body.description = parent.description;
        req.body.disease = parent.disease;
        req.body.ingredients = parent.ingredients;
        req.body.image = parent.image;
        req.body.productType = parent.productType;
        req.body.colour = parent.colour;
        req.body.shape = parent.shape;
        req.body.weight = parent.weight;
        req.body.hsnCode = parent.hsnCode;
        req.body.gstRate = parent.gstRate;
      }
    } else {
      Object.assign(req.body, specs);
      if (!req.body.name) {
        const nameParts = [];
        if (req.body.size) nameParts.push(req.body.size);
        if (req.body.shape) nameParts.push(req.body.shape);
        if (req.body.colour) nameParts.push(req.body.colour);
        req.body.name = nameParts.length > 0 ? nameParts.join(' ') : 'Unnamed Product';
      }
    }

    let computedSku = generateSku(req.body);
    let skuConflict = await Product.findOne({ sku: computedSku }).lean();
    let counter = 1;
    while (skuConflict) {
      computedSku = `${generateSku(req.body)}-${counter}`;
      skuConflict = await Product.findOne({ sku: computedSku }).lean();
      counter++;
    }
    req.body.sku = computedSku;

    const product = await Product.create(req.body);

    if (req.io) {
      req.io.emit('product_updated', { type: 'created', id: product._id });
    }
    res.status(201).json(product);

    await logAction({
      action: 'CREATE_PRODUCT',
      description: `Created product: ${product.name} (SKU: ${product.sku})`,
      details: { productId: product._id, name: product.name, sku: product.sku, category: product.category },
      req
    });
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the product request' });
  }
});

// PUT /api/products/:id — Update product specifications
router.put('/:id', authorize('product:edit'), validate(schemas.productSchema.partial()), idempotency, async (req, res) => {
  try {
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid product identifier' });
    const parsedUpdate = schemas.productSchema.partial().safeParse(req.body);
    if (!parsedUpdate.success) return res.status(400).json({ error: 'Invalid product update fields' });
    // Zod defaults on optional fields may still be materialized by partial schemas.
    // A PUT must only apply keys the caller actually supplied, or unrelated fields
    // (including name components) can be reset during a partial edit.
    const suppliedUpdateKeys = new Set(Object.keys(req.body || {}));
    const updateData = Object.fromEntries(
      Object.entries(parsedUpdate.data).filter(([key]) => suppliedUpdateKeys.has(key))
    );
    const oldProduct = await Product.findById(new mongoose.Types.ObjectId(req.params.id));
    if (!oldProduct) return res.status(404).json({ error: 'Product not found' });

    // Partial edits must not replace an existing product name with "Unnamed Product".
    // When a size/shape/colour edit intentionally relies on an auto-generated name,
    // build it from the complete effective specification, not only the submitted fields.
    const hasNameComponentChange = ['size', 'shape', 'colour']
      .some(field => updateData[field] !== undefined);
    if (updateData.name === undefined && hasNameComponentChange) {
      const effectiveSpecs = { ...oldProduct.toObject(), ...updateData };
      const nameParts = [];
      if (effectiveSpecs.size) nameParts.push(effectiveSpecs.size);
      if (effectiveSpecs.shape) nameParts.push(effectiveSpecs.shape);
      if (effectiveSpecs.colour) nameParts.push(effectiveSpecs.colour);
      updateData.name = nameParts.length > 0 ? nameParts.join(' ') : 'Unnamed Product';
    }

    const hasSpecChange = ['name', 'productType', 'size', 'shape'].some(k => updateData[k] !== undefined);
    if (hasSpecChange) {
      const mergedObj = Object.assign({}, oldProduct.toObject(), updateData);
      let computedSku = generateSku(mergedObj);
      let skuConflict = await Product.findOne({ sku: computedSku, _id: { $ne: oldProduct._id } }).lean();
      let counter = 1;
      while (skuConflict) {
        computedSku = `${generateSku(mergedObj)}-${counter}`;
        skuConflict = await Product.findOne({ sku: computedSku, _id: { $ne: oldProduct._id } }).lean();
        counter++;
      }
      updateData.sku = computedSku;
    }

    Object.assign(oldProduct, updateData);
    await oldProduct.save();
    const updatedProduct = oldProduct;

    if (updatedProduct && !updatedProduct.parentId) {
      const sharedFields = ['name', 'category', 'description', 'disease', 'ingredients', 'image', 'productType', 'colour', 'shape', 'weight', 'hsnCode', 'gstRate', 'suggestedDosage', 'benefits'];
      const syncUpdate = {};
      let hasSharedUpdate = false;
      for (const field of sharedFields) {
        if (updateData[field] !== undefined) {
          syncUpdate[field] = updateData[field];
          hasSharedUpdate = true;
        }
      }
      if (hasSharedUpdate) {
        const parentProductId = new mongoose.Types.ObjectId(String(updatedProduct._id));
        const childProducts = await Product.find().where('parentId').equals(parentProductId);
        for (const childProduct of childProducts) {
          Object.assign(childProduct, syncUpdate);
          await childProduct.save();
        }
      }
    }

    res.json(updatedProduct);

    await logAction({
      action: 'UPDATE_PRODUCT',
      description: `Updated product: ${updatedProduct.name} (SKU: ${updatedProduct.sku})`,
      details: { productId: updatedProduct._id, name: updatedProduct.name, sku: updatedProduct.sku, changes: Object.keys(updateData) },
      req
    });
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the product request' });
  }
});

// DELETE /api/products/:id — Remove product when total inventory stock is 0 (preserves stock ledger and zero-qty inventory history)
router.delete('/:id', authorize('product:delete'), idempotency, async (req, res) => {
  try {
    const productId = req.params.id;
    if (!mongoose.isValidObjectId(productId)) return res.status(400).json({ error: 'Invalid product identifier' });
    const safeProductId = new mongoose.Types.ObjectId(productId);
    const product = await Product.findOne({ _id: { $eq: safeProductId } });
    if (!product) return res.status(404).json({ error: 'Product not found' });

    const productReferenceChecks = [
      { label: 'inventory entries', model: InventoryEntry, filter: { productId: { $eq: safeProductId } } },
      { label: 'stock ledger entries', model: StockLedger, filter: { productId: { $eq: safeProductId } } },
      { label: 'bills of materials', model: BillOfMaterials, filter: { productId: { $eq: safeProductId } } },
      { label: 'production batches', model: BatchProduction, filter: { $or: [{ productId: { $eq: safeProductId } }, { 'plannedYields.productId': { $eq: safeProductId } }, { 'yields.productId': { $eq: safeProductId } }] } },
      { label: 'production plans', model: ProductionPlan, filter: { 'plannedBatches.productId': { $eq: safeProductId } } },
      { label: 'invoices', model: Invoice, filter: { 'items.productId': { $eq: safeProductId } } },
      { label: 'sales orders', model: Order, filter: { 'items.productId': { $eq: safeProductId } } },
      { label: 'quotations', model: Quotation, filter: { 'items.productId': { $eq: safeProductId } } },
      { label: 'sales returns', model: SalesReturn, filter: { 'items.productId': { $eq: safeProductId } } },
      { label: 'challans', model: Challan, filter: { 'items.productId': { $eq: safeProductId } } },
      { label: 'product ratings', model: ProductRating, filter: { productId: { $eq: safeProductId } } },
      { label: 'product enquiries', model: ProductQuery, filter: { productId: { $eq: safeProductId } } },
      { label: 'quality specifications', model: ProductQualitySpecification, filter: { productId: { $eq: safeProductId } } },
      { label: 'child products', model: Product, filter: { parentId: product._id } },
    ];

    const blockingReferences = (await Promise.all(productReferenceChecks.map(async check => ({
      label: check.label,
      count: await check.model.countDocuments(check.filter),
    })))).filter(reference => reference.count > 0);

    if (blockingReferences.length) {
      return res.status(409).json({
        error: 'Cannot delete product because historical or operational records still reference it.',
        code: 'PRODUCT_IN_USE',
        references: blockingReferences,
      });
    }

    await Product.deleteOne({ _id: product._id });

    res.json({ message: 'Product deleted successfully.' });

    await logAction({
      action: 'DELETE_PRODUCT',
      description: `Deleted product: ${product.name} (SKU: ${product.sku})`,
      details: { productId: product._id, name: product.name, sku: product.sku },
      req
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/products/:id/image — Upload product image to Cloudinary
router.post('/:id/image', authorize('product:edit'), upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }
    if (!isValidImageBuffer(req.file.buffer, req.file.mimetype)) return res.status(400).json({ error: 'Invalid image content. Upload a valid JPEG, PNG or WebP image.' });
    const imageUrl = await uploadImageBuffer(req.file.buffer, 'shekhar-bandhu/products');
    const updatedProduct = await Product.findByIdAndUpdate(
      req.params.id,
      { image: imageUrl },
      { returnDocument: 'after' }
    );
    res.json(updatedProduct);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/products/:id/image/append — Upload and append a new image to the product's image list
router.post('/:id/image/append', authorize('product:edit'), upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }
    if (!isValidImageBuffer(req.file.buffer, req.file.mimetype)) return res.status(400).json({ error: 'Invalid image content. Upload a valid JPEG, PNG or WebP image.' });
    const imageUrl = await uploadImageBuffer(req.file.buffer, 'shekhar-bandhu/products');
    const product = await Product.findOne({ _id: { $eq: req.params.id } });
    if (!product) return res.status(404).json({ error: 'Product not found' });

    let images = product.image ? product.image.split(',').map(s => s.trim()).filter(Boolean) : [];
    images.push(imageUrl);
    product.image = images.join(',');
    await product.save();

    if (req.io) {
      req.io.emit('product_updated', { type: 'updated', id: product._id });
    }
    res.json(product);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/products/:id/image/delete — Remove a specific image URL from the product's image list
router.post('/:id/image/delete', authorize('product:edit'), idempotency, validate(productExtraSchemas.imageDelete), async (req, res) => {
  try {
    const { imageUrl } = req.body;
    if (!imageUrl) return res.status(400).json({ error: 'imageUrl is required' });

    const product = await Product.findOne({ _id: { $eq: req.params.id } });
    if (!product) return res.status(404).json({ error: 'Product not found' });

    let images = product.image ? product.image.split(',').map(s => s.trim()).filter(Boolean) : [];
    images = images.filter(url => url !== imageUrl);
    product.image = images.join(',');
    await product.save();

    res.json(product);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// PATCH /api/products/:id/pricing — Update price, discount & promo banner (requires editPricing permission)
router.patch('/:id/pricing', authorize('product:editPricing'), validate(z.object({ discount: z.number().optional(), discountLabel: z.string().optional(), websitePromoActive: z.boolean().optional() })), idempotency, async (req, res) => {
  try {
    const { price, discount, discountLabel, websitePromoActive } = req.body;

    const updateFields = {};
    if (price !== undefined)              updateFields.price = Number(price);
    if (discount !== undefined)           updateFields.discount = Math.min(100, Math.max(0, Number(discount)));
    if (discountLabel !== undefined)      updateFields.discountLabel = String(discountLabel).trim();
    if (websitePromoActive !== undefined) updateFields.websitePromoActive = Boolean(websitePromoActive);

    const updated = await Product.findByIdAndUpdate(
      req.params.id,
      updateFields,
      { returnDocument: 'after', runValidators: true }
    );
    if (!updated) return res.status(404).json({ error: 'Product not found' });

    res.json(updated);

    await logAction({
      action: 'UPDATE_PRODUCT_PRICING',
      description: `Updated pricing for product: ${updated.name} (SKU: ${updated.sku}) — Price: ₹${updated.price}, Discount: ${updated.discount}%`,
      details: { productId: updated._id, name: updated.name, sku: updated.sku, price: updated.price, discount: updated.discount, websitePromoActive: updated.websitePromoActive },
      req
    });
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the product request' });
  }
});

// POST /api/products/:id/generate-spc — Generate Specific Product Code (SPC) per Schedule T (Rule 158B)
router.post('/:id/generate-spc', authorize('product:edit'), idempotency, validate(productExtraSchemas.generateSpc), async (req, res) => {
  try {
    const { stateCode, licenceType, licenceSerial, systemOfMedicine, productSerial, approvalYear } = req.body;

    const product = await Product.findOne({ _id: { $eq: req.params.id } });
    if (!product) return res.status(404).json({ error: 'Product not found' });

    const SystemSettings = require('../../models/SystemSettings');
    const settings = await SystemSettings.findOne().lean();

    // A licence number carries the state it was issued in. If neither the caller nor the firm's
    // settings name one, say so instead of printing "UP" on a licence from elsewhere.
    const resolveStateCode = require('../../constants/indianStates').stateCode;
    const stCode = resolveStateCode(stateCode) || resolveStateCode(settings?.stateUtCode);
    if (!stCode) {
      return res.status(400).json({
        error: 'State code is required before a product licence number can be built.',
        code: 'STATE_CODE_REQUIRED',
      });
    }
    const licType = licenceType || 'D';
    const licSerial = licenceSerial || (settings ? settings.licenceSerial : '1234') || '1234';
    const sysMed = systemOfMedicine || (product.category === 'Classical' ? 'Classical' : 'PP');
    const prodSerial = productSerial || product._id.toString().slice(-4).toUpperCase();
    const appYear = approvalYear || new Date().getFullYear();

    const spc = `${stCode}/${licType}/${licSerial}/${sysMed}/${prodSerial}/${appYear}`;

    product.specificProductCode = spc;
    product.spcComponents = {
      stateCode: stCode,
      licenceType: licType,
      licenceSerial: licSerial,
      systemOfMedicine: sysMed,
      productSerial: prodSerial,
      approvalYear: appYear
    };

    await product.save();
    res.json(product);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;

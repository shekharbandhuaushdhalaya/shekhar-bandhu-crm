const express = require('express');
const { readDateRange } = require('../../utils/queryParams');
const { applyProductStockDelta } = require('../../services/productStockService');
const { z } = require('zod');
const mongoose = require('mongoose');
const { authorize } = require('../../middleware/authorize');
const InventoryEntry = require('../../models/InventoryEntry');
const BatchProduction = require('../../models/BatchProduction');
const Recall = require('../../models/Recall');
const StockLedger = require('../../models/StockLedger');
const Product = require('../../models/Product');
const Warehouse = require('../../models/Warehouse');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const { withTransaction } = require('../../utils/withTransaction');
const idempotency = require('../../middleware/requiredIdempotency');
const { logAction } = require('../../utils/auditLogger');
const { getFirmId } = require('../../utils/tenantContext');
const { escapeRegex } = require('../../utils/escapeRegex');
const { canSeeInventoryValue, stripInventoryValues } = require('../../utils/valueVisibility');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError, safeMessage } = require('../../utils/httpErrors');
const { readPagination, readInt, hasPagination } = require('../../utils/queryInput');

const entryUpdateSchemas = {
  // The handler walks an explicit field whitelist; the schema guards the shape.
  update: z.object({}).passthrough(),
};

const router = express.Router();

// The soonest-expiring page the dashboard card shows. The counts beside it cover every batch
// in the window, so a larger register is a caption, not a silent truncation.
const ALERT_LIMIT = 200;

// GET /api/inventory-entries?warehouseId=&search=
// Returns all entries, optionally filtered by warehouse
router.get('/', authorize('inventory:view'), async (req, res) => {
  try {
    const { warehouseId, search, showZero } = req.query;
    const paginated = hasPagination(req.query);
    const { page, limit } = readPagination(req.query, { defaultLimit: 50 });
    
    const filter = {};
    if (showZero !== 'true') filter.qtyBoxes = { $gt: 0 };
    if (warehouseId !== undefined && warehouseId !== '') {
      if (typeof warehouseId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(warehouseId)) {
        return res.status(400).json({ error: 'Invalid warehouseId filter' });
      }
      filter.warehouseId = warehouseId;
    }
    const safeSearch = typeof search === 'string' ? search.trim().slice(0, 100) : '';
    if (safeSearch) {
      const searchPattern = escapeRegex(safeSearch);
      filter.$or = [
        { productType: { $regex: searchPattern, $options: 'i' } },
        { size: { $regex: searchPattern, $options: 'i' } },
        { colour: { $regex: searchPattern, $options: 'i' } },
        { shape: { $regex: searchPattern, $options: 'i' } },
        { vendorName: { $regex: searchPattern, $options: 'i' } },
        { batchNo: { $regex: searchPattern, $options: 'i' } },
      ];
    }
    const canSeeValue = await canSeeInventoryValue(req);
    const query = InventoryEntry.find(filter).sort({ updatedAt: -1 });
    const sanitize = (rows) => (canSeeValue ? rows : stripInventoryValues(rows));
    if (!paginated) return res.json(sanitize(await query.lean()));
    const [items, total] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit).lean(),
      InventoryEntry.countDocuments(filter),
    ]);
    res.json({ items: sanitize(items), total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/inventory-entries/consolidated?search=
// Returns one row per (product + vendor + packing) configuration summed across all warehouses
router.get('/consolidated', authorize('inventory:view'), async (req, res) => {
  try {
    const { search, showZero } = req.query;
    const paginated = hasPagination(req.query);
    const { page, limit } = readPagination(req.query, { defaultLimit: 50 });
    
    const matchStage = {};
    if (showZero !== 'true') matchStage.qtyBoxes = { $gt: 0 };
    const safeSearch = typeof search === 'string' ? search.trim().slice(0, 100) : '';
    if (safeSearch) {
      const searchPattern = escapeRegex(safeSearch);
      matchStage.$or = [
        { productType: { $regex: searchPattern, $options: 'i' } },
        { size: { $regex: searchPattern, $options: 'i' } },
        { colour: { $regex: searchPattern, $options: 'i' } },
        { shape: { $regex: searchPattern, $options: 'i' } },
        { vendorName: { $regex: searchPattern, $options: 'i' } },
        { batchNo: { $regex: searchPattern, $options: 'i' } },
      ];
    }
    const pipeline = [
      { $match: matchStage },
      { $group: {
        _id: { productId: '$productId', vendorId: '$vendorId', packing: '$packing', batchNo: '$batchNo' },
        productId: { $first: '$productId' },
        vendorId: { $first: '$vendorId' },
        packing: { $first: '$packing' },
        batchNo: { $first: '$batchNo' },
        mfgDate: { $first: '$mfgDate' },
        expiryDate: { $first: '$expiryDate' },
        manufacturingUnitId: { $first: '$manufacturingUnitId' },
        manufacturingUnitName: { $first: '$manufacturingUnitName' },
        productType: { $first: '$productType' },
        size: { $first: '$size' },
        colour: { $first: '$colour' },
        shape: { $first: '$shape' },
        weight: { $first: '$weight' },
        hsnCode: { $first: '$hsnCode' },
        vendorName: { $first: '$vendorName' },
        totalBoxes: { $sum: '$qtyBoxes' },
        warehouses: { $push: { warehouseId: '$warehouseId', warehouseName: '$warehouseName', qtyBoxes: '$qtyBoxes' } },
      } },
    ];
    if (showZero !== 'true') pipeline.push({ $match: { totalBoxes: { $gt: 0 } } });
    pipeline.push({ $sort: { productType: 1, colour: 1, vendorName: 1, packing: 1 } });
    if (!paginated) return res.json(await InventoryEntry.aggregate(pipeline));
    const [result] = await InventoryEntry.aggregate([
      ...pipeline,
      { $facet: {
        items: [{ $skip: (page - 1) * limit }, { $limit: limit }],
        metadata: [{ $count: 'total' }],
      } },
    ]);
    const total = result?.metadata?.[0]?.total || 0;
    res.json({ items: result?.items || [], total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/inventory-entries/recent-movements — read-only inventory activity feed.
router.get('/recent-movements', authorize('inventory:view'), async (req, res) => {
  try {
    const allowedKeys = new Set(['warehouseId', 'productId', 'limit']);
    const unsupportedKey = Object.keys(req.query).find(key => !allowedKeys.has(key));
    if (unsupportedKey) return res.status(400).json({ error: `Unsupported movement filter: ${unsupportedKey}` });
    const { warehouseId, productId } = req.query;
    for (const [field, value] of [['warehouseId', warehouseId], ['productId', productId]]) {
      if (value !== undefined && (typeof value !== 'string' || !/^[a-fA-F0-9]{24}$/.test(value))) {
        return res.status(400).json({ error: `Invalid ${field} filter` });
      }
    }
    const limitValue = req.query.limit === undefined ? '20' : req.query.limit;
    if (typeof limitValue !== 'string' || !/^[1-9]\d*$/.test(limitValue)) {
      return res.status(400).json({ error: 'limit must be a positive integer' });
    }
    const limit = Math.min(50, Number(limitValue));
    const filter = {};
    if (warehouseId) filter.warehouseId = { $eq: warehouseId };
    if (productId) filter.productId = { $eq: productId };
    const [items, total] = await Promise.all([
      StockLedger.find(filter).sort({ createdAt: -1 }).limit(limit)
        .populate('productId', 'productType size colour shape').lean(),
      StockLedger.countDocuments(filter),
    ]);
    res.json({ items, total, limit });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/inventory-entries — Manual stock receipt. Inventory slot, aggregate stock and ledger post atomically.
router.post('/', authorize('inventory:create'), validate(schemas.inventoryEntrySchema), idempotency, async (req, res) => {
  try {
    if (req.body.qcStatus && req.body.qcStatus !== 'under_test') {
      throw Object.assign(
        new Error('Manual stock receipts must enter QC hold; only the controlled QC release workflow can approve or reject stock'),
        { statusCode: 409, code: 'INVENTORY_RECEIPT_QC_RELEASE_REQUIRED' }
      );
    }
    const qcStatus = 'under_test';
    // A receipt with nothing behind it is the one-off write this route used to allow: stock
    // appears, no purchase document exists, and the ledger note says only "manual receipt".
    const receiptSource = String(req.body.reference || '').trim() || String(req.body.note || '').trim();
    if (receiptSource.length < 10) {
      throw Object.assign(
        new Error('A manual stock receipt needs the document it came from: a reference, or a note of at least ten characters'),
        { statusCode: 400, code: 'INVENTORY_RECEIPT_SOURCE_REQUIRED' }
      );
    }
    const result = await withTransaction(async (session) => {
      const { warehouseId, productId, note, reference, createdBy, vendorId, vendorName, batchNo, mfgDate, expiryDate } = req.body;
      const qtyBoxes = Number(req.body.qtyBoxes);
      const packing = Number(req.body.packing) || 1;
      if (typeof warehouseId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(warehouseId) ||
          typeof productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(productId) || !(qtyBoxes > 0) ||
          (vendorId !== undefined && vendorId !== '' && (typeof vendorId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(vendorId))) ||
          (batchNo !== undefined && (typeof batchNo !== 'string' || batchNo.length > 100))) {
        throw Object.assign(new Error('Valid warehouse, product, optional vendor/batch identifiers and positive qtyBoxes are required'), { code: 'INVALID_STOCK_RECEIPT' });
      }
      const warehouseObjectId = new mongoose.Types.ObjectId(warehouseId);
      const productObjectId = new mongoose.Types.ObjectId(productId);
      // Sequenced, not Promise.all: two session-bound reads racing to open the same
      // transaction both send startTransaction and the loser fails with 117.
      const warehouse = await Warehouse.findById(warehouseObjectId).session(session);
      const product = await Product.findById(productObjectId).session(session);
      if (!warehouse) throw Object.assign(new Error('Warehouse not found'), { code: 'WAREHOUSE_NOT_FOUND' });
      if (!product) throw Object.assign(new Error('Product not found'), { code: 'PRODUCT_NOT_FOUND' });

      const resolvedVendorId = vendorId || product.vendorId || '';
      const resolvedVendorName = vendorName || product.vendorName || '';
      const resolvedBatchNo = String(batchNo || '').trim();
      const productionBatch = resolvedBatchNo
        ? await BatchProduction.findOne({ batchNo: { $eq: resolvedBatchNo } }).session(session)
        : null;
      if (productionBatch) {
        if (['cancelled', 'rejected'].includes(productionBatch.status)) {
          throw Object.assign(new Error('Finished stock cannot be received against a cancelled or rejected production batch'), { statusCode: 409, code: 'PRODUCTION_BATCH_CLOSED' });
        }
        const allowedProductIds = new Set([
          String(productionBatch.productId),
          ...(productionBatch.plannedYields || []).map(row => String(row.productId)),
          ...(productionBatch.yields || []).map(row => String(row.productId))
        ]);
        if (!allowedProductIds.has(String(productId))) {
          throw Object.assign(new Error('Receipt product does not match the selected production batch yield'), { statusCode: 409, code: 'PRODUCTION_BATCH_PRODUCT_MISMATCH' });
        }
        const existingRecall = await Recall.findOne({ batchNo: { $eq: resolvedBatchNo } }).session(session);
        if (existingRecall) {
          throw Object.assign(new Error('Finished stock cannot be received against a recalled production batch'), { statusCode: 409, code: 'RECALLED_BATCH_RECEIPT_BLOCKED' });
        }
      }
      let entry = await InventoryEntry.findOne({
        warehouseId: { $eq: warehouseObjectId }, productId: { $eq: productObjectId },
        vendorId: { $eq: resolvedVendorId }, packing: { $eq: packing },
        batchNo: { $eq: resolvedBatchNo }, qcStatus: { $eq: qcStatus }
      }).session(session);
      if (!entry) entry = new InventoryEntry({
        warehouseId, warehouseName: warehouse.name, productId,
        productType: product.productType || '', size: product.size || '', colour: product.colour || '', shape: product.shape || '', weight: product.weight || '', hsnCode: product.hsnCode || '',
        vendorId: resolvedVendorId, vendorName: resolvedVendorName, qtyBoxes: 0, packing, batchNo: resolvedBatchNo,
        mfgDate: mfgDate ? new Date(mfgDate) : undefined, expiryDate: expiryDate ? new Date(expiryDate) : undefined, qcStatus,
      });
      if (productionBatch) {
        if (entry.productionBatchId && String(entry.productionBatchId) !== String(productionBatch._id)) {
          throw Object.assign(new Error('This stock slot is already linked to a different production batch'), { statusCode: 409, code: 'PRODUCTION_BATCH_LINK_CONFLICT' });
        }
        const marketReleased = productionBatch.status === 'completed' && productionBatch.qcStatus === 'approved' &&
          Boolean(productionBatch.qcApprovedByUser) && Boolean(productionBatch.qcApprovedAt) &&
          Boolean(productionBatch.releasedBy) && Boolean(productionBatch.releasedAt);
        entry.productionBatchId = productionBatch._id;
        entry.marketReleased = marketReleased;
        entry.marketReleasedAt = marketReleased ? productionBatch.releasedAt : null;
        entry.marketReleasedBy = marketReleased ? productionBatch.releasedBy : null;
      }
      entry.qtyBoxes = Number(entry.qtyBoxes || 0) + qtyBoxes;
      if (mfgDate) entry.mfgDate = new Date(mfgDate);
      if (expiryDate) entry.expiryDate = new Date(expiryDate);
      await entry.save({ session });
      await applyProductStockDelta({ productId: productObjectId, boxes: qtyBoxes, packing, session });
      await StockLedger.create([{
        productId, warehouseId, warehouseName: warehouse.name, type: 'IN', qtyBoxes, balanceBoxes: entry.qtyBoxes,
        reference: reference || '', note: note || 'Manual stock receipt', createdBy: req.user?.name || createdBy || '', packing,
        vendorId: resolvedVendorId, vendorName: resolvedVendorName, batchNo: resolvedBatchNo, mfgDate: entry.mfgDate, expiryDate: entry.expiryDate,
        movementKey: req.headers['idempotency-key'] ? `${getFirmId() || 'firm'}:inventory-entry:${req.headers['idempotency-key']}` : undefined,
        createdAt: req.body.createdAt ? new Date(req.body.createdAt) : undefined,
      }], { session });
      return entry;
    });
    if (req.io) req.io.emit('inventory_updated', { type: 'entry_created', id: result._id, productId: result.productId });
    await logAction({ action: 'INVENTORY_RECEIPT_CREATED', description: `Received ${result.qtyBoxes} boxes into ${result.warehouseName}`, details: { id: result._id, productId: result.productId, warehouseId: result.warehouseId }, req });
    res.status(201).json(result);
  } catch (err) { res.status(err.statusCode || (['WAREHOUSE_NOT_FOUND','PRODUCT_NOT_FOUND'].includes(err.code) ? 404 : 400)).json({ error: safeMessage(err, 'Unable to record the inventory entry'), code: err.code }); }
});

// PUT /api/inventory-entries/:id — Manual adjustment. Slot, aggregate stock and ledger post atomically.
router.put('/:id', authorize('inventory:edit'), validate(schemas.inventoryEntrySchema.partial()), idempotency, async (req, res) => {
  try {
    // The quantity is set outright here, so the reason is the only record of why it moved.
    const adjustmentReason = String(req.body.note || '').trim();
    if (adjustmentReason.length < 10) {
      throw Object.assign(
        new Error('A manual stock adjustment needs a reason of at least ten characters'),
        { statusCode: 400, code: 'INVENTORY_ADJUSTMENT_REASON_REQUIRED' }
      );
    }
    const result = await withTransaction(async (session) => {
      const { type, reference, createdBy, createdAt } = req.body;
      const entry = await InventoryEntry.findById(req.params.id).session(session);
      if (!entry) throw Object.assign(new Error('Inventory entry not found'), { code: 'INVENTORY_ENTRY_NOT_FOUND' });
      const oldBalance = Number(entry.qtyBoxes || 0);
      const movementType = type || 'ADJUSTMENT';
      const movement = Number(req.body.qtyBoxes);
      if (!Number.isFinite(movement) || movement < 0) throw Object.assign(new Error('qtyBoxes must be a non-negative number'), { code: 'INVALID_QUANTITY' });
      let newBalance;
      if (movementType === 'OUT') {
        if (oldBalance < movement) throw Object.assign(new Error('Insufficient stock'), { code: 'INSUFFICIENT_STOCK' });
        newBalance = oldBalance - movement;
      } else if (movementType === 'IN') newBalance = oldBalance + movement;
      else newBalance = movement;
      const delta = newBalance - oldBalance;
      entry.qtyBoxes = newBalance;
      await entry.save({ session });
      const aggregate = await applyProductStockDelta({ productId: entry.productId, boxes: delta, packing: entry.packing, session });
      if (aggregate.conflict) throw Object.assign(new Error('Aggregate product stock is lower than this adjustment. Run inventory reconciliation before retrying.'), { code: 'AGGREGATE_STOCK_MISMATCH' });
      await StockLedger.create([{
        productId: entry.productId, warehouseId: entry.warehouseId, warehouseName: entry.warehouseName, type: movementType,
        qtyBoxes: delta, balanceBoxes: newBalance, reference: reference || '', note: adjustmentReason,
        createdBy: req.user?.name || createdBy || '', packing: entry.packing, vendorId: entry.vendorId || '', vendorName: entry.vendorName || '', batchNo: entry.batchNo || '',
        movementKey: req.headers['idempotency-key'] ? `${getFirmId() || 'firm'}:inventory-adjust:${req.headers['idempotency-key']}` : undefined,
        createdAt: createdAt ? new Date(createdAt) : undefined,
      }], { session });
      return entry;
    });
    if (req.io) req.io.emit('inventory_updated', { type: 'entry_adjusted', id: result._id });
    await logAction({ action: 'INVENTORY_ENTRY_ADJUSTED', description: `Adjusted inventory entry ${result._id}`, details: { id: result._id, productId: result.productId, warehouseId: result.warehouseId, qtyBoxes: result.qtyBoxes }, req });
    res.json(result);
  } catch (err) { res.status(err.code === 'INVENTORY_ENTRY_NOT_FOUND' ? 404 : 400).json({ error: safeMessage(err, 'Unable to record the inventory entry'), code: err.code }); }
});

// PATCH /api/inventory-entries/:id — Update metadata fields (e.g. purchaseRate)
router.patch('/:id', authorize('inventory:edit'), idempotency, validate(entryUpdateSchemas.update), async (req, res) => {
  try {
    // Batch number identifies the physical stock slot and is referenced by immutable ledger rows.
    // Do not rewrite it through a metadata PATCH; use controlled inventory correction workflows.
    const allowed = ['purchaseRate', 'purchaseRateBasis', 'mfgDate', 'expiryDate', 'vendorName', 'hsnCode'];
    const updates = {};
    for (const field of allowed) {
      if (req.body[field] !== undefined) updates[field] = req.body[field];
    }
    if (updates.purchaseRate !== undefined && (!Number.isFinite(Number(updates.purchaseRate)) || Number(updates.purchaseRate) < 0)) {
      return res.status(400).json({ error: 'purchaseRate must be a non-negative finite number' });
    }
    if (updates.purchaseRateBasis !== undefined && !['unknown', 'per_box', 'per_piece'].includes(updates.purchaseRateBasis)) {
      return res.status(400).json({ error: 'purchaseRateBasis must be unknown, per_box or per_piece' });
    }
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }
    const entry = await InventoryEntry.findByIdAndUpdate(req.params.id, { $set: updates }, { returnDocument: 'after', runValidators: true });
    if (!entry) return res.status(404).json({ error: 'Inventory entry not found' });
    await logAction({ action: 'INVENTORY_METADATA_UPDATED', description: `Updated inventory metadata for ${entry._id}`, details: { id: entry._id, fields: Object.keys(updates) }, req });
    res.json(entry);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the inventory entry request' });
  }
});

// GET /api/inventory-entries/ledger/:productId — Stock ledger for a product
router.get('/ledger/:productId', authorize('inventory:view'), async (req, res) => {
  try {
    const { warehouseId, packing, vendorId, batchNo } = req.query;
    const { from: startDate, to: endDate } = readDateRange(req.query);
    if (typeof req.params.productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.productId) ||
        (warehouseId !== undefined && (typeof warehouseId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(warehouseId))) ||
        (packing !== undefined && (typeof packing !== 'string' || !/^\d{1,6}$/.test(packing))) ||
        (vendorId !== undefined && (typeof vendorId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(vendorId))) ||
        (batchNo !== undefined && (typeof batchNo !== 'string' || batchNo.length > 100)) ||
        (startDate !== undefined && (typeof startDate !== 'string' || Number.isNaN(Date.parse(startDate)))) ||
        (endDate !== undefined && (typeof endDate !== 'string' || Number.isNaN(Date.parse(endDate))))) {
      return res.status(400).json({ error: 'Invalid stock-ledger filters' });
    }
    const filter = { productId: { $eq: new mongoose.Types.ObjectId(req.params.productId) } };
    if (warehouseId) filter.warehouseId = { $eq: new mongoose.Types.ObjectId(warehouseId) };
    if (packing) filter.packing = { $eq: parseInt(packing, 10) };
    if (vendorId) filter.vendorId = { $eq: new mongoose.Types.ObjectId(vendorId) };
    if (batchNo !== undefined) filter.batchNo = { $eq: batchNo }; // supports empty string to filter unbatched
    
    if (startDate || endDate) {
      filter.createdAt = {};
      
      if (startDate) {
        const start = new Date(startDate);
        if (!isNaN(start.getTime())) filter.createdAt.$gte = start;
      }
      
      if (endDate) {
        const end = new Date(endDate);
        if (!isNaN(end.getTime())) {
          end.setHours(23, 59, 59, 999);
          filter.createdAt.$lte = end;
        }
      }
      
      // Clean up if both were invalid
      if (Object.keys(filter.createdAt).length === 0) {
        delete filter.createdAt;
      }
    }
    
    const ledger = await StockLedger.find(filter).sort({ createdAt: -1 }).limit(500).lean();
    res.json(ledger);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// The counts come from the collection, so a dashboard that says "12 expired" is not counting the
// page it was handed.
// GET /api/inventory-entries/expiry-alerts — the soonest 200 batches in the window, with the window's counts.
router.get('/expiry-alerts', authorize('inventory:view'), async (req, res) => {
  try {
    const days = readInt(req.query, ['days'], { fallback: 30, min: 1 });
    const now = new Date();
    const cutoff = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
    const match = {
      qtyBoxes: { $gt: 0 },
      expiryDate: { $exists: true, $ne: null, $lte: cutoff }
    };

    const counts = await InventoryEntry.aggregate([
      { $match: match },
      { $group: { _id: { $lt: ['$expiryDate', now] }, count: { $sum: 1 } } },
    ]);
    const entries = await InventoryEntry.find(match).sort({ expiryDate: 1, _id: 1 }).limit(ALERT_LIMIT).lean();

    const alerts = entries.map(entry => {
      const daysToExpiry = Math.ceil((new Date(entry.expiryDate) - now) / (1000 * 60 * 60 * 24));
      return {
        _id: entry._id,
        warehouseName: entry.warehouseName,
        productType: entry.productType,
        size: entry.size,
        batchNo: entry.batchNo,
        qtyBoxes: entry.qtyBoxes,
        expiryDate: entry.expiryDate,
        daysToExpiry,
        status: daysToExpiry < 0 ? 'expired' : 'expiring_soon'
      };
    });

    const countFor = expired => (counts.find(row => row._id === expired)?.count || 0);
    const expiredCount = countFor(true);
    const expiringSoonCount = countFor(false);
    res.json({
      alerts,
      total: expiredCount + expiringSoonCount,
      expiredCount,
      expiringSoonCount,
      limit: ALERT_LIMIT
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;

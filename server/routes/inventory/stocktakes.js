const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const mongoose = require('mongoose');
const Stocktake = require('../../models/Stocktake');
const InventoryEntry = require('../../models/InventoryEntry');
const Product = require('../../models/Product');
const Warehouse = require('../../models/Warehouse');
const StockLedger = require('../../models/StockLedger');
const { authorize } = require('../../middleware/authorize');
const { withTransaction } = require('../../utils/withTransaction');
const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const idempotency = require('../../middleware/requiredIdempotency');
const { normalizeStocktakeInput, assertStocktakeCanComplete } = require('../../utils/stocktakeLifecycle');
const stocktakeVariance = require('../../services/stocktakeVarianceService');
const { sendInternalError } = require('../../utils/sendInternalError');
const { safeMessage } = require('../../utils/httpErrors');

const stocktakeSchemas = {
  create: z.object({}).passthrough(),
};

const router = express.Router();

// GET /api/stocktakes — List stocktakes
router.get('/', authorize('inventory:view'), async (req, res) => {
  try {
    const allowedQueryKeys = new Set(['warehouseId', 'status', 'page', 'limit']);
    const unsupportedKey = Object.keys(req.query).find(key => !allowedQueryKeys.has(key));
    if (unsupportedKey) return res.status(400).json({ error: `Unsupported stocktake filter: ${unsupportedKey}`, code: 'INVALID_STOCKTAKE_FILTER' });

    const { warehouseId, status } = req.query;
    const filter = {};
    if (warehouseId !== undefined && warehouseId !== '') {
      if (typeof warehouseId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(warehouseId) || !mongoose.Types.ObjectId.isValid(warehouseId)) {
        return res.status(400).json({ error: 'Invalid warehouseId filter', code: 'INVALID_STOCKTAKE_WAREHOUSE_FILTER' });
      }
      filter.warehouseId = new mongoose.Types.ObjectId(warehouseId);
    }
    if (status !== undefined && status !== '') {
      if (typeof status !== 'string' || !['draft', 'completed', 'cancelled'].includes(status)) {
        return res.status(400).json({ error: 'Invalid stocktake status filter', code: 'INVALID_STOCKTAKE_STATUS_FILTER' });
      }
      filter.status = status;
    }

    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
    let page = 1;
    let limit = 50;
    if (hasPagination) {
      const pageValue = req.query.page === undefined ? '1' : req.query.page;
      const limitValue = req.query.limit === undefined ? '50' : req.query.limit;
      if (typeof pageValue !== 'string' || !/^[1-9]\d*$/.test(pageValue) ||
          typeof limitValue !== 'string' || !/^[1-9]\d*$/.test(limitValue)) {
        return res.status(400).json({ error: 'page and limit must be positive integers', code: 'INVALID_STOCKTAKE_PAGINATION' });
      }
      page = Number(pageValue);
      limit = Number(limitValue);
      if (!Number.isSafeInteger(page) || !Number.isSafeInteger(limit) || limit > 100) {
        return res.status(400).json({ error: 'page must be safe and limit cannot exceed 100', code: 'INVALID_STOCKTAKE_PAGINATION' });
      }
    }

    const query = Stocktake.find(filter).sort({ date: -1, createdAt: -1 });
    if (!hasPagination) return res.json(await query.lean());
    const [items, total] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit).lean(),
      Stocktake.countDocuments(filter),
    ]);
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/stocktakes — Initiate cycle count / stocktake
router.post('/', authorize('inventory:create'), idempotency, validate(stocktakeSchemas.create), async (req, res) => {
  try {
    const normalized = normalizeStocktakeInput(req.body);
    // Resolve references through tenant-scoped models; syntactically valid ObjectIds
    // are not sufficient and must never create orphan or cross-firm stocktakes.
    const productIds = [...new Set(normalized.items.map(item => item.productId.toLowerCase()))];
    // Warehouse metadata and product references are independent lookups; resolve
    // both before creating the draft without serializing their database latency.
    const [warehouse, products] = await Promise.all([
      Warehouse.findById(normalized.warehouseId).select('_id name').lean(),
      Product.find({ _id: { $in: productIds } }).select('_id name').lean(),
    ]);
    if (!warehouse) {
      return res.status(404).json({ error: 'Warehouse not found', code: 'STOCKTAKE_WAREHOUSE_NOT_FOUND' });
    }
    if (products.length !== productIds.length) {
      return res.status(404).json({ error: 'One or more stocktake products were not found', code: 'STOCKTAKE_PRODUCT_NOT_FOUND' });
    }
    const productNames = new Map(products.map(product => [String(product._id).toLowerCase(), product.name]));
    normalized.warehouseName = warehouse.name;
    normalized.items = normalized.items.map(item => ({
      ...item,
      productName: productNames.get(item.productId.toLowerCase()),
    }));

    const fy = new Date().getFullYear() % 100 + '-' + (new Date().getFullYear() + 1) % 100;
    const stocktakeNo = await generateAtomicDocumentNumber(`stocktakeNo_${fy}`, `STK/${fy}/`, 5);

    const stocktake = await Stocktake.create({
      stocktakeNo,
      ...normalized,
      date: new Date(),
      status: 'draft',
      performedBy: req.user ? req.user.name : 'Stock Counter',
      notes: typeof req.body.notes === 'string' ? req.body.notes.trim().slice(0, 1000) : ''
    });

    res.status(201).json(stocktake);
  } catch (err) {
    res.status(err.status || 400).json({ error: safeMessage(err, 'Unable to complete the stocktake'), code: err.code || 'STOCKTAKE_CREATE_FAILED' });
  }
});

// PATCH /api/stocktakes/:id/complete — Complete stocktake atomically.
// The count can only post if stock has not moved since the expected quantity snapshot;
// otherwise the operator must refresh/recount instead of overwriting newer movements.
router.patch('/:id/complete', authorize('inventory:edit'), idempotency, async (req, res) => {
  try {
    let ledgerPosting = null;
    const completed = await withTransaction(async session => {
      const stocktake = await Stocktake.findById(req.params.id).session(session);
      assertStocktakeCanComplete(stocktake);

      // Resolve all affected stock slots and products in two tenant-scoped reads.
      // Stocktake rows are unique by product+batch, so the in-memory snapshots can
      // be reused safely while each document is still saved sequentially below.
      const changedItems = (stocktake.items || []).filter(item =>
        Math.abs(Number(item.countedQty || 0) - Number(item.expectedQty || 0)) >= 0.0001
      );
      const slotFilters = changedItems.map(item => {
        const filter = { warehouseId: stocktake.warehouseId, productId: item.productId };
        if (item.batchNo) filter.batchNo = item.batchNo;
        return filter;
      });
      const changedProductIds = [...new Set(changedItems.map(item => String(item.productId)))];
      const [inventoryEntries, products] = await Promise.all([
        slotFilters.length
          ? InventoryEntry.find({ $or: slotFilters }).session(session)
          : Promise.resolve([]),
        changedProductIds.length
          ? Product.find({ _id: { $in: changedProductIds } }).session(session)
          : Promise.resolve([])
      ]);
      const productsById = new Map(products.map(product => [String(product._id), product]));
      // Each adjusted slot, with the lot's own cost basis, is what the ledger entry values.
      const varianceLines = [];

      for (let idx = 0; idx < (stocktake.items || []).length; idx += 1) {
        const item = stocktake.items[idx];
        const expectedQty = Number(item.expectedQty || 0);
        const countedQty = Number(item.countedQty || 0);
        const varianceQty = countedQty - expectedQty;
        if (countedQty < 0) throw Object.assign(new Error(`Counted quantity cannot be negative for ${item.productName || 'item'}`), { status: 400, code: 'INVALID_COUNT' });
        if (Math.abs(varianceQty) < 0.0001) continue;

        const matches = inventoryEntries.filter(candidate =>
          String(candidate.productId) === String(item.productId) &&
          (!item.batchNo || candidate.batchNo === item.batchNo)
        );
        if (matches.length > 1) throw Object.assign(new Error(`Multiple inventory slots match ${item.productName || 'item'}${item.batchNo ? ` batch ${item.batchNo}` : ''}; stocktake requires an exact slot.`), { status: 409, code: 'STOCKTAKE_SLOT_AMBIGUOUS' });
        let entry = matches[0] || null;
        const currentQty = Number(entry?.qtyBoxes || 0);
        if (Math.abs(currentQty - expectedQty) > 0.0001) throw Object.assign(new Error(`Stock changed after the count started for ${item.productName || 'item'}. Expected ${expectedQty}, current ${currentQty}; refresh and recount.`), { status: 409, code: 'STOCKTAKE_CONCURRENT_MOVEMENT' });

        const product = productsById.get(String(item.productId));
        if (!product) throw Object.assign(new Error(`Product not found: ${item.productName || item.productId}`), { status: 404, code: 'PRODUCT_NOT_FOUND' });
        const nextAggregate = Number(product.stockLevel || 0) + varianceQty;
        if (nextAggregate < -0.0001) throw Object.assign(new Error(`Aggregate stock would become negative for ${item.productName || product.name}`), { status: 409, code: 'AGGREGATE_STOCK_MISMATCH' });

        if (!entry) {
          entry = new InventoryEntry({
            warehouseId: stocktake.warehouseId, warehouseName: stocktake.warehouseName,
            productId: product._id, productType: product.productType || '', size: product.size || '',
            colour: product.colour || '', shape: product.shape || '', weight: product.weight || '',
            hsnCode: product.hsnCode || '', vendorId: '', vendorName: '', packing: 1,
            batchNo: item.batchNo || '', qcStatus: 'under_test', marketReleased: false, qtyBoxes: 0,
          });
        }
        entry.qtyBoxes = countedQty;
        await entry.save({ session });
        product.stockLevel = Math.max(0, nextAggregate);
        await product.save({ session });

        await StockLedger.create([{
          productId: item.productId, warehouseId: stocktake.warehouseId, warehouseName: stocktake.warehouseName,
          type: varianceQty > 0 ? 'IN' : 'OUT', qtyBoxes: varianceQty, balanceBoxes: countedQty,
          reference: stocktake.stocktakeNo, movementKey: `stocktake:${stocktake._id}:${idx}`,
          note: `Cycle count variance adjustment (${varianceQty > 0 ? '+' : ''}${varianceQty} boxes)`,
          createdBy: req.user ? req.user.name : 'Stock Counter', batchNo: item.batchNo || '',
        }], { session });
        varianceLines.push({
          name: item.productName || product.name,
          batchNo: item.batchNo || '',
          qty: varianceQty,
          packing: entry.packing,
          purchaseRate: entry.purchaseRate,
          purchaseRateBasis: entry.purchaseRateBasis,
        });
      }

      stocktake.status = 'completed';
      stocktake.completedAt = new Date();
      await stocktake.save({ session });

      // The count changed stock, so it changed value. Posted in the same transaction: a
      // count that adjusts quantities and fails to post its value leaves the two apart.
      ledgerPosting = await stocktakeVariance.postStocktakeVariance({
        stocktake,
        lines: varianceLines,
        date: stocktake.completedAt,
        session,
        postedBy: req.user?._id || null,
      });
      return stocktake;
    });
    if (req.io) req.io.emit('inventory_updated', { type: 'stocktake_completed', stocktakeId: completed._id });
    res.json({
      message: `Stocktake ${completed.stocktakeNo} completed and inventory levels adjusted successfully`,
      stocktake: completed,
      ledger: ledgerPosting
        ? { posted: Boolean(ledgerPosting.posted), reason: ledgerPosting.reason || (ledgerPosting.replayed ? 'REPLAYED' : 'POSTED') }
        : { posted: false, reason: 'NOTHING_TO_POST' },
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: safeMessage(err, 'Unable to complete the stocktake'), code: err.code || 'STOCKTAKE_COMPLETE_FAILED' });
  }
});

module.exports = router;

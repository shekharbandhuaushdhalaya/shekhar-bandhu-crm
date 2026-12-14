const express = require('express');
const { z } = require('zod');
const mongoose = require('mongoose');
const sampleUpdateSchemas = {
  update: z.object({
    status: z.string().optional(),
    followUpDate: z.string().optional(),
    notes: z.string().optional(),
  }).passthrough().default({}),
};

const router = express.Router();
const Sample = require('../../models/Sample');
const { escapeRegex } = require('../../utils/escapeRegex');
const Product = require('../../models/Product');
const InventoryEntry = require('../../models/InventoryEntry');
const Warehouse = require('../../models/Warehouse');
const StockLedger = require('../../models/StockLedger');
const { validate } = require('../../middleware/validate');
const { authorize } = require('../../middleware/authorize');
const schemas = require('../../validation/schemas');
const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const { withTransaction } = require('../../utils/withTransaction');
const idempotency = require('../../middleware/requiredIdempotency');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');

async function nextSampleNo() { return generateAtomicDocumentNumber('sampleNo', 'SMP', 5); }
function fail(code, message) { const e = new Error(message); e.code = code; return e; }

async function consumeWarehouseStock({ warehouse, item, sampleNo, givenTo, actor, session, lineIndex }) {
  if (typeof item?.productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(item.productId)) throw fail('INVALID_PRODUCT_ID', 'Every sample line requires a valid product identifier');
  const product = await Product.findById(new mongoose.Types.ObjectId(item.productId)).session(session);
  if (!product) throw fail('PRODUCT_NOT_FOUND', `Product not found: ${item.productName || item.productId}`);
  const qty = Number(item.qty || 0);
  if (!(qty > 0)) throw fail('INVALID_QUANTITY', `Sample quantity must be positive for ${product.name}`);
  const now = new Date();
  const filter = {
    warehouseId: warehouse._id,
    productId: product._id,
    qcStatus: 'approved',
    qtyBoxes: { $gt: 0 },
    $or: [{ expiryDate: null }, { expiryDate: { $exists: false } }, { expiryDate: { $gte: now } }],
  };
  if (item.batchNo !== undefined && (typeof item.batchNo !== 'string' || item.batchNo.length > 100)) throw fail('INVALID_BATCH_NO', 'Invalid sample batch number');
  if (item.batchNo) filter.batchNo = { $eq: item.batchNo };
  const entries = await InventoryEntry.find(filter).session(session).sort({ expiryDate: 1, createdAt: 1 });
  const available = entries.reduce((n, row) => n + Number(row.qtyBoxes || 0), 0);
  if (available + 1e-9 < qty) throw fail('INSUFFICIENT_STOCK', `${product.name}: requested ${qty}, approved non-expired stock available ${available}`);
  if (Number(product.stockLevel || 0) + 1e-9 < qty) throw fail('AGGREGATE_STOCK_MISMATCH', `${product.name}: aggregate stock is lower than warehouse stock allocation`);

  let remaining = qty;
  const batches = [];
  for (let i = 0; i < entries.length && remaining > 1e-9; i += 1) {
    const entry = entries[i];
    const take = Math.min(remaining, Number(entry.qtyBoxes || 0));
    if (!(take > 0)) continue;
    entry.qtyBoxes = Number(entry.qtyBoxes || 0) - take;
    await entry.save({ session });
    await StockLedger.create([{
      productId: product._id,
      warehouseId: warehouse._id,
      warehouseName: warehouse.name,
      type: 'OUT',
      qtyBoxes: -take,
      balanceBoxes: entry.qtyBoxes,
      reference: sampleNo,
      movementKey: `sample:${sampleNo}:${lineIndex}:${entry._id}`,
      note: `Sample distribution to ${givenTo}`,
      createdBy: actor?.name || 'System',
      packing: entry.packing || 1,
      batchNo: entry.batchNo || '',
    }], { session });
    batches.push({ batchNo: entry.batchNo || '', qty: take });
    remaining -= take;
  }
  product.stockLevel = Number(product.stockLevel || 0) - qty;
  await product.save({ session });
  return { product, batches };
}

router.get('/', authorize('inventory:view'), async (req, res) => {
  try {
    const { status, search } = req.query;
    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const filter = {};
    if (typeof status === 'string' && status !== 'all' && status.length <= 40) filter.status = status;
    const safeSearch = typeof search === 'string' ? search.trim().slice(0, 100) : '';
    if (safeSearch) {
      const searchPattern = new RegExp(escapeRegex(safeSearch), 'i');
      filter.$or = [
        { givenTo: searchPattern },
        { sampleNo: searchPattern },
        { location: searchPattern },
      ];
    }
    const query = Sample.find(filter).sort({ createdAt: -1 });
    if (!hasPagination) return res.json(await query.lean());
    const [items, total] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit).lean(),
      Sample.countDocuments(filter),
    ]);
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (e) { sendInternalError(e, req, res); }
});

router.post('/', authorize('inventory:create'), validate(schemas.sampleSchema), idempotency, async (req, res) => {
  try {
    const result = await withTransaction(async session => {
      if (req.body.warehouseId !== undefined && (typeof req.body.warehouseId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.body.warehouseId))) throw fail('INVALID_WAREHOUSE_ID', 'Invalid sample source warehouse identifier');
      const warehouse = req.body.warehouseId
        ? await Warehouse.findById(new mongoose.Types.ObjectId(req.body.warehouseId)).session(session)
        : await Warehouse.findOne({ isDefault: true }).session(session);
      if (!warehouse) throw fail('WAREHOUSE_REQUIRED', 'Select a warehouse for sample distribution');
      const sampleNo = await nextSampleNo();
      const totalMrpValue = (req.body.items || []).reduce((sum, item) => sum + Number(item.qty || 0) * Number(item.mrp || 0), 0);
      const persistedItems = [];
      for (let idx = 0; idx < req.body.items.length; idx += 1) {
        const item = req.body.items[idx];
        const consumed = await consumeWarehouseStock({ warehouse, item, sampleNo, givenTo: req.body.givenTo, actor: req.user, session, lineIndex: idx });
        // Preserve an explicitly selected batch. FEFO allocations across multiple batches remain
        // auditable in StockLedger even when the summary item cannot represent every lot.
        persistedItems.push({ ...item, productName: item.productName || consumed.product.name, batchNo: item.batchNo || (consumed.batches.length === 1 ? consumed.batches[0].batchNo : '') });
      }
      const [sample] = await Sample.create([{
        ...req.body,
        items: persistedItems,
        warehouseId: warehouse._id,
        sampleNo,
        totalMrpValue,
        inventoryPostedAt: new Date(),
        inventoryPostedBy: mongoose.Types.ObjectId.isValid(req.user?.id) ? req.user.id : null,
      }], { session });
      return sample;
    });
    if (req.io) req.io.emit('sample_updated', { type: 'created', id: result._id });
    res.status(201).json(result);
  } catch (e) { respondWithError(res, e, req, { message: 'Unable to complete the sample request', code: 'SAMPLE_CREATE_FAILED' }); }
});

router.patch('/:id', authorize('inventory:edit'), idempotency, validate(sampleUpdateSchemas.update), async (req, res) => {
  try {
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid sample identifier' });
    if (req.body.status !== undefined && (typeof req.body.status !== 'string' || req.body.status.length > 40)) return res.status(400).json({ error: 'Invalid sample status' });
    if (req.body.followUpDate !== undefined && (typeof req.body.followUpDate !== 'string' || Number.isNaN(Date.parse(req.body.followUpDate)))) return res.status(400).json({ error: 'Invalid follow-up date' });
    if (req.body.notes !== undefined && (typeof req.body.notes !== 'string' || req.body.notes.length > 2000)) return res.status(400).json({ error: 'Invalid sample notes' });
    const allowed = {};
    for (const key of ['status', 'followUpDate', 'notes']) if (Object.prototype.hasOwnProperty.call(req.body, key)) allowed[key] = req.body[key];
    const sample = await Sample.findById(new mongoose.Types.ObjectId(req.params.id));
    if (!sample) return res.status(404).json({ error: 'Sample not found' });
    Object.assign(sample, allowed);
    await sample.save();
    if (req.io) req.io.emit('sample_updated', { type: 'updated', id: sample._id });
    res.json(sample);
  } catch (e) { respondWithError(res, e, req, { message: 'Unable to complete the sample request' }); }
});

router.delete('/:id', authorize('inventory:delete'), async (_req, res) => {
  res.status(409).json({ error: 'Posted sample distributions are immutable. Record a controlled inventory correction instead of deleting physical-history documents.', code: 'SAMPLE_IMMUTABLE' });
});

module.exports = router;

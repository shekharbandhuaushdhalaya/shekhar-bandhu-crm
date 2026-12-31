const express = require('express');
const { applyProductStockDelta, lowStockProducts } = require('../../services/productStockService');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const mongoose = require('mongoose');
const numeric = z.union([z.number(), z.string()]);
const writeOffSchemas = {
  writeOff: z.object({
    productId: z.string().optional(),
    warehouseId: z.string().optional(),
    // The receipt path types packing as a number; accept both so one field has one contract.
    packing: z.union([z.string(), z.number()]).optional(),
    batchNo: z.string().optional(),
    reason: z.string().optional(),
    qtyBoxes: numeric.optional(),
  }).passthrough(),
};

const router = express.Router();
const InventoryEntry = require('../../models/InventoryEntry');
const Product = require('../../models/Product');
const Warehouse = require('../../models/Warehouse');
const StockLedger = require('../../models/StockLedger');
const Customer = require('../../models/Customer');
const Vendor = require('../../models/Vendor');
const { authorize } = require('../../middleware/authorize');
const { withTransaction } = require('../../utils/withTransaction');
const cogsService = require('../../services/cogsService');
const idempotency = require('../../middleware/requiredIdempotency');
const { sendInternalError } = require('../../utils/sendInternalError');
const { safeMessage } = require('../../utils/httpErrors');

// GET /api/inventory/compliance/near-expiry — Get batches expiring soon (default 90 days)
router.get('/near-expiry', authorize('inventory:view'), async (req, res) => {
  try {
    const days = parseInt(req.query.days, 10) || 90;
    const thresholdDate = new Date();
    thresholdDate.setDate(thresholdDate.getDate() + days);

    const entries = await InventoryEntry.find({
      qtyBoxes: { $gt: 0 },
      expiryDate: { $ne: null, $lte: thresholdDate }
    }).sort({ expiryDate: 1 }).lean();

    res.json(entries);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/inventory/compliance/license-alerts — Get customers/vendors with expiring licenses (default 60 days)
router.get('/license-alerts', authorize('inventory:view'), async (req, res) => {
  try {
    const days = parseInt(req.query.days, 10) || 60;
    const thresholdDate = new Date();
    thresholdDate.setDate(thresholdDate.getDate() + days);

    // Fetch customers with expiring drug licenses
    const customers = await Customer.find({
      drugLicenseExpiry: { $ne: null, $lte: thresholdDate }
    }).select('name company email phone drugLicenseNo drugLicenseExpiry').lean();

    // Fetch vendors with expiring manufacturing licenses
    const vendors = await Vendor.find({
      manufacturingLicenseExpiry: { $ne: null, $lte: thresholdDate }
    }).select('name company email phone manufacturingLicenseNo manufacturingLicenseExpiry').lean();

    res.json({
      customers: customers.map(c => ({
        id: c._id,
        name: c.name,
        company: c.company,
        type: 'Customer',
        licenseNo: c.drugLicenseNo,
        expiryDate: c.drugLicenseExpiry,
      })),
      vendors: vendors.map(v => ({
        id: v._id,
        name: v.name,
        company: v.company,
        type: 'Vendor',
        licenseNo: v.manufacturingLicenseNo,
        expiryDate: v.manufacturingLicenseExpiry,
      }))
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/inventory/compliance/write-off — Write off expired or damaged stock
router.post('/write-off', authorize('inventory:edit'), idempotency, validate(writeOffSchemas.writeOff), async (req, res) => {
  try {
    const { productId, warehouseId, packing, batchNo, reason } = req.body;
    const qty = Number(req.body.qtyBoxes);
    if (typeof productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(productId) ||
        typeof warehouseId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(warehouseId) ||
        (batchNo !== undefined && (typeof batchNo !== 'string' || batchNo.length > 100)) ||
        !(qty > 0)) return res.status(400).json({ error: 'Valid productId, warehouseId, batch number and positive qtyBoxes are required' });

    const posted = await withTransaction(async (session) => {
      // Sequenced: two session-bound reads racing as the transaction's first commands
      // both send startTransaction and the loser fails with 117.
      const product = await Product.findById(new mongoose.Types.ObjectId(productId)).session(session);
      const warehouse = await Warehouse.findById(new mongoose.Types.ObjectId(warehouseId)).session(session);
      if (!product) throw Object.assign(new Error('Product not found'), { code: 'PRODUCT_NOT_FOUND' });
      if (!warehouse) throw Object.assign(new Error('Warehouse not found'), { code: 'WAREHOUSE_NOT_FOUND' });
      const query = { productId, warehouseId, packing: Number(packing) || 1, batchNo: String(batchNo || '').trim() };
      const entry = await InventoryEntry.findOne({ ...query, qtyBoxes: { $gte: qty } }).session(session);
      if (!entry) throw Object.assign(new Error('Insufficient stock in the specified batch/QC slot'), { code: 'INSUFFICIENT_STOCK' });
      entry.qtyBoxes -= qty;
      await entry.save({ session });
      const aggregate = await applyProductStockDelta({ productId: product._id, boxes: -qty, packing: entry.packing, session });
      if (aggregate.conflict) throw Object.assign(new Error('Aggregate stock does not match warehouse stock. Run reconciliation before write-off.'), { code: 'AGGREGATE_STOCK_MISMATCH' });
      const [ledger] = await StockLedger.create([{
        productId, warehouseId, warehouseName: warehouse.name, type: 'OUT', qtyBoxes: -qty, balanceBoxes: entry.qtyBoxes,
        reference: 'WRITE-OFF', movementKey: `writeoff:${entry._id}:${Date.now()}`, note: `Damaged Goods Write-off: ${reason || 'Expired/Damaged stock discard'}`,
        createdBy: req.user?.name || 'System', packing: entry.packing, batchNo: entry.batchNo || '',
      }], { session });
      // A write-off moves the lot's cost out of stock and into the P&L, with the reason
      // on the journal. Flag-gated: nothing is written while LEDGER_COGS_ENABLED is off.
      await cogsService.postWriteOff({
        entry: {
          productName: product.name,
          batchNo: entry.batchNo,
          packing: entry.packing,
          purchaseRate: entry.purchaseRate,
          purchaseRateBasis: entry.purchaseRateBasis,
        },
        qty,
        reason,
        sourceId: ledger._id,
        session,
        postedBy: req.user?.id || null,
      });
      return { entry, ledger };
    });
    if (req.io) { req.io.emit('inventory_updated', { type: 'write_off', productId, warehouseId }); req.io.emit('compliance_updated', { type: 'write_off', productId }); }
    res.status(200).json({ message: 'Stock successfully written off', inventoryEntry: posted.entry, ledgerEntry: posted.ledger });
  } catch (err) {
    res.status(['PRODUCT_NOT_FOUND','WAREHOUSE_NOT_FOUND'].includes(err.code) ? 404 : 409).json({ error: safeMessage(err, 'Unable to record the write-off'), code: err.code || 'WRITE_OFF_FAILED' });
  }
});

// GET /api/inventory/compliance/low-stock — Get products running below minimum reorder levels
router.get('/low-stock', authorize('inventory:view'), async (req, res) => {
  try {
    res.json(await lowStockProducts({ limit: 500 }));
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;

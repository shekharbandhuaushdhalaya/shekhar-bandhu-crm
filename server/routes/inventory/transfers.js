const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const mongoose = require('mongoose');
const transferSchemas = {
  create: z.object({
    fromWarehouseId: z.string().optional(),
    toWarehouseId: z.string().optional(),
    items: z.array(z.unknown()).optional(),
    notes: z.string().optional(),
  }).passthrough(),
  reject: z.object({}).passthrough(),
};

const router = express.Router();
const StockTransfer = require('../../models/StockTransfer');
const Warehouse = require('../../models/Warehouse');
const Product = require('../../models/Product');
const Challan = require('../../models/Challan');
const { postChallanInventory, reverseChallanInventory } = require('../../services/challanInventoryService');
const idempotency = require('../../middleware/idempotency');
const { assertCanApproveStockTransfer, assertCanRejectStockTransfer, getStockTransferRejectionReason } = require('../../utils/stockTransferLifecycle');
const { authorize } = require('../../middleware/authorize');
const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const { sendInternalError } = require('../../utils/sendInternalError');
const { safeMessage } = require('../../utils/httpErrors');

// GET /api/inventory/transfers — List all stock transfers
router.get('/', authorize('inventory:view'), async (req, res) => {
  try {
    const paginated = req.query.page !== undefined || req.query.limit !== undefined;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const query = StockTransfer.find({}).sort({ createdAt: -1 });
    if (!paginated) return res.json(await query.lean());
    const [items, total] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit).lean(),
      StockTransfer.countDocuments({}),
    ]);
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/inventory/transfers — Create a transfer request
router.post('/', authorize('inventory:create'), idempotency, validate(transferSchemas.create), async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const { fromWarehouseId, toWarehouseId, items, notes } = body;

    if (typeof fromWarehouseId !== 'string' || typeof toWarehouseId !== 'string' || !Array.isArray(items) || items.length === 0 || items.length > 200) {
      return res.status(400).json({ error: 'fromWarehouseId, toWarehouseId, and items are required' });
    }
    if (!mongoose.Types.ObjectId.isValid(fromWarehouseId) || !mongoose.Types.ObjectId.isValid(toWarehouseId)) {
      return res.status(400).json({ error: 'Source and target warehouse identifiers must be valid', code: 'INVALID_TRANSFER_WAREHOUSE' });
    }
    if (notes !== undefined && (typeof notes !== 'string' || notes.length > 1000)) {
      return res.status(400).json({ error: 'Transfer notes must be a string of at most 1000 characters', code: 'INVALID_TRANSFER_NOTES' });
    }
    if (String(fromWarehouseId) === String(toWarehouseId)) {
      return res.status(400).json({ error: 'Source and target warehouses must be different', code: 'SAME_WAREHOUSE_TRANSFER' });
    }

    const [fromW, toW] = await Promise.all([
      Warehouse.findById(fromWarehouseId),
      Warehouse.findById(toWarehouseId)
    ]);

    if (!fromW || !toW) {
      return res.status(404).json({ error: 'Source or target warehouse not found' });
    }

    const transferNo = await generateAtomicDocumentNumber('stockTransferNo', 'TRSF-', 5);

    const enrichedItems = [];
    for (const item of items) {
      if (!item || typeof item !== 'object' || Array.isArray(item) || typeof item.productId !== 'string' || !mongoose.Types.ObjectId.isValid(item.productId)) {
        return res.status(400).json({ error: 'Every transfer item requires a valid product identifier', code: 'INVALID_TRANSFER_PRODUCT' });
      }
      const qtyBoxes = Number(item.qtyBoxes);
      const packing = Number(item.packing ?? 1);
      if (!Number.isFinite(qtyBoxes) || qtyBoxes <= 0 || !Number.isFinite(packing) || packing <= 0 || (item.batchNo !== undefined && typeof item.batchNo !== 'string') || String(item.batchNo || '').length > 100) {
        return res.status(400).json({ error: 'Every transfer item requires a product and positive quantity/packing', code: 'INVALID_TRANSFER_ITEM' });
      }
      const prod = await Product.findById(item.productId);
      if (!prod) return res.status(404).json({ error: `Product not found: ${item.productId}`, code: 'PRODUCT_NOT_FOUND' });
      enrichedItems.push({
        productId: item.productId,
        productName: prod.name,
        qtyBoxes,
        packing,
        batchNo: (item.batchNo || '').trim()
      });
    }

    const transfer = await StockTransfer.create({
      transferNo,
      fromWarehouseId,
      fromWarehouseName: fromW.name,
      toWarehouseId,
      toWarehouseName: toW.name,
      items: enrichedItems,
      notes: notes ? notes.trim() : '',
      createdBy: req.user ? req.user.name : 'System',
      status: 'pending'
    });

    if (req.io) {
      req.io.emit('transfer_updated', { type: 'created', id: transfer._id });
    }
    res.status(201).json(transfer);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// PATCH /api/inventory/transfers/:id/approve — Approve transfer request
router.patch('/:id/approve', authorize('inventory:edit'), idempotency, async (req, res) => {
  try {
    const transfer = await StockTransfer.findById(req.params.id);
    if (!transfer) return res.status(404).json({ error: 'Transfer not found' });

    try {
      assertCanApproveStockTransfer(transfer);
    } catch (err) {
      return res.status(err.statusCode || 409).json({ error: safeMessage(err, 'Unable to complete the stock transfer'), code: err.code });
    }

    const approved = await StockTransfer.findOneAndUpdate(
      { _id: transfer._id, status: 'pending' },
      { $set: { approvedBy: req.user ? req.user.name : 'Warehouse Manager', approvedAt: new Date() } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!approved) return res.status(409).json({ error: 'Transfer changed while approval was being prepared; reload and review it again', code: 'TRANSFER_APPROVAL_CONCURRENT_UPDATE' });

    if (req.io) req.io.emit('transfer_updated', { type: 'approved', id: approved._id });
    res.json({ message: 'Stock transfer request approved', transfer: approved });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// PATCH /api/inventory/transfers/:id/reject — Reject transfer request
router.patch('/:id/reject', authorize('inventory:edit'), idempotency, validate(transferSchemas.reject), async (req, res) => {
  try {
    const rejectionReason = getStockTransferRejectionReason(req.body);
    const transfer = await StockTransfer.findById(req.params.id);
    if (!transfer) return res.status(404).json({ error: 'Transfer not found' });
    assertCanRejectStockTransfer(transfer);

    const rejected = await StockTransfer.findOneAndUpdate(
      { _id: transfer._id, status: 'pending' },
      { $set: {
        status: 'cancelled',
        notes: (transfer.notes ? transfer.notes + '\n' : '') + `Rejected: ${rejectionReason || 'No reason provided'}`,
        cancelledAt: new Date()
      } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!rejected) return res.status(409).json({ error: 'Transfer changed while rejection was being prepared; reload and review it again', code: 'TRANSFER_REJECTION_CONCURRENT_UPDATE' });

    if (req.io) req.io.emit('transfer_updated', { type: 'rejected', id: rejected._id });
    res.json({ message: 'Stock transfer request rejected', transfer: rejected });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: safeMessage(err, 'Unable to complete the stock transfer'), ...(err.code ? { code: err.code } : {}) });
  }
});

// PATCH /api/inventory/transfers/:id/ship — create and post the authoritative Transfer Challan
router.patch('/:id/ship', authorize('inventory:edit'), idempotency, async (req, res) => {
  try {
    const transfer = await StockTransfer.findById(req.params.id);
    if (!transfer) return res.status(404).json({ error: 'Transfer not found', code: 'TRANSFER_NOT_FOUND' });
    if (transfer.status !== 'pending') return res.status(409).json({ error: `Cannot ship transfer in status: ${transfer.status}`, code: 'TRANSFER_NOT_SHIPPABLE' });

    if (transfer.fromWarehouseId.equals(transfer.toWarehouseId)) return res.status(400).json({ error: 'Source and target warehouses must be different', code: 'SAME_WAREHOUSE_TRANSFER' });
    const fromW = await Warehouse.findById(transfer.fromWarehouseId);
    const toW = await Warehouse.findById(transfer.toWarehouseId);
    if (!fromW || !toW) return res.status(404).json({ error: 'Source or target warehouse not found', code: 'WAREHOUSE_NOT_FOUND' });

    const claimed = await StockTransfer.findOneAndUpdate(
      { _id: transfer._id, status: 'pending' },
      { $set: { status: 'shipping' } },
      { returnDocument: 'after' }
    );
    if (!claimed) return res.status(409).json({ error: 'Transfer is already being shipped or its state changed; reload before retrying', code: 'TRANSFER_SHIP_CONCURRENT_UPDATE' });

    let challan = claimed.challanId ? await Challan.findById(claimed.challanId) : null;
    if (!challan) challan = await Challan.findOne({ stockTransferId: claimed._id });
    if (!challan) {
      const challanNo = await generateAtomicDocumentNumber('transferChallanNo', 'TR-CH-', 5);
      challan = await Challan.create({
        challanNo,
        date: new Date(),
        challanType: 'transfer',
        stockTransferId: claimed._id,
        warehouseId: fromW._id,
        warehouseName: fromW.name,
        destinationWarehouseId: toW._id,
        destinationWarehouseName: toW.name,
        partyName: toW.name,
        partyAddress: toW.addressLine1 || '',
        partyCity: toW.city || '',
        shippingAddress: [toW.addressLine1, toW.city, toW.state, toW.pincode].filter(Boolean).join(', '),
        items: claimed.items.map(i => ({ productId: i.productId, name: i.productName || 'Product', qty: Number(i.qtyBoxes), packing: Number(i.packing) || 1, batchNo: i.batchNo || '' })),
        status: 'draft', mode: 'regular', deductInventory: true
      });
    }
    const posted = await postChallanInventory(challan, { userId: req.user?.id || null, createdBy: req.user?.name || 'System' });
    const shipped = await StockTransfer.findOneAndUpdate(
      { _id: claimed._id, status: 'shipping' },
      { $set: {
        challanId: posted._id,
        challanNo: posted.challanNo,
        status: 'in_transit',
        approvedBy: req.user?.name || 'System',
        shippedAt: claimed.shippedAt || new Date()
      } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!shipped) return res.status(409).json({ error: 'Transfer inventory was posted but its lifecycle state could not be finalized. Reconcile this transfer against its authoritative Challan.', code: 'TRANSFER_SHIP_FINALIZATION_REQUIRED', challanId: posted._id });

    if (req.io) {
      req.io.emit('transfer_updated', { type: 'shipped', id: shipped._id, challanId: posted._id });
      req.io.emit('inventory_updated', { type: 'challan_transfer_posted', challanId: posted._id, transferId: shipped._id });
    }
    res.json({ transfer: shipped, challan: posted });
  } catch (err) {
    // Do not release the lifecycle claim blindly: inventory posting may have
    // committed before a later transfer-state write failed.
    try {
      const authoritative = await Challan.findOne({ stockTransferId: req.params.id });
      if (authoritative && authoritative.inventoryPostingStatus === 'posted') {
        await StockTransfer.updateOne(
          { _id: req.params.id, status: 'shipping' },
          { $set: {
            challanId: authoritative._id,
            challanNo: authoritative.challanNo,
            status: 'in_transit',
            shippedAt: authoritative.inventoryPostedAt || new Date()
          } }
        );
      } else {
        await StockTransfer.updateOne(
          { _id: req.params.id, status: 'shipping' },
          { $set: { status: 'pending' } }
        );
      }
    } catch {
      // Keep "shipping" as a visible recovery lock if authoritative state
      // cannot be determined. A retry must not duplicate physical movement.
    }
    res.status(err.code === 'INSUFFICIENT_STOCK' ? 400 : (err.statusCode || 500)).json({ error: safeMessage(err, 'Unable to complete the stock transfer'), code: err.code || 'TRANSFER_SHIP_FAILED' });
  }
});

// PATCH /api/inventory/transfers/:id/receive — receipt only changes logistics status;
// physical stock was already moved by the Transfer Challan at shipment/posting.
router.patch('/:id/receive', authorize('inventory:edit'), idempotency, async (req, res) => {
  try {
    const transfer = await StockTransfer.findById(req.params.id);
    if (!transfer) return res.status(404).json({ error: 'Transfer not found', code: 'TRANSFER_NOT_FOUND' });
    const received = await StockTransfer.findOneAndUpdate(
      { _id: transfer._id, status: 'in_transit' },
      { $set: { status: 'completed', approvedBy: req.user?.name || 'System', receivedAt: new Date() } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!received) return res.status(409).json({ error: 'Transfer is no longer in transit; reload before retrying', code: 'TRANSFER_RECEIVE_CONCURRENT_UPDATE' });
    if (req.io) req.io.emit('transfer_updated', { type: 'received', id: received._id, challanId: received.challanId });
    res.json(received);
  } catch (err) { sendInternalError(err, req, res, { code: 'TRANSFER_RECEIVE_FAILED' }); }
});

// PATCH /api/inventory/transfers/:id/cancel — pending requests cancel directly; posted transfers reverse their Challan
router.patch('/:id/cancel', authorize('inventory:edit'), idempotency, async (req, res) => {
  try {
    const transfer = await StockTransfer.findById(req.params.id);
    if (!transfer) return res.status(404).json({ error: 'Transfer not found', code: 'TRANSFER_NOT_FOUND' });
    if (transfer.status === 'completed') return res.status(409).json({ error: 'Completed transfers require a controlled Challan reversal process', code: 'TRANSFER_COMPLETED_IMMUTABLE' });
    if (transfer.status === 'cancelled') return res.status(409).json({ error: 'Transfer is already cancelled', code: 'TRANSFER_ALREADY_CANCELLED' });
    if (transfer.status === 'shipping' || transfer.status === 'cancelling') return res.status(409).json({ error: 'Transfer lifecycle operation is already in progress', code: 'TRANSFER_OPERATION_IN_PROGRESS' });

    if (transfer.status === 'pending') {
      const cancelled = await StockTransfer.findOneAndUpdate(
        { _id: transfer._id, status: 'pending' },
        { $set: { status: 'cancelled', cancelledAt: new Date() } },
        { returnDocument: 'after' }
      );
      if (!cancelled) return res.status(409).json({ error: 'Transfer changed while cancellation was being prepared', code: 'TRANSFER_CANCEL_CONCURRENT_UPDATE' });
      if (req.io) req.io.emit('transfer_updated', { type: 'cancelled', id: cancelled._id });
      return res.json(cancelled);
    }

    if (transfer.status !== 'in_transit') return res.status(409).json({ error: `Cannot cancel transfer in status: ${transfer.status}`, code: 'TRANSFER_NOT_CANCELLABLE' });
    if (!transfer.challanId) return res.status(409).json({ error: 'Transfer has no authoritative Challan', code: 'TRANSFER_CHALLAN_REQUIRED' });
    const claimed = await StockTransfer.findOneAndUpdate(
      { _id: transfer._id, status: 'in_transit' },
      { $set: { status: 'cancelling' } },
      { returnDocument: 'after' }
    );
    if (!claimed) return res.status(409).json({ error: 'Transfer changed while cancellation was being prepared', code: 'TRANSFER_CANCEL_CONCURRENT_UPDATE' });

    try {
      const challan = await Challan.findById(claimed.challanId);
      if (!challan) {
        const missing = new Error('Authoritative Transfer Challan not found');
        missing.code = 'CHALLAN_NOT_FOUND';
        missing.statusCode = 404;
        throw missing;
      }
      if (challan.inventoryPostingStatus !== 'reversed') {
        await reverseChallanInventory(challan, { userId: req.user?.id || null, createdBy: req.user?.name || 'System' });
      }
      const cancelled = await StockTransfer.findOneAndUpdate(
        { _id: claimed._id, status: 'cancelling' },
        { $set: { status: 'cancelled', cancelledAt: new Date() } },
        { returnDocument: 'after' }
      );
      if (!cancelled) return res.status(409).json({ error: 'Challan was reversed but transfer state needs reconciliation', code: 'TRANSFER_CANCEL_FINALIZATION_REQUIRED', challanId: claimed.challanId });
      if (req.io) req.io.emit('transfer_updated', { type: 'cancelled', id: cancelled._id, challanId: cancelled.challanId });
      return res.json(cancelled);
    } catch (error) {
      // A reversal can commit before a subsequent transfer-state write fails.
      // Reconcile against the authoritative Challan before releasing the claim.
      try {
        const authoritative = await Challan.findById(claimed.challanId);
        if (authoritative && authoritative.inventoryPostingStatus === 'reversed') {
          await StockTransfer.updateOne(
            { _id: claimed._id, status: 'cancelling' },
            { $set: { status: 'cancelled', cancelledAt: authoritative.inventoryReversedAt || new Date() } }
          );
        } else {
          await StockTransfer.updateOne(
            { _id: claimed._id, status: 'cancelling' },
            { $set: { status: 'in_transit' } }
          );
        }
      } catch {
        // Retain "cancelling" when the Challan state cannot be read safely.
      }
      throw error;
    }
  } catch (err) { res.status(err.code === 'CHALLAN_ALREADY_REVERSED' ? 409 : (err.statusCode || 500)).json({ error: safeMessage(err, 'Unable to complete the stock transfer'), code: err.code || 'TRANSFER_CANCEL_FAILED' }); }
});

module.exports = router;

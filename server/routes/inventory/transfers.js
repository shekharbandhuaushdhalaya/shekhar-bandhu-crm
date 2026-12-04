const express = require('express');
const mongoose = require('mongoose');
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
    res.status(500).json({ error: err.message });
  }
});

// POST /api/inventory/transfers — Create a transfer request
router.post('/', authorize('inventory:create'), idempotency, async (req, res) => {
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
    res.status(500).json({ error: err.message });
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
      return res.status(err.statusCode || 409).json({ error: err.message, code: err.code });
    }

    transfer.approvedBy = req.user ? req.user.name : 'Warehouse Manager';
    transfer.approvedAt = new Date();
    await transfer.save();

    if (req.io) req.io.emit('transfer_updated', { type: 'approved', id: transfer._id });
    res.json({ message: 'Stock transfer request approved', transfer });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/inventory/transfers/:id/reject — Reject transfer request
router.patch('/:id/reject', authorize('inventory:edit'), idempotency, async (req, res) => {
  try {
    const rejectionReason = getStockTransferRejectionReason(req.body);
    const transfer = await StockTransfer.findById(req.params.id);
    if (!transfer) return res.status(404).json({ error: 'Transfer not found' });
    assertCanRejectStockTransfer(transfer);

    transfer.status = 'cancelled';
    transfer.notes = (transfer.notes ? transfer.notes + '\n' : '') + `Rejected: ${rejectionReason || 'No reason provided'}`;
    await transfer.save();

    if (req.io) req.io.emit('transfer_updated', { type: 'rejected', id: transfer._id });
    res.json({ message: 'Stock transfer request rejected', transfer });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
  }
});

// PATCH /api/inventory/transfers/:id/ship — create and post the authoritative Transfer Challan
router.patch('/:id/ship', authorize('inventory:edit'), idempotency, async (req, res) => {
  try {
    const transfer = await StockTransfer.findById(req.params.id);
    if (!transfer) return res.status(404).json({ error: 'Transfer not found', code: 'TRANSFER_NOT_FOUND' });
    if (transfer.status !== 'pending') return res.status(400).json({ error: `Cannot ship transfer in status: ${transfer.status}`, code: 'TRANSFER_NOT_SHIPPABLE' });

    if (transfer.fromWarehouseId.equals(transfer.toWarehouseId)) return res.status(400).json({ error: 'Source and target warehouses must be different', code: 'SAME_WAREHOUSE_TRANSFER' });
    const fromW = await Warehouse.findById(transfer.fromWarehouseId);
    const toW = await Warehouse.findById(transfer.toWarehouseId);
    if (!fromW || !toW) return res.status(404).json({ error: 'Source or target warehouse not found', code: 'WAREHOUSE_NOT_FOUND' });

    let challan = transfer.challanId ? await Challan.findById(transfer.challanId) : null;
    if (!challan) challan = await Challan.findOne({ stockTransferId: transfer._id });
    if (!challan) {
      const challanNo = await generateAtomicDocumentNumber('transferChallanNo', 'TR-CH-', 5);
      challan = await Challan.create({
        challanNo,
        date: new Date(),
        challanType: 'transfer',
        stockTransferId: transfer._id,
        warehouseId: fromW._id,
        warehouseName: fromW.name,
        destinationWarehouseId: toW._id,
        destinationWarehouseName: toW.name,
        partyName: toW.name,
        partyAddress: toW.addressLine1 || '',
        partyCity: toW.city || '',
        shippingAddress: [toW.addressLine1, toW.city, toW.state, toW.pincode].filter(Boolean).join(', '),
        items: transfer.items.map(i => ({ productId: i.productId, name: i.productName || 'Product', qty: Number(i.qtyBoxes), packing: Number(i.packing) || 1, batchNo: i.batchNo || '' })),
        status: 'draft', mode: 'regular', deductInventory: true
      });
    }
    const posted = await postChallanInventory(challan, { userId: req.user?.id || null, createdBy: req.user?.name || 'System' });
    transfer.challanId = posted._id;
    transfer.challanNo = posted.challanNo;
    transfer.status = 'in_transit';
    transfer.approvedBy = req.user?.name || 'System';
    transfer.shippedAt = transfer.shippedAt || new Date();
    await transfer.save();

    if (req.io) {
      req.io.emit('transfer_updated', { type: 'shipped', id: transfer._id, challanId: posted._id });
      req.io.emit('inventory_updated', { type: 'challan_transfer_posted', challanId: posted._id, transferId: transfer._id });
    }
    res.json({ transfer, challan: posted });
  } catch (err) {
    res.status(err.code === 'INSUFFICIENT_STOCK' ? 400 : 500).json({ error: err.message, code: err.code || 'TRANSFER_SHIP_FAILED' });
  }
});

// PATCH /api/inventory/transfers/:id/receive — receipt only changes logistics status;
// physical stock was already moved by the Transfer Challan at shipment/posting.
router.patch('/:id/receive', authorize('inventory:edit'), idempotency, async (req, res) => {
  try {
    const transfer = await StockTransfer.findById(req.params.id);
    if (!transfer) return res.status(404).json({ error: 'Transfer not found', code: 'TRANSFER_NOT_FOUND' });
    if (transfer.status !== 'in_transit') return res.status(400).json({ error: `Cannot receive transfer in status: ${transfer.status}`, code: 'TRANSFER_NOT_IN_TRANSIT' });
    transfer.status = 'completed';
    transfer.approvedBy = req.user?.name || 'System';
    transfer.receivedAt = new Date();
    await transfer.save();
    if (req.io) req.io.emit('transfer_updated', { type: 'received', id: transfer._id, challanId: transfer.challanId });
    res.json(transfer);
  } catch (err) { res.status(500).json({ error: err.message, code: 'TRANSFER_RECEIVE_FAILED' }); }
});

// PATCH /api/inventory/transfers/:id/cancel — pending requests cancel directly; posted transfers reverse their Challan
router.patch('/:id/cancel', authorize('inventory:edit'), idempotency, async (req, res) => {
  try {
    const transfer = await StockTransfer.findById(req.params.id);
    if (!transfer) return res.status(404).json({ error: 'Transfer not found', code: 'TRANSFER_NOT_FOUND' });
    if (transfer.status === 'completed') return res.status(400).json({ error: 'Completed transfers require a controlled Challan reversal process', code: 'TRANSFER_COMPLETED_IMMUTABLE' });
    if (transfer.status === 'cancelled') return res.status(400).json({ error: 'Transfer is already cancelled', code: 'TRANSFER_ALREADY_CANCELLED' });

    if (transfer.status === 'in_transit') {
      if (!transfer.challanId) return res.status(409).json({ error: 'Transfer has no authoritative Challan', code: 'TRANSFER_CHALLAN_REQUIRED' });
      const challan = await Challan.findById(transfer.challanId);
      if (!challan) return res.status(404).json({ error: 'Authoritative Transfer Challan not found', code: 'CHALLAN_NOT_FOUND' });
      if (challan.inventoryPostingStatus !== 'reversed') {
        await reverseChallanInventory(challan, { userId: req.user?.id || null, createdBy: req.user?.name || 'System' });
      }
    }
    transfer.status = 'cancelled';
    transfer.cancelledAt = new Date();
    await transfer.save();
    if (req.io) req.io.emit('transfer_updated', { type: 'cancelled', id: transfer._id, challanId: transfer.challanId });
    res.json(transfer);
  } catch (err) { res.status(err.code === 'CHALLAN_ALREADY_REVERSED' ? 400 : 500).json({ error: err.message, code: err.code || 'TRANSFER_CANCEL_FAILED' }); }
});

module.exports = router;

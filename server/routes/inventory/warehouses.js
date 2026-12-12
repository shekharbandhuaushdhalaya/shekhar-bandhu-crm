const express = require('express');
const mongoose = require('mongoose');
const { authorize } = require('../../middleware/authorize');
const Warehouse = require('../../models/Warehouse');
const InventoryEntry = require('../../models/InventoryEntry');
const StockLedger = require('../../models/StockLedger');
const RawMaterialEntry = require('../../models/RawMaterialEntry');
const RawMaterialLedger = require('../../models/RawMaterialLedger');
const Stocktake = require('../../models/Stocktake');
const StockTransfer = require('../../models/StockTransfer');
const Challan = require('../../models/Challan');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const idempotency = require('../../middleware/idempotency');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');
const router = express.Router();

const warehouseReferenceChecks = [
  { model: InventoryEntry, filter: id => ({ warehouseId: id }) },
  { model: StockLedger, filter: id => ({ warehouseId: id }) },
  { model: RawMaterialEntry, filter: id => ({ warehouseId: id }) },
  { model: RawMaterialLedger, filter: id => ({ warehouseId: id }) },
  { model: Stocktake, filter: id => ({ warehouseId: id }) },
  { model: StockTransfer, filter: id => ({ $or: [{ fromWarehouseId: id }, { toWarehouseId: id }] }) },
  { model: Challan, filter: id => ({ $or: [{ warehouseId: id }, { destinationWarehouseId: id }] }) },
];

// GET /api/warehouses
router.get('/', authorize('inventory:view'), async (req, res) => {
  try {
    const warehouses = await Warehouse.find().sort({ name: 1 }).lean();
    res.json(warehouses);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/warehouses
router.post('/', authorize('inventory:create'), validate(schemas.warehouseSchema), idempotency, async (req, res) => {
  try {
    const { name, addressLine1, addressLine2, city, state, pincode, contactPerson, phone } = req.body;
    if (!name || !name.trim()) return res.status(400).json({ error: 'Warehouse name is required' });
    const exists = await Warehouse.findOne({ name: { $regex: `^${name.trim()}$`, $options: 'i' } }).lean();
    if (exists) return res.status(409).json({ error: 'A warehouse with this name already exists' });
    const warehouse = await Warehouse.create({ name: name.trim(), addressLine1, addressLine2, city, state, pincode, contactPerson, phone });
    if (req.io) {
      req.io.emit('warehouse_updated', { type: 'created', id: warehouse._id });
    }
    res.status(201).json(warehouse);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the warehouse request' });
  }
});

// PUT /api/warehouses/:id
router.put('/:id', authorize('inventory:edit'), validate(schemas.warehouseSchema.partial()), idempotency, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid warehouse identifier' });
    // A partial schema re-materialises defaults, so only keys the caller supplied may be applied.
    const parsed = schemas.warehouseSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid warehouse update fields' });
    const suppliedKeys = new Set(Object.keys(req.body || {}));
    const updateData = Object.fromEntries(Object.entries(parsed.data).filter(([key]) => suppliedKeys.has(key)));
    const warehouse = await Warehouse.findOne({ _id: { $eq: new mongoose.Types.ObjectId(req.params.id) } });
    if (!warehouse) return res.status(404).json({ error: 'Warehouse not found' });
    Object.assign(warehouse, updateData);
    await warehouse.save();
    if (req.io) {
      req.io.emit('warehouse_updated', { type: 'updated', id: warehouse._id });
    }
    res.json(warehouse);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the warehouse request' });
  }
});

// DELETE /api/warehouses/:id
// Preserve historical inventory and document references: warehouses are not hard-deletable
// while any stock, ledger, stocktake, transfer or Challan record points to them.
router.delete('/:id', authorize('inventory:delete'), idempotency, async (req, res) => {
  try {
    const warehouse = await Warehouse.findById(req.params.id).select('_id').lean();
    if (!warehouse) return res.status(404).json({ error: 'Warehouse not found', code: 'WAREHOUSE_NOT_FOUND' });

    const references = await Promise.all(warehouseReferenceChecks.map(async ({ model, filter }) => ({
      collection: model.collection.name,
      count: await model.countDocuments(filter(warehouse._id)),
    })));
    const blockingReferences = references.filter(reference => reference.count > 0);
    if (blockingReferences.length) {
      return res.status(409).json({
        error: 'Warehouse cannot be deleted because inventory or historical records still reference it',
        code: 'WAREHOUSE_IN_USE',
        references: blockingReferences,
      });
    }

    await Warehouse.deleteOne({ _id: warehouse._id });
    if (req.io) req.io.emit('warehouse_updated', { type: 'deleted', id: warehouse._id });
    res.json({ success: true });
  } catch (err) {
    sendInternalError(err, req, res, { code: 'WAREHOUSE_DELETE_FAILED' });
  }
});

module.exports = router;

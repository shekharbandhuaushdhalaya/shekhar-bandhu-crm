const express = require('express');
const mongoose = require('mongoose');
const { authorize } = require('../../middleware/authorize');
const Warehouse = require('../../models/Warehouse');
const ManufacturingUnit = require('../../models/ManufacturingUnit');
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

// A production-house warehouse is what ties a manufacturing unit to its raw-material and
// finished-goods stock; batch launch refuses to run without one, so the mapping has to be
// settable here rather than only by creating a unit from scratch.
async function resolveWarehouseMapping({ type, manufacturingUnitId, excludeWarehouseId = null }) {
  const warehouseType = type || 'main';
  if (warehouseType !== 'manufacturing') {
    if (manufacturingUnitId) {
      throw Object.assign(new Error('Only a manufacturing warehouse can be mapped to a manufacturing unit'), { status: 400, code: 'WAREHOUSE_UNIT_MAPPING_NOT_ALLOWED' });
    }
    return { type: warehouseType, manufacturingUnitId: null };
  }
  if (!manufacturingUnitId) {
    throw Object.assign(new Error('A manufacturing warehouse must be mapped to a manufacturing unit'), { status: 400, code: 'MANUFACTURING_UNIT_REQUIRED' });
  }
  const unit = await ManufacturingUnit.findById(new mongoose.Types.ObjectId(manufacturingUnitId)).lean();
  if (!unit) {
    throw Object.assign(new Error('Manufacturing unit not found'), { status: 404, code: 'MANUFACTURING_UNIT_NOT_FOUND' });
  }
  const mappingFilter = { type: { $eq: 'manufacturing' }, manufacturingUnitId: { $eq: new mongoose.Types.ObjectId(manufacturingUnitId) } };
  if (excludeWarehouseId) mappingFilter._id = { $ne: new mongoose.Types.ObjectId(String(excludeWarehouseId)) };
  const existing = await Warehouse.findOne(mappingFilter).select('_id name').lean();
  if (existing) {
    throw Object.assign(new Error(`${unit.name} already has a production-house warehouse`), { status: 409, code: 'MANUFACTURING_WAREHOUSE_EXISTS', warehouseId: String(existing._id) });
  }
  return { type: warehouseType, manufacturingUnitId: new mongoose.Types.ObjectId(manufacturingUnitId) };
}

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
    const { name, addressLine1, addressLine2, city, state, pincode, contactPerson, phone, type, manufacturingUnitId } = req.body;
    if (!name || !name.trim()) return res.status(400).json({ error: 'Warehouse name is required' });
    const exists = await Warehouse.findOne({ name: { $regex: `^${name.trim()}$`, $options: 'i' } }).lean();
    if (exists) return res.status(409).json({ error: 'A warehouse with this name already exists' });
    const mapping = await resolveWarehouseMapping({ type, manufacturingUnitId });
    const warehouse = await Warehouse.create({
      name: name.trim(), addressLine1, addressLine2, city, state, pincode, contactPerson, phone,
      type: mapping.type,
      manufacturingUnitId: mapping.manufacturingUnitId,
    });
    if (req.io) {
      req.io.emit('warehouse_updated', { type: 'created', id: warehouse._id });
    }
    res.status(201).json(warehouse);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code, ...(err.warehouseId ? { warehouseId: err.warehouseId } : {}) });
    // The unique index on manufacturingUnitId is the race-safe half of the same rule.
    if (err.code === 11000) return res.status(409).json({ error: 'This manufacturing unit already has a production-house warehouse', code: 'MANUFACTURING_WAREHOUSE_EXISTS' });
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
    // Validate the mapping against the state the row will hold, not the request alone: a
    // change of type alone still has to keep a unit, and a unit alone still needs the type.
    // An update that touches neither keeps whatever mapping the row already has, so a legacy
    // manufacturing row without a unit stays renameable until someone sets the mapping.
    const touchesMapping = suppliedKeys.has('type') || suppliedKeys.has('manufacturingUnitId');
    const mapping = touchesMapping
      ? await resolveWarehouseMapping({
        type: suppliedKeys.has('type') ? updateData.type : warehouse.type,
        manufacturingUnitId: suppliedKeys.has('manufacturingUnitId') ? updateData.manufacturingUnitId : warehouse.manufacturingUnitId,
        excludeWarehouseId: warehouse._id,
      })
      : { type: warehouse.type, manufacturingUnitId: warehouse.manufacturingUnitId };
    Object.assign(warehouse, { ...updateData, ...mapping });
    await warehouse.save();
    if (req.io) {
      req.io.emit('warehouse_updated', { type: 'updated', id: warehouse._id });
    }
    res.json(warehouse);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code, ...(err.warehouseId ? { warehouseId: err.warehouseId } : {}) });
    if (err.code === 11000) return res.status(409).json({ error: 'This manufacturing unit already has a production-house warehouse', code: 'MANUFACTURING_WAREHOUSE_EXISTS' });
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

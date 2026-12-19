const express = require('express');
const mongoose = require('mongoose');
const { authorize } = require('../../middleware/authorize');
const ManufacturingUnit = require('../../models/ManufacturingUnit');
const { createManufacturingUnitWithWarehouse } = require('../../services/manufacturingUnitSetupService');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const idempotency = require('../../middleware/idempotency');
const { sendInternalError } = require('../../utils/sendInternalError');

const router = express.Router();

// GET /api/manufacturing-units — List all manufacturing units
router.get('/', authorize('manufacturing:view'), async (req, res) => {
  try {
    const units = await ManufacturingUnit.find({}).sort({ name: 1 }).lean();
    res.json(units);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/manufacturing-units — Create a manufacturing unit and its production-house warehouse atomically
router.post('/', authorize('manufacturing:create'), validate(schemas.manufacturingUnitSchema), idempotency, async (req, res) => {
  try {
    const { name, code, addressLine1, city, state, pincode, contactPerson, phone } = req.body;

    const existing = await ManufacturingUnit.findOne({
      $or: [
        { name: name.trim() },
        { code: code.trim().toUpperCase() }
      ]
    });
    if (existing) {
      return res.status(400).json({ error: 'Manufacturing unit with this name or code already exists' });
    }

    const { unit, warehouse } = await createManufacturingUnitWithWarehouse({
      name: name.trim(),
      code: code.trim().toUpperCase(),
      addressLine1: addressLine1 ? addressLine1.trim() : '',
      city: city ? city.trim() : '',
      state: state ? state.trim() : '',
      pincode: pincode ? pincode.trim() : '',
      contactPerson: contactPerson ? contactPerson.trim() : '',
      phone: phone ? phone.trim() : ''
    });

    if (req.io) {
      req.io.emit('mfg_unit_updated', { type: 'created', id: unit._id });
      req.io.emit('warehouse_updated', { type: 'created', id: warehouse._id });
    }
    res.status(201).json({ ...unit.toObject(), productionWarehouseId: warehouse._id });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'A manufacturing unit or production-house warehouse with this identity already exists' });
    }
    sendInternalError(err, req, res);
  }
});

// PUT /api/manufacturing-units/:id — Update a manufacturing unit
router.put('/:id', authorize('manufacturing:edit'), validate(schemas.manufacturingUnitSchema.partial()), idempotency, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid manufacturing unit identifier' });
    const unitId = new mongoose.Types.ObjectId(req.params.id);
    const { name, code, addressLine1, city, state, pincode, contactPerson, phone, isActive } = req.body;
    const updateFields = {};

    if (name !== undefined) updateFields.name = name.trim();
    if (code !== undefined) updateFields.code = code.trim().toUpperCase();
    if (addressLine1 !== undefined) updateFields.addressLine1 = addressLine1.trim();
    if (city !== undefined) updateFields.city = city.trim();
    if (state !== undefined) updateFields.state = state.trim();
    if (pincode !== undefined) updateFields.pincode = pincode.trim();
    if (contactPerson !== undefined) updateFields.contactPerson = contactPerson.trim();
    if (phone !== undefined) updateFields.phone = phone.trim();
    if (isActive !== undefined) updateFields.isActive = isActive;

    const updated = await ManufacturingUnit.findOneAndUpdate(
      { _id: { $eq: unitId } },
      { $set: updateFields },
      { returnDocument: 'after', runValidators: true }
    );
    if (!updated) return res.status(404).json({ error: 'Manufacturing unit not found' });
    res.json(updated);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// DELETE /api/manufacturing-units/:id — Delete a manufacturing unit
router.delete('/:id', authorize('manufacturing:delete'), idempotency, async (req, res) => {
  try {
    // Check if any batches exist under this unit
    const BatchProduction = require('../../models/BatchProduction');
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid manufacturing unit identifier' });
    const unitId = new mongoose.Types.ObjectId(req.params.id);
    const hasBatches = await BatchProduction.countDocuments({ manufacturingUnitId: { $eq: unitId } });
    if (hasBatches > 0) {
      return res.status(400).json({ error: 'Cannot delete manufacturing unit with active or historical batch records' });
    }

    const deleted = await ManufacturingUnit.findOneAndDelete({ _id: { $eq: unitId } });
    if (!deleted) return res.status(404).json({ error: 'Manufacturing unit not found' });
    if (req.io) {
      req.io.emit('mfg_unit_updated', { type: 'deleted', id: req.params.id });
    }
    res.json({ message: 'Manufacturing unit deleted successfully', id: req.params.id });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;

// Picking the warehouse a raw-material movement belongs to. Shared by the material routes, the
// entry handlers and the purchase handlers, so it lives on its own rather than in one of them.
const mongoose = require('mongoose');
const Warehouse = require('../../models/Warehouse');

async function resolveRawMaterialWarehouse({ warehouseId, manufacturingUnitId, session } = {}) {
  if (warehouseId) {
    if (typeof warehouseId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(warehouseId)) throw Object.assign(new Error('A valid warehouse identifier is required'), { code: 'INVALID_WAREHOUSE_ID' });
    const warehouse = await Warehouse.findById(new mongoose.Types.ObjectId(warehouseId)).session(session || null);
    if (!warehouse) { const e = new Error('Warehouse not found'); e.code = 'WAREHOUSE_NOT_FOUND'; throw e; }
    return warehouse;
  }
  if (manufacturingUnitId) {
    if (typeof manufacturingUnitId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(manufacturingUnitId)) throw Object.assign(new Error('A valid manufacturing unit identifier is required'), { code: 'INVALID_MANUFACTURING_UNIT_ID' });
    const warehouse = await Warehouse.findOne({ manufacturingUnitId: { $eq: new mongoose.Types.ObjectId(manufacturingUnitId) }, type: { $eq: 'manufacturing' } }).session(session || null);
    if (!warehouse) { const e = new Error('No manufacturing warehouse is mapped to this manufacturing unit'); e.code = 'MANUFACTURING_WAREHOUSE_NOT_MAPPED'; throw e; }
    return warehouse;
  }
  const manufacturing = await Warehouse.find({ type: 'manufacturing' }).sort({ isDefault: -1, createdAt: 1 }).limit(2).session(session || null);
  if (manufacturing.length === 1) return manufacturing[0];
  const defaults = await Warehouse.find({ isDefault: true }).limit(2).session(session || null);
  if (defaults.length === 1) return defaults[0];
  const e = new Error('warehouseId is required because the firm has more than one possible raw-material warehouse');
  e.code = 'WAREHOUSE_REQUIRED';
  throw e;
}

module.exports = { resolveRawMaterialWarehouse };

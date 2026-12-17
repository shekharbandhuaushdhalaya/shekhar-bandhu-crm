'use strict';

/**
 * Load the read-only material and stock snapshot used by the batch preview.
 * All reads stay on the tenant-scoped Mongoose models supplied by the route.
 */
async function loadBatchPreviewReadData({
  ingredients = [],
  manufacturingUnitId = null,
  models,
  resolveManufacturingWarehouse,
  now = new Date()
}) {
  const { RawMaterial, RawMaterialEntry } = models;
  const rawMaterialIds = [...new Set(ingredients
    .map(ingredient => ingredient && ingredient.rawMaterialId)
    .filter(Boolean)
    .map(id => String(id).toLowerCase()))];

  const materialsById = new Map();
  const availableQtyByMaterialId = new Map();
  if (!rawMaterialIds.length) {
    return { manufacturingWarehouse: null, materialsById, availableQtyByMaterialId };
  }

  const materials = await RawMaterial.find({ _id: { $in: rawMaterialIds } }).limit(rawMaterialIds.length).lean();
  for (const material of materials) {
    materialsById.set(String(material._id).toLowerCase(), material);
  }
  // Match the former per-ingredient flow: a missing material is skipped before
  // resolving a manufacturing warehouse or querying its stock.
  const existingMaterialIds = materials.map(material => String(material._id));
  if (!existingMaterialIds.length) {
    return { manufacturingWarehouse: null, materialsById, availableQtyByMaterialId };
  }

  const manufacturingWarehouse = manufacturingUnitId
    ? await resolveManufacturingWarehouse(manufacturingUnitId)
    : null;
  const stockFilter = {
    rawMaterialId: { $in: existingMaterialIds },
    qcStatus: 'approved',
    expiryDate: { $gt: now }
  };
  if (manufacturingWarehouse) stockFilter.warehouseId = manufacturingWarehouse._id;
  const entries = await RawMaterialEntry.find(stockFilter).lean();

  for (const entry of entries) {
    const id = String(entry.rawMaterialId).toLowerCase();
    const available = Math.max(0, Number(entry.qty || 0) - Number(entry.reservedQty || 0));
    availableQtyByMaterialId.set(id, (availableQtyByMaterialId.get(id) || 0) + available);
  }

  return { manufacturingWarehouse, materialsById, availableQtyByMaterialId };
}

module.exports = { loadBatchPreviewReadData };

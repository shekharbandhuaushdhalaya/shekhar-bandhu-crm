/**
 * Read-only, tenant-scoped bulk loader for production-plan creation.
 * The caller supplies tenant-aware Mongoose models; this service never bypasses
 * their query middleware or changes stock.
 */
async function loadProductionPlanReadData({ productIds, warehouseId, models, now = new Date() }) {
  const { BillOfMaterials, Product, RawMaterial, RawMaterialEntry } = models || {};
  if (!BillOfMaterials || !Product || !RawMaterial || !RawMaterialEntry) {
    throw new TypeError('Production-plan read models are required');
  }
  const normalizedProductIds = [...new Set((productIds || []).map(id => String(id).toLowerCase()))];
  if (!normalizedProductIds.length) {
    return {
      bomByProductId: new Map(),
      productsById: new Map(),
      materialsById: new Map(),
      availableQtyByMaterialId: new Map()
    };
  }

  const [boms, products] = await Promise.all([
    BillOfMaterials.find({ productId: { $in: normalizedProductIds }, isActive: true })
      .sort({ isDefault: -1, updatedAt: -1 }).lean(),
    Product.find({ _id: { $in: normalizedProductIds } }).lean()
  ]);

  // The original findOne sort selected the first active recipe per product.
  const bomByProductId = new Map();
  for (const bom of boms) {
    const id = String(bom.productId).toLowerCase();
    if (!bomByProductId.has(id)) bomByProductId.set(id, bom);
  }
  const productsById = new Map(products.map(product => [String(product._id).toLowerCase(), product]));

  const materialIds = [...new Set(boms.flatMap(bom =>
    (Array.isArray(bom.ingredients) ? bom.ingredients : [])
      .map(ingredient => ingredient.rawMaterialId ? String(ingredient.rawMaterialId).toLowerCase() : null)
      .filter(Boolean)
  ))];

  if (!materialIds.length) {
    return { bomByProductId, productsById, materialsById: new Map(), availableQtyByMaterialId: new Map() };
  }

  const [materials, entries] = await Promise.all([
    RawMaterial.find({ _id: { $in: materialIds } }).lean(),
    RawMaterialEntry.find({
      warehouseId,
      rawMaterialId: { $in: materialIds },
      qcStatus: 'approved',
      expiryDate: { $gt: now }
    }).lean()
  ]);

  const materialsById = new Map(materials.map(material => [String(material._id).toLowerCase(), material]));
  const availableQtyByMaterialId = new Map();
  for (const entry of entries) {
    const id = String(entry.rawMaterialId).toLowerCase();
    const available = Math.max(0, Number(entry.qty || 0) - Number(entry.reservedQty || 0));
    availableQtyByMaterialId.set(id, (availableQtyByMaterialId.get(id) || 0) + available);
  }

  return { bomByProductId, productsById, materialsById, availableQtyByMaterialId };
}

module.exports = { loadProductionPlanReadData };

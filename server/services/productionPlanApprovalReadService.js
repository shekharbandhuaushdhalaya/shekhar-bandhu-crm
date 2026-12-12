const { sortStockLotsFEFO } = require('./productionPlanReservationService');

/**
 * Loads all raw-material metadata and eligible manufacturing stock lots for a
 * production-plan approval in two tenant-scoped reads. The caller owns the
 * transaction/session; this helper performs no writes.
 */
async function loadProductionPlanApprovalReadData({
  rawMaterialIds,
  warehouseId,
  models,
  session,
  now = new Date()
}) {
  const ids = [...new Set((rawMaterialIds || []).map(id => String(id)).filter(Boolean))];
  if (!ids.length) {
    return { materialsById: new Map(), entriesByMaterialId: new Map() };
  }

  const [materials, entries] = await Promise.all([
    models.RawMaterial.find({ _id: { $in: ids } })
      .select('name').session(session).lean(),
    models.RawMaterialEntry.find({
      warehouseId,
      rawMaterialId: { $in: ids },
      qcStatus: 'approved',
      expiryDate: { $gt: now }
    }).session(session).lean()
  ]);

  const materialsById = new Map((materials || []).map(material => [String(material._id), material]));
  const entriesByMaterialId = new Map();
  for (const entry of entries || []) {
    const id = String(entry.rawMaterialId);
    if (!entriesByMaterialId.has(id)) entriesByMaterialId.set(id, []);
    entriesByMaterialId.get(id).push(entry);
  }
  for (const [id, lots] of entriesByMaterialId) {
    entriesByMaterialId.set(id, sortStockLotsFEFO(lots));
  }
  return { materialsById, entriesByMaterialId };
}

module.exports = { loadProductionPlanApprovalReadData };

/**
 * Load BOM material metadata and eligible manufacturing stock lots once for
 * batch creation. The route retains sequential transactional reservation writes.
 */
async function loadBatchReservationReadData({ ingredients, warehouseId, models, session, includeStock = true, now = new Date() }) {
  const rawMaterialIds = [...new Set((ingredients || [])
    .map(item => item && item.rawMaterialId ? String(item.rawMaterialId).toLowerCase() : '')
    .filter(Boolean))];
  if (!rawMaterialIds.length) {
    return { materialsById: new Map(), entriesByMaterialId: new Map() };
  }

  const [materials, entries] = await Promise.all([
    models.RawMaterial.find({ _id: { $in: rawMaterialIds } }).session(session),
    includeStock
      ? models.RawMaterialEntry.find({
        rawMaterialId: { $in: rawMaterialIds },
        warehouseId,
        qcStatus: 'approved',
        expiryDate: { $gt: now }
      }).session(session)
      : Promise.resolve([])
  ]);

  const materialsById = new Map((materials || []).map(item => [String(item._id).toLowerCase(), item]));
  const entriesByMaterialId = new Map();
  for (const entry of entries || []) {
    const id = String(entry.rawMaterialId).toLowerCase();
    if (!entriesByMaterialId.has(id)) entriesByMaterialId.set(id, []);
    entriesByMaterialId.get(id).push(entry);
  }
  for (const [id, lots] of entriesByMaterialId) {
    // Preserve the original batch-creation ordering: expiry ascending, with
    // JavaScript's stable sort retaining the query order for equal expiries.
    entriesByMaterialId.set(id, lots.sort((a, b) => new Date(a.expiryDate) - new Date(b.expiryDate)));
  }
  return { materialsById, entriesByMaterialId };
}

module.exports = { loadBatchReservationReadData };

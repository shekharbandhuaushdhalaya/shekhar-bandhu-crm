const { loadBmrPharmacopoeiaReadData } = require('./bmrPharmacopoeiaReadService');

function idOf(value) {
  if (!value) return '';
  return String(value._id || value);
}

async function loadRawMaterialEntriesById(ingredients = [], RawMaterialEntry) {
  const ids = [...new Set(ingredients.map(item => idOf(item.rawMaterialEntryId)).filter(Boolean))];
  if (!ids.length) return new Map();
  const entries = await RawMaterialEntry.find({ _id: { $in: ids } }).limit(ids.length)
    .select('_id batchNo purchaseRate vendorName qty expiryDate')
    .lean();
  return new Map(entries.map(entry => [String(entry._id), entry]));
}

async function loadBmrTraceabilityReadData({ ingredients = [], RawMaterialEntry, PharmacopoeiaEntry }) {
  const rawMaterialsById = new Map();
  for (const ingredient of ingredients) {
    const material = ingredient.rawMaterialId;
    if (material && typeof material === 'object' && (material._id || material.name)) {
      rawMaterialsById.set(String(material._id || material.name), material);
    }
  }
  const rawMaterials = [...rawMaterialsById.values()];
  const [entriesById, pharmacopoeiaByMaterialId] = await Promise.all([
    loadRawMaterialEntriesById(ingredients, RawMaterialEntry),
    loadBmrPharmacopoeiaReadData({ rawMaterials, PharmacopoeiaEntry })
  ]);
  return { entriesById, pharmacopoeiaByMaterialId };
}

module.exports = { loadRawMaterialEntriesById, loadBmrTraceabilityReadData };

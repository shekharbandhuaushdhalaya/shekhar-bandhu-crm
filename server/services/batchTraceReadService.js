'use strict';

function idString(value) {
  return value ? String(value).toLowerCase() : '';
}

function legacyKey(rawMaterialId, batchNo) {
  return JSON.stringify([idString(rawMaterialId), String(batchNo)]);
}

/**
 * Batch-load backward-trace genealogy reads without weakening lot verification.
 * A broken explicit entry reference is never resolved through a legacy lot match.
 */
async function loadBatchTraceReadData({ ingredients = [], models }) {
  const { RawMaterial, RawMaterialEntry } = models;
  const explicitEntryIds = [...new Set(ingredients
    .map(item => item && item.rawMaterialEntryId)
    .filter(Boolean)
    .map(idString))];
  const materialIds = [...new Set(ingredients
    .map(item => item && item.rawMaterialId)
    .filter(Boolean)
    .map(idString))];
  const legacyFiltersByKey = new Map();
  for (const item of ingredients) {
    if (!item || item.rawMaterialEntryId || !item.batchNo) continue;
    const key = legacyKey(item.rawMaterialId, item.batchNo);
    if (!legacyFiltersByKey.has(key)) {
      const filter = { batchNo: item.batchNo };
      if (item.rawMaterialId) filter.rawMaterialId = item.rawMaterialId;
      legacyFiltersByKey.set(key, filter);
    }
  }

  const entriesById = new Map();
  const legacyCandidatesByKey = new Map();
  const materialsById = new Map();
  const entryFilters = [];
  if (explicitEntryIds.length) entryFilters.push({ _id: { $in: explicitEntryIds } });
  entryFilters.push(...legacyFiltersByKey.values());

  const reads = [];
  if (entryFilters.length) {
    reads.push(RawMaterialEntry.find({ $or: entryFilters }).lean().then(entries => {
      for (const entry of entries) {
        entriesById.set(idString(entry._id), entry);
        const batchNo = String(entry.batchNo || '');
        const specificKey = legacyKey(entry.rawMaterialId, batchNo);
        const broadKey = legacyKey(null, batchNo);
        for (const key of [specificKey, broadKey]) {
          if (!legacyCandidatesByKey.has(key)) legacyCandidatesByKey.set(key, []);
          legacyCandidatesByKey.get(key).push(entry);
        }
      }
    }));
  }
  if (materialIds.length) {
    reads.push(RawMaterial.find({ _id: { $in: materialIds } }).lean().then(materials => {
      for (const material of materials) materialsById.set(idString(material._id), material);
    }));
  }
  await Promise.all(reads);

  return { entriesById, legacyCandidatesByKey, materialsById };
}

module.exports = { loadBatchTraceReadData, legacyKey };

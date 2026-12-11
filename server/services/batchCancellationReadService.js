'use strict';

function consumedEntryIds(ingredients = []) {
  return [...new Set(ingredients
    .map(item => item && item.rawMaterialEntryId ? String(item.rawMaterialEntryId._id || item.rawMaterialEntryId) : '')
    .filter(Boolean))];
}

async function loadRawMaterialEntryDocumentsById(ingredients = [], RawMaterialEntry, session) {
  const ids = consumedEntryIds(ingredients);
  if (!ids.length) return new Map();
  let query = RawMaterialEntry.find({ _id: { $in: ids } });
  if (session) query = query.session(session);
  const entries = await query;
  return new Map(entries.map(entry => [String(entry._id), entry]));
}

module.exports = { consumedEntryIds, loadRawMaterialEntryDocumentsById };

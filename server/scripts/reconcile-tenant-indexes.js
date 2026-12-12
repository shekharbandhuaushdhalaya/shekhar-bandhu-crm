require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

// Identity and session records are global by design and keep their global indexes.
const GLOBAL_BY_DESIGN = new Set(['User', 'RefreshSession', 'Otp']);

function loadTenantModels() {
  const dir = path.join(__dirname, '..', 'models');
  const models = [];
  for (const file of fs.readdirSync(dir).filter(name => name.endsWith('.js'))) {
    const Model = require(path.join(dir, file));
    if (typeof Model !== 'function' || !Model.modelName) continue;
    if (!Model.schema.path('firmId') || GLOBAL_BY_DESIGN.has(Model.modelName)) continue;
    models.push(Model);
  }
  return models;
}

function filterObsoleteIndexes(indexes) {
  return indexes.filter(index => index.unique && !Object.prototype.hasOwnProperty.call(index.key, 'firmId'));
}

async function listObsoleteIndexes(Model) {
  let indexes;
  try {
    indexes = await Model.collection.indexes();
  } catch (err) {
    if (err.code === 26 || /ns does not exist/i.test(err.message)) return [];
    throw err;
  }
  return filterObsoleteIndexes(indexes);
}

async function reconcileTenantIndexes({ apply = false, log = console.log } = {}) {
  const models = loadTenantModels();
  const obsolete = [];
  for (const Model of models) {
    for (const index of await listObsoleteIndexes(Model)) {
      obsolete.push({ Model, index });
    }
  }

  log(`[tenant-indexes] ${models.length} tenant models scanned, ${obsolete.length} global unique index(es) found.`);
  for (const { Model, index } of obsolete) {
    log(`[tenant-indexes] ${Model.modelName}: ${index.name} ${JSON.stringify(index.key)}`);
  }
  if (!apply) {
    if (obsolete.length) log('[tenant-indexes] Dry run. Re-run with --apply to drop these indexes.');
    return obsolete;
  }

  for (const { Model, index } of obsolete) {
    await Model.collection.dropIndex(index.name);
    log(`[tenant-indexes] dropped ${Model.modelName}.${index.name}`);
  }
  log(`[tenant-indexes] Dropped ${obsolete.length} index(es). Restart the API to let Mongoose rebuild the per-firm indexes.`);
  return obsolete;
}

if (require.main === module) {
  const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/shekhar-bandhu-crm';
  const apply = process.argv.includes('--apply');
  mongoose.connect(MONGO_URI)
    .then(async () => {
      const { host, name } = mongoose.connection;
      console.log(`[tenant-indexes] Connected to ${host}/${name}`);
      await reconcileTenantIndexes({ apply });
      await mongoose.disconnect();
    })
    .catch(err => {
      console.error('[tenant-indexes] Failed:', err.message);
      process.exitCode = 1;
    });
}

module.exports = { reconcileTenantIndexes, listObsoleteIndexes, filterObsoleteIndexes, loadTenantModels, GLOBAL_BY_DESIGN };

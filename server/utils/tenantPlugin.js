const mongoose = require('mongoose');
const { getFirmId } = require('./tenantContext');

/**
 * Adds tenant ownership and enforces the active tenant across query/document writes.
 * Models using this plugin must never be queried outside a tenant context unless the
 * caller is an explicit migration/bootstrap script operating on the raw collection.
 */
module.exports = function tenantPlugin(schema) {
  if (!schema.path('firmId')) {
    schema.add({ firmId: { type: mongoose.Schema.Types.ObjectId, ref: 'Firm', index: true, default: null } });
  }

  // Convert business uniqueness to per-firm uniqueness before model compilation.
  // Models must declare uniqueness with schema.index(); inline `unique: true` path
  // options synthesise an index that removeIndex() cannot retire.
  for (const [fields, options] of [...schema.indexes()]) {
    if (!options?.unique || Object.prototype.hasOwnProperty.call(fields, 'firmId')) continue;
    const nextFields = { firmId: 1, ...fields };
    const nextOptions = { ...options };
    delete nextOptions.name;
    // MongoDB rejects an index that is both sparse and partial. A sparse unique index
    // only indexes documents that carry the field, so that behaviour is preserved by
    // requiring the field to exist inside the partial filter instead.
    const sparseKeys = nextOptions.sparse ? Object.keys(fields) : [];
    delete nextOptions.sparse;
    const existingPartial = nextOptions.partialFilterExpression;
    const filters = [{ firmId: { $type: 'objectId' } }];
    if (existingPartial) filters.push(existingPartial);
    sparseKeys.forEach(key => filters.push({ [key]: { $exists: true } }));
    nextOptions.partialFilterExpression = filters.length === 1 ? filters[0] : { $and: filters };
    // removeIndex() takes the field spec in Mongoose 9, not the generated index name.
    schema.removeIndex(fields);
    schema.index(nextFields, nextOptions);
  }

  function addTenantFilter() {
    const firmId = getFirmId();
    if (!firmId) return;
    const query = this.getQuery ? this.getQuery() : {};
    this.setQuery({ $and: [query, { firmId }] });
    stampUpsertOwnership(this, firmId);
  }

  // MongoDB does not copy filter equality into an upserted document when the filter
  // is wrapped in $and, so an upsert would otherwise insert a row with no owner and
  // become invisible to every later tenant-scoped read (each call then upserts again).
  function stampUpsertOwnership(query, firmId) {
    const options = query.getOptions ? query.getOptions() : null;
    if (!options || !options.upsert) return;
    const update = query.getUpdate ? query.getUpdate() : null;
    if (!update || typeof update !== 'object' || Array.isArray(update)) return;
    const keys = Object.keys(update);
    // Replacement documents are handled by findOneAndReplace/replaceOne, which take
    // the ownership from the replacement body instead of an update operator.
    if (!keys.length || keys.some(key => !key.startsWith('$'))) return;
    const declaresOwnership = ['$set', '$setOnInsert'].some(operator => {
      const payload = update[operator];
      return payload && typeof payload === 'object' &&
        Object.keys(payload).some(key => key === 'firmId' || key.startsWith('firmId.'));
    });
    if (declaresOwnership) return;
    query.setUpdate({ ...update, $setOnInsert: { ...(update.$setOnInsert || {}), firmId } });
  }

  const hasFirmPath = key => typeof key === 'string' && (key === 'firmId' || key.startsWith('firmId.'));
  function updatesTenantOwnership(update) {
    if (!update || typeof update !== 'object' || Array.isArray(update)) return false;
    return Object.entries(update).some(([operator, payload]) => {
      if (operator.startsWith('$')) {
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
        const paths = Object.keys(payload);
        if (paths.some(hasFirmPath)) return true;
        // $rename names the destination in the value, not the source key.
        return operator === '$rename' && Object.values(payload).some(hasFirmPath);
      }
      // A replacement document has ordinary top-level field names.
      return hasFirmPath(operator);
    });
  }

  // Use promise-style query middleware. Besides reliably propagating errors, this
  // ensures ownership checks run in the same async tenant context as query execution.
  function rejectTenantOwnershipMutation() {
    if (!getFirmId()) return;
    const update = this.getUpdate ? this.getUpdate() : null;
    if (updatesTenantOwnership(update)) {
      throw new Error('Tenant ownership is immutable; firmId updates are rejected');
    }
  }

  [
    'find', 'findOne', 'findOneAndUpdate', 'findOneAndDelete', 'findOneAndReplace',
    'countDocuments', 'exists', 'distinct', 'deleteMany', 'deleteOne',
    'updateMany', 'updateOne', 'replaceOne'
  ].forEach(hook => {
    schema.pre(hook, rejectTenantOwnershipMutation);
    schema.pre(hook, addTenantFilter);
  });

  // Mongoose bulkWrite does not execute query middleware. Wrap it so tenant
  // scope and immutable ownership are enforced for every supported bulk operation.
  schema.statics.bulkWrite = async function (operations, options) {
    const firmId = getFirmId();
    if (!firmId) return mongoose.Model.bulkWrite.call(this, operations, options);
    if (!Array.isArray(operations)) throw new Error('Tenant-scoped bulkWrite requires an operations array');

    const scopedFilter = filter => ({ $and: [filter || {}, { firmId }] });

    const scopedOperations = operations.map(operation => {
      if (operation.insertOne) {
        const document = { ...operation.insertOne.document };
        if (document.firmId && String(document.firmId) !== String(firmId)) {
          throw new Error('Cross-tenant write rejected');
        }
        document.firmId = firmId;
        return { insertOne: { ...operation.insertOne, document } };
      }
      if (operation.updateOne || operation.updateMany) {
        const key = operation.updateOne ? 'updateOne' : 'updateMany';
        const item = operation[key];
        if (updatesTenantOwnership(item.update)) {
          throw new Error('Tenant ownership is immutable; firmId updates are rejected');
        }
        const update = { ...(item.update || {}) };
        if (item.upsert) update.$setOnInsert = { ...(update.$setOnInsert || {}), firmId };
        return { [key]: { ...item, filter: scopedFilter(item.filter), update } };
      }
      if (operation.replaceOne) {
        const item = operation.replaceOne;
        const replacement = { ...(item.replacement || {}) };
        if (replacement.firmId && String(replacement.firmId) !== String(firmId)) {
          throw new Error('Cross-tenant write rejected');
        }
        replacement.firmId = firmId;
        return { replaceOne: { ...item, filter: scopedFilter(item.filter), replacement } };
      }
      if (operation.deleteOne || operation.deleteMany) {
        const key = operation.deleteOne ? 'deleteOne' : 'deleteMany';
        const item = operation[key];
        return { [key]: { ...item, filter: scopedFilter(item.filter) } };
      }
      throw new Error('Unsupported bulkWrite operation in tenant context');
    });

    return mongoose.Model.bulkWrite.call(this, scopedOperations, options);
  };

  schema.pre('aggregate', function () {
    const firmId = getFirmId();
    if (!firmId) return;
    const stage = { $match: { firmId: new mongoose.Types.ObjectId(String(firmId)) } };
    const first = this.pipeline()[0];
    if (first && (first.$geoNear || first.$search)) this.pipeline().splice(1, 0, stage);
    else this.pipeline().unshift(stage);
  });

  // Mongoose 9 pre hooks are promise-based and no longer receive next().
  schema.pre('save', function () {
    const firmId = getFirmId();
    if (!firmId) return;
    if (!this.firmId) this.firmId = firmId;
    if (this.firmId && String(this.firmId) !== String(firmId)) {
      throw new Error('Cross-tenant write rejected');
    }
  });

  // Model middleware receives the documents as its first argument in Mongoose 9.
  schema.pre('insertMany', function (docs) {
    const firmId = getFirmId();
    if (!firmId) return;
    for (const doc of docs || []) {
      if (!doc.firmId) doc.firmId = firmId;
      if (String(doc.firmId) !== String(firmId)) {
        throw new Error('Cross-tenant write rejected');
      }
    }
  });
};

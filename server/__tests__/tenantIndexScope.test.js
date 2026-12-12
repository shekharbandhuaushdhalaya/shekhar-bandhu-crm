const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');

// Identity and session records are deliberately global: they are looked up before a
// tenant is known (login, OTP, refresh) and must never collide across firms.
const GLOBAL_BY_DESIGN = new Set(['User', 'RefreshSession', 'Otp']);

const modelFiles = fs.readdirSync(path.join(__dirname, '..', 'models'))
  .filter(file => file.endsWith('.js'));

const tenantModels = [];
for (const file of modelFiles) {
  const Model = require(path.join(__dirname, '..', 'models', file));
  if (!Model?.schema || !Model.schema.path('firmId')) continue;
  tenantModels.push(Model);
}

const uniqueIndexes = Model => Model.schema.indexes().filter(([, options]) => options?.unique);

describe('tenant-scoped uniqueness', () => {
  test('every tenant model is discoverable', () => {
    expect(tenantModels.length).toBeGreaterThan(50);
  });

  test('no tenant model keeps a globally unique business index', () => {
    const offenders = [];
    for (const Model of tenantModels) {
      if (GLOBAL_BY_DESIGN.has(Model.modelName)) continue;
      for (const [fields] of uniqueIndexes(Model)) {
        if (!Object.prototype.hasOwnProperty.call(fields, 'firmId')) {
          offenders.push(`${Model.modelName}: ${Object.keys(fields).join('+')}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('a unique index is converted rather than duplicated', () => {
    const Challan = mongoose.model('Challan');
    const fields = uniqueIndexes(Challan).map(([keys]) => Object.keys(keys).join('+'));

    expect(fields).toEqual(expect.arrayContaining(['firmId+challanNo']));
    expect(fields).not.toContain('challanNo');
  });

  test('converted indexes stay partial so legacy documents without a firm still write', () => {
    const Invoice = mongoose.model('Invoice');
    const saleIndex = uniqueIndexes(Invoice)
      .find(([keys]) => Object.keys(keys).join('+') === 'firmId+invoiceNo');

    expect(saleIndex).toBeDefined();
    expect(saleIndex[1].partialFilterExpression).toEqual(expect.objectContaining({
      $and: expect.arrayContaining([{ firmId: { $type: 'objectId' } }]),
    }));
  });

  test('no tenant model declares uniqueness inline on a path', () => {
    // tenantPlugin converts declared indexes only. An inline `unique: true` leaves a
    // global index behind that removeIndex() cannot retire.
    const offenders = [];
    for (const Model of tenantModels) {
      if (GLOBAL_BY_DESIGN.has(Model.modelName)) continue;
      for (const schemaPath of Object.values(Model.schema.paths)) {
        if (schemaPath?.options?.unique) offenders.push(`${Model.modelName}.${schemaPath.path}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test('no converted index is both sparse and partial', () => {
    const offenders = [];
    for (const Model of tenantModels) {
      for (const [fields, options] of uniqueIndexes(Model)) {
        if (options.sparse && options.partialFilterExpression) {
          offenders.push(`${Model.modelName}: ${Object.keys(fields).join('+')}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('a sparse unique index keeps its "field exists" behaviour', () => {
    const Customer = mongoose.model('Customer');
    const emailIndex = uniqueIndexes(Customer)
      .find(([keys]) => Object.keys(keys).join('+') === 'firmId+email');

    expect(emailIndex).toBeDefined();
    expect(emailIndex[1].sparse).toBeUndefined();
    expect(emailIndex[1].partialFilterExpression).toEqual(expect.objectContaining({
      $and: expect.arrayContaining([{ email: { $exists: true } }]),
    }));
  });
});

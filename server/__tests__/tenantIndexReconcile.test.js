const {
  filterObsoleteIndexes,
  loadTenantModels,
  GLOBAL_BY_DESIGN,
} = require('../scripts/reconcile-tenant-indexes');

describe('tenant index reconciliation', () => {
  test('flags only unique indexes without a firm key', () => {
    const indexes = [
      { name: '_id_', key: { _id: 1 } },
      { name: 'firmId_1_sku_1', key: { firmId: 1, sku: 1 }, unique: true },
      { name: 'sku_1', key: { sku: 1 }, unique: true },
      { name: 'firmId_1', key: { firmId: 1 }, unique: true },
      { name: 'name_text', key: { name: 'text' } },
    ];

    expect(filterObsoleteIndexes(indexes).map(index => index.name)).toEqual(['sku_1']);
  });

  test('loads every tenant model and skips global identity models', () => {
    const models = loadTenantModels();
    expect(models.length).toBeGreaterThan(50);

    for (const Model of models) {
      expect(Model.schema.path('firmId')).toBeDefined();
      expect(GLOBAL_BY_DESIGN.has(Model.modelName)).toBe(false);
    }
  });

  test('global-by-design set covers identity and session records', () => {
    expect([...GLOBAL_BY_DESIGN].sort()).toEqual(['Otp', 'RefreshSession', 'User']);
  });
});

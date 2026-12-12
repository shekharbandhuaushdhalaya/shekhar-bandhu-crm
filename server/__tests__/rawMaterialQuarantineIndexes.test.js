const RawMaterialQuarantine = require('../models/RawMaterialQuarantine');

describe('Raw material quarantine stock-entry uniqueness', () => {
  test('enforces one quarantine record per linked stock entry within each tenant', () => {
    const uniqueIndex = RawMaterialQuarantine.schema.indexes().find(([fields, options]) =>
      fields.firmId === 1 && fields.rawMaterialEntryId === 1 && options.unique === true
    );

    expect(uniqueIndex).toBeDefined();
    const clauses = uniqueIndex[1].partialFilterExpression.$and;
    expect(clauses).toHaveLength(2);
    expect(clauses).toEqual(expect.arrayContaining([
      { rawMaterialEntryId: { $type: 'objectId' } },
      { firmId: { $type: 'objectId' } },
    ]));
  });
});

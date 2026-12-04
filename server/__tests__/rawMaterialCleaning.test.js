const fs = require('node:fs');
const path = require('node:path');
const { calculateRawMaterialCleaning } = require('../utils/rawMaterialCleaning');

describe('raw-material cleaning quantity controls', () => {
  test('records the cleaned quantity and calculated loss', () => {
    expect(calculateRawMaterialCleaning({ currentQty: 100, reservedQty: 20, cleanedQty: 92 }))
      .toEqual({ cleanedQty: 92, loss: 8, lossPercent: 8 });
  });

  test('allows cleaning exactly down to the reserved quantity', () => {
    expect(calculateRawMaterialCleaning({ currentQty: 100, reservedQty: 25, cleanedQty: 25 }))
      .toEqual({ cleanedQty: 25, loss: 75, lossPercent: 75 });
  });

  test('rejects cleaning below reserved quantity', () => {
    expect(() => calculateRawMaterialCleaning({ currentQty: 100, reservedQty: 25, cleanedQty: 24 }))
      .toThrow(expect.objectContaining({ statusCode: 409, code: 'CLEANING_BELOW_RESERVED_STOCK' }));
  });

  test('rejects negative, non-finite and over-stock quantities', () => {
    for (const cleanedQty of [-1, NaN, Infinity]) {
      expect(() => calculateRawMaterialCleaning({ currentQty: 10, cleanedQty }))
        .toThrow(expect.objectContaining({ statusCode: 400, code: 'INVALID_CLEANING_QUANTITY' }));
    }
    expect(() => calculateRawMaterialCleaning({ currentQty: 10, cleanedQty: 11 }))
      .toThrow(expect.objectContaining({ statusCode: 400, code: 'CLEANED_QTY_EXCEEDS_STOCK' }));
  });

  test('writes the stock quantity and its loss ledger movement in the same transaction', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/manufacturing/rawMaterials.js'), 'utf8');
    const start = route.indexOf("router.post('/entries/:id/clean'");
    const end = route.indexOf("router.delete('/entries/:id'", start);
    const handler = route.slice(start, end);
    expect(handler).toContain('withTransaction(async session');
    expect(handler).toContain("RawMaterialEntry.findById(req.params.id).session(session)");
    expect(handler).toContain("type: 'ADJUSTMENT'");
    expect(handler).toContain('qty: -adjustment.loss');
    expect(handler).toContain('RawMaterialLedger.create');
    expect(handler).toContain('}], { session });');
    expect(handler).toContain('reservedQty: entry.reservedQty || 0');
  });
});

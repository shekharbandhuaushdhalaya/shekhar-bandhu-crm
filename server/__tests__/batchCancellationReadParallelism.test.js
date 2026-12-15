'use strict';

const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(
  path.join(__dirname, '../routes/manufacturing/batchProductions/corrections.js'),
  'utf8'
);

describe('batch cancellation material read batching', () => {
  test('preloads consumed lot documents in the active transaction before sequential restores', () => {
    const start = source.indexOf("router.patch('/:id/cancel'");
    const end = source.indexOf('\nrouter.', start + 1);
    const route = source.slice(start, end < 0 ? source.length : end);

    expect(route).toMatch(/loadRawMaterialEntryDocumentsById\([\s\S]*?RawMaterialEntry,[\s\S]*?session/);
    expect(route).not.toMatch(/RawMaterialEntry\.findById\(item\.rawMaterialEntryId\)/);
    expect(route).toMatch(/await entry\.save\(\{ session \}\)/);
    expect(route).toMatch(/RawMaterialLedger\.create\(\[/);
  });
});

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(
  path.join(__dirname, '../routes/manufacturing/batchProductions.js'),
  'utf8'
);

describe('batch market-release equipment read batching', () => {
  test('preflight and transactional checks share the bulk equipment lookup', () => {
    const preflightStart = source.indexOf('const equipmentStages = criticalStages.filter');
    const preflightEnd = source.indexOf('const ProductQualitySpecification', preflightStart);
    const transactionStart = source.indexOf('const equipmentStagesInTransaction =');
    const transactionEnd = source.indexOf('const openBatchDeviationsInTransaction', transactionStart);
    const preflight = source.slice(preflightStart, preflightEnd);
    const transaction = source.slice(transactionStart, transactionEnd);

    expect(preflight).toMatch(/loadEquipmentCalibrationById\(equipmentStages, Equipment\)/);
    expect(transaction).toMatch(/loadEquipmentCalibrationById\([\s\S]*?Equipment,[\s\S]*?session/);
    expect(preflight).not.toMatch(/Equipment\.findById\(/);
    expect(transaction).not.toMatch(/Equipment\.findById\(/);
  });
});

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(
  path.join(__dirname, '../routes/manufacturing/batchProductions/qcRelease.js'),
  'utf8'
);

describe('batch market-release equipment read batching', () => {
  test('independent release evidence reads start together before ordered validation', () => {
    const start = source.indexOf('const [clearances, dispensingRecords, retentionSamples, deviationRows, existingRecall] = await Promise.all([');
    const end = source.indexOf('const materialGenealogyIssues =', start);
    const reads = source.slice(start, end);

    expect(start).toBeGreaterThanOrEqual(0);
    expect(reads).toContain('LineClearance.find({ batchId: batch._id })');
    expect(reads).toContain('MaterialDispensing.find({ batchId: batch._id })');
    expect(reads).toContain('RetentionSample.find({ batchId: batch._id })');
    expect(reads).toContain('DeviationCapa.find({ batchId: batch._id');
    expect(reads).toContain('Recall.findOne({');
  });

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

const fs = require('fs');
const path = require('path');

const read = relative => fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');

// The router is a composition root over routes/manufacturing/batchProductions/; a rule
// that must hold for every release path has to look at all of them.
const readBatchProductionRouter = () => {
  const dir = path.join(__dirname, '../routes/manufacturing/batchProductions');
  return [read('routes/manufacturing/batchProductions.js'), ...fs.readdirSync(dir).map(file => fs.readFileSync(path.join(dir, file), 'utf8'))].join('\n');
};

describe('manufacturing recall and market-release concurrency boundary', () => {
  test('recall hold is persisted on the batch inside the recall containment transaction', () => {
    const route = read('routes/manufacturing/recalls.js');
    const transactionStart = route.indexOf('const recall = await withTransaction');
    const transactionEnd = route.indexOf('// PATCH /api/recalls/:id/notify-customer', transactionStart);
    const transaction = route.slice(transactionStart, transactionEnd);

    expect(transactionStart).toBeGreaterThanOrEqual(0);
    expect(transaction).toContain("'recallHold.active': { $ne: true }");
    expect(transaction).toContain("'recallHold.recallId': createdRecall._id");
    expect(transaction).toContain('BatchProduction.updateOne');
    expect(transaction).toContain('batchHold.modifiedCount');
  });

  test('market release refuses an existing recall and rechecks the hold inside its transaction', () => {
    const route = read('routes/manufacturing/batchProductions/qcRelease.js');
    const releaseStart = route.indexOf("router.patch('/:id/release'");
    const release = route.slice(releaseStart);

    expect(releaseStart).toBeGreaterThanOrEqual(0);
    expect(release).toContain('batch.recallHold?.active');
    expect(release).toContain('transactionalRecall');
    expect(release).toContain('current.recallHold?.active');
    expect(release).toContain("code: 'BATCH_RECALL_HOLD'");
  });

  test('release transaction revalidates mutable QA evidence before changing stock saleability', () => {
    const route = read('routes/manufacturing/batchProductions/qcRelease.js');
    const releaseStart = route.indexOf("router.patch('/:id/release'");
    const release = route.slice(releaseStart);
    const transactionStart = release.indexOf('batch = await withTransaction');
    const transactionEnd = release.indexOf('// Issue the batch QR immediately', transactionStart);
    const transaction = release.slice(transactionStart, transactionEnd);

    expect(transaction).toContain('ProductQualitySpecification.findById(current.qcSpecificationId).session(session)');
    expect(transaction).toContain('LineClearance.find({ batchId: current._id }).session(session)');
    expect(transaction).toContain('MaterialDispensing.find({ batchId: current._id }).session(session)');
    expect(transaction).toContain('RetentionSample.find({ batchId: current._id }).session(session)');
    expect(transaction).toMatch(/loadEquipmentCalibrationById\([\s\S]*?Equipment,[\s\S]*?session/);
    expect(transaction).not.toContain('Equipment.findById(stage.equipmentId)');
    expect(transaction).toContain('DeviationCapa.find({');
    expect(transaction).toContain('InventoryEntry.updateMany(');
  });

  test('batch schema retains the recall hold after recall closure; no release path clears it', () => {
    const model = read('models/BatchProduction.js');
    const releaseRoute = readBatchProductionRouter();
    const recallRoute = read('routes/manufacturing/recalls.js');

    expect(model).toContain('recallHold:');
    expect(model).toContain('active: { type: Boolean, default: false }');
    expect(recallRoute).toContain("'recallHold.active': true");
    expect(releaseRoute).toContain('recallHold?.active');
    expect(releaseRoute).not.toContain("'recallHold.active': false");
  });
});

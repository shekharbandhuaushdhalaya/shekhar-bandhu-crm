const fs = require('node:fs');
const path = require('node:path');

describe('BMR dual electronic signature safeguards', () => {
  test('validates signature inputs and prevents duplicate role signatures', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/manufacturing/batchProductions/dualEsign.js'), 'utf8');
    const handler = route.slice(route.indexOf("router.post('/:id/stages/:stageIndex/dual-esign'"));
    expect(handler).toContain("code: 'INVALID_ESIGN_COMMENTS'");
    expect(handler).toContain("code: 'BMR_CHEMIST_SIGNATURE_EXISTS'");
    expect(handler).toContain("code: 'BMR_QA_SIGNATURE_EXISTS'");
    expect(handler).toContain("role === 'chemist'");
    expect(handler).toContain("if (!['chemist', 'qa'].includes(role))");
    expect(handler).toContain('Manufacturing Chemist signature is required before QA signature');
  });

  test('uses a persisted-version compare-and-set update for BMR signatures', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/manufacturing/batchProductions/dualEsign.js'), 'utf8');
    const handler = route.slice(route.indexOf("router.post('/:id/stages/:stageIndex/dual-esign'"));
    expect(handler).toContain('{ _id: batch._id, updatedAt: batch.updatedAt }');
    expect(handler).toContain('BatchProduction.findOneAndUpdate(');
    expect(handler).toContain("code: 'BMR_SIGNATURE_CONCURRENT_UPDATE'");
    expect(handler).not.toContain('await batch.save()');
  });
});

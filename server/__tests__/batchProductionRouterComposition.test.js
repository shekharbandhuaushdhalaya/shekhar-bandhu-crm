// The batch production API is a composition root over one module per concern. This pins
// the shape of that split: every group keeps its routes, and the parent still registers
// all of them, so a group cannot silently drop out of the mount list.
const express = require('express');

const groups = {
  planning: [require('../routes/manufacturing/batchProductions/planning.js'), 2],
  listing: [require('../routes/manufacturing/batchProductions/listing.js'), 2],
  create: [require('../routes/manufacturing/batchProductions/create.js'), 1],
  lifecycle: [require('../routes/manufacturing/batchProductions/lifecycle.js'), 6],
  qcRelease: [require('../routes/manufacturing/batchProductions/qcRelease.js'), 3],
  corrections: [require('../routes/manufacturing/batchProductions/corrections.js'), 2],
  readViews: [require('../routes/manufacturing/batchProductions/readViews.js'), 5],
  documents: [require('../routes/manufacturing/batchProductions/documents.js'), 2],
  analytics: [require('../routes/manufacturing/batchProductions/analytics.js'), 1],
  labelReconciliation: [require('../routes/manufacturing/batchProductions/labelReconciliation.js'), 3],
  jobWork: [require('../routes/manufacturing/batchProductions/jobWork.js'), 3],
  dualEsign: [require('../routes/manufacturing/batchProductions/dualEsign.js'), 1],
  batchQr: [require('../routes/manufacturing/batchProductions/batchQr.js'), 1],
};

function routes(router) {
  return router.stack.flatMap(layer => (layer.route ? [layer.route] : layer.handle?.stack ? routes(layer.handle) : []));
}

describe('batch production router composition', () => {
  test.each(Object.entries(groups))('%s registers its routes', (name, [router, expected]) => {
    expect(routes(router)).toHaveLength(expected);
  });

  test('the mounted router still serves every route', () => {
    const total = Object.values(groups).reduce((sum, [, expected]) => sum + expected, 0);
    expect(routes(require('../routes/manufacturing/batchProductions.js'))).toHaveLength(total);
    expect(total).toBe(32);
  });

  test('a group is mounted exactly once', () => {
    const parent = require('../routes/manufacturing/batchProductions.js');
    expect(parent.stack.filter(layer => layer.handle?.stack)).toHaveLength(Object.keys(groups).length);
  });

  test('the composition root declares no routes of its own', () => {
    const parent = require('../routes/manufacturing/batchProductions.js');
    expect(parent.stack.some(layer => layer.route)).toBe(false);
    expect(express.Router).toBeDefined();
  });
});

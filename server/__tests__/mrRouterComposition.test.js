// The MR API is a composition root over one module per concern. This pins the shape of
// that split so a group cannot silently drop out of the mount list.
const groups = {
  master: [require('../routes/crm/medicalReps/master.js'), 6],
  assignments: [require('../routes/crm/medicalReps/assignments.js'), 5],
  attendance: [require('../routes/crm/medicalReps/attendance.js'), 3],
  visits: [require('../routes/crm/medicalReps/visits.js'), 4],
  expenses: [require('../routes/crm/medicalReps/expenses.js'), 5],
  tourPlans: [require('../routes/crm/medicalReps/tourPlans.js'), 5],
  doctorMatrix: [require('../routes/crm/medicalReps/doctorMatrix.js'), 2],
  samples: [require('../routes/crm/medicalReps/samples.js'), 9],
  reports: [require('../routes/crm/medicalReps/reports.js'), 7],
  leaves: [require('../routes/crm/medicalReps/leaves.js'), 3],
  roi: [require('../routes/crm/medicalReps/roi.js'), 4],
  journeyPlans: [require('../routes/crm/medicalReps/journeyPlans.js'), 3],
  fieldOps: [require('../routes/crm/medicalReps/fieldOps.js'), 9],
};

function routes(router) {
  return router.stack.flatMap(layer => (layer.route ? [layer.route] : layer.handle?.stack ? routes(layer.handle) : []));
}

describe('medical representative router composition', () => {
  test.each(Object.entries(groups))('%s registers its routes', (name, [router, expected]) => {
    expect(routes(router)).toHaveLength(expected);
  });

  test('the mounted router still serves every route', () => {
    const total = Object.values(groups).reduce((sum, [, expected]) => sum + expected, 0);
    expect(routes(require('../routes/crm/medicalReps.js'))).toHaveLength(total);
    expect(total).toBe(65);
  });

  test('a group is mounted exactly once', () => {
    const parent = require('../routes/crm/medicalReps.js');
    expect(parent.stack.filter(layer => layer.handle?.stack)).toHaveLength(Object.keys(groups).length);
  });

  test('the composition root declares no routes of its own', () => {
    const parent = require('../routes/crm/medicalReps.js');
    expect(parent.stack.some(layer => layer.route)).toBe(false);
  });
});

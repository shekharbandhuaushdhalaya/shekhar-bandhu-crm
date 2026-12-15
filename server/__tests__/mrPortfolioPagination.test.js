const fs = require('fs');
const path = require('path');

// The router is a composition root; read the root and every group so a slice can span
// whichever module now owns the route.
const routerDir = path.join(__dirname, '../routes/crm/medicalReps');
const source = [
  fs.readFileSync(path.join(__dirname, '../routes/crm/medicalReps.js'), 'utf8'),
  ...fs.readdirSync(routerDir).map(file => fs.readFileSync(path.join(routerDir, file), 'utf8')),
].join('\n');

function routeBody(start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  if (from < 0 || to < 0) throw new Error('Route boundary not found');
  return source.slice(from, to);
}

test('MR assigned-doctor portfolio is bounded and keeps opt-in pagination metadata', () => {
  const route = routeBody("router.get('/:mrId/assigned-doctors'", '// POST /api/medical-reps/:mrId/location-ping');
  expect(route).toContain('requireMrParamScope()');
  expect(route).toContain('verifyMrAccess(req, req.params.mrId, MedicalRepresentative)');
  expect(route).toContain('parsePagination(req.query, { defaultLimit: hasPagination ? 25 : 1000, maxLimit: 1000 })');
  expect(route).toContain('.sort({ name: 1, _id: 1 })');
  expect(route).toContain('.skip(pagination.skip)');
  expect(route).toContain('.limit(pagination.limit)');
  expect(route).toContain('Doctor.countDocuments(filter)');
  expect(route).toContain("res.set('X-Results-Truncated', 'true')");
  expect(route).toContain('? { items: result, total, page: pagination.page');
});

test('MR journey-plan history is bounded while daily lookup remains a single-record response', () => {
  const route = routeBody("router.get('/:mrId/journey-plans'", '// GET /api/medical-reps/:mrId/scorecard');
  expect(route).toContain('requireMrParamScope()');
  expect(route).toContain('if (date)');
  expect(route).toContain('PermanentJourneyPlan.findOne(filter)');
  expect(route).toContain('parsePagination(req.query, { defaultLimit: hasPagination ? 25 : 1000, maxLimit: 1000 })');
  expect(route).toContain('.skip(pagination.skip)');
  expect(route).toContain('.limit(pagination.limit)');
  expect(route).toContain('PermanentJourneyPlan.countDocuments(filter)');
  expect(route).toContain("res.set('X-Results-Truncated', 'true')");
});

test('MR master list is bounded and retains the legacy array response', () => {
  const route = routeBody("router.get('/', authorize('mr:view')", "router.post('/', authorize('mr:create')");
  expect(route).toContain('parsePagination(req.query, { defaultLimit: hasPagination ? 25 : 1000, maxLimit: 1000 })');
  expect(route).toContain('.sort({ createdAt: -1, _id: -1 })');
  expect(route).toContain('.skip(pagination.skip)');
  expect(route).toContain('.limit(pagination.limit)');
  expect(route).toContain('MedicalRepresentative.countDocuments(filter)');
  expect(route).toContain("res.set('X-Results-Truncated', 'true')");
  expect(route).toContain(': items);');
});

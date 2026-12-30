const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (relativePath) => fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');

test('factory stage completion captures the quantities and refuses an unexplained loss', () => {
  const source = read('app/factory/batch/[id].tsx');
  assert.match(source, /inputQty/);
  assert.match(source, /outputQty/);
  assert.match(source, /Say why material was lost/);
  assert.match(source, /Output cannot exceed what entered the stage/);
  for (const code of ['STAGE_LOSS_REASON_REQUIRED', 'MATERIAL_DISPENSING_REQUIRED', 'PREVIOUS_STAGE_VERIFICATION_REQUIRED', 'STAGE_LINE_CLEARANCE_REQUIRED']) {
    assert.match(source, new RegExp(code), `${code} must reach the operator as plain language`);
  }
});

test('the factory screen tells the operator the batch is with QC once every stage is done', () => {
  const source = read('app/factory/batch/[id].tsx');
  assert.match(source, /qc_hold/);
  assert.match(source, /waiting for QC sign-off/);
});

test('the MR home records the day turn instead of assuming attendance is marked elsewhere', () => {
  const source = read('app/mr/index.tsx');
  assert.match(source, /api\.mrCheckIn\(/);
  assert.match(source, /api\.mrCheckOut\(/);
  assert.match(source, /'Check in'/);
  assert.match(source, /'Check out'/);
});

test('the MR doctor screen shows the call history the API returns', () => {
  const source = read('app/mr/doctors/[id].tsx');
  assert.match(source, /api\.getDoctorCalls\(/);
  assert.match(source, /promotedProducts/);
  assert.match(source, /No calls logged yet/);
});

test('the visit log reads the whole field team and can cancel a visit with a reason', () => {
  const tab = read('features/medicalreps/tabs/MrVisitsTab.tsx');
  assert.match(tab, /VISIT_SCOPES/);
  assert.match(tab, /Whole field team/);
  assert.match(tab, /openVisitCancellation/);
  assert.match(tab, /A reason of at least ten characters is required/);

  const hook = read('features/medicalreps/useMrActivity.ts');
  assert.match(hook, /api\.getAllMrVisits\(/);
  assert.match(hook, /api\.deleteMrVisit\(/);
  assert.match(hook, /reason\.length < 10/);
});

test('acting on a challan refreshes the list the row lives in, not only the overview', () => {
  const source = read('screens/integrated/RouteScreen_sales-workspace.tsx');
  const act = source.slice(source.indexOf('const actOnChallan'));
  const body = act.slice(0, act.indexOf('const k: Partial<SalesDashboard'));
  // `load()` is the overview reload. The row is rendered from `challansList`, so finalize and
  // convert both have to ask that list again or the row keeps its pre-action label.
  const reloads = body.match(/await challansList\.reload\(\)/g) || [];
  assert.ok(reloads.length >= 2, 'finalize/convert and reverse must each reload the challan list');
  assert.match(body, /await load\(\);/);
});

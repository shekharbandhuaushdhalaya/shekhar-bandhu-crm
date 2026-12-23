const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { APP_ROUTES } = require('../.test-dist/constants/routes.js');

// The simple home is plain data and plain functions on purpose, so the test can drive
// it without a phone. These two modules import nothing at runtime, which is what lets
// them be compiled here instead of joining the hand-maintained list in
// scripts/test-frontend.cjs.
const ROOT = path.join(__dirname, '..');
function loadModule(relative) {
  const source = fs.readFileSync(path.join(ROOT, relative), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: relative,
  });
  const module = { exports: {} };
  new Function('exports', 'require', 'module', outputText)(module.exports, require, module);
  return module.exports;
}

const {
  homeModeFor,
  homeProfileFor,
  normalizeHomeRole,
  roleHomeFor,
  flowForButton,
} = loadModule('constants/roleHome.ts');
const {
  GUIDED_FLOWS,
  answeredCount,
  canSubmit,
  createDraft,
  displayValue,
  nextField,
  setDraftField,
  toRequest,
} = loadModule('screens/guided/guidedFlows.ts');

/** A finished receipt: the customer is picked by id, which is what the route requires. */
function receiptDraft(overrides = {}) {
  return {
    ...createDraft('money-received'),
    partyId: '64b7f0c2a1b2c3d4e5f60718',
    partyName: 'Sharma Clinic',
    amount: '750',
    paymentMethod: 'UPI',
    ...overrides,
  };
}

const DEVANAGARI = /[\u0900-\u097F]/;
const routes = new Set(APP_ROUTES.map(route => route.path));
const ROLES = ['admin', 'manager', 'agent', 'mr', 'accounts', 'factory'];

test('an unknown or missing role lands on the office list', () => {
  assert.equal(normalizeHomeRole(undefined), 'office');
  assert.equal(normalizeHomeRole('spaceship'), 'office');
  assert.deepEqual(roleHomeFor('spaceship'), roleHomeFor('admin'));
  for (const role of ROLES) {
    assert.equal(normalizeHomeRole(role), role);
  }
});

test('the workspace profile decides the list before the role does', () => {
  assert.equal(homeProfileFor({ workspaceProfile: 'accounts', role: 'admin' }), 'accounts');
  assert.equal(homeProfileFor({ workspaceProfile: 'MR', role: 'agent' }), 'mr');
  // `office` is the shell every role already shares, so it defers to the role's list.
  assert.deepEqual(roleHomeFor(homeProfileFor({ workspaceProfile: 'office', role: 'agent' })), roleHomeFor('agent'));
  assert.equal(homeProfileFor({ workspaceProfile: null, role: 'factory' }), 'factory');
  assert.equal(homeProfileFor({ workspaceProfile: 'nowhere', role: 'mr' }), 'mr');
  assert.equal(homeProfileFor(null), 'office');
});

test('every role gets a short list of large, real buttons', () => {
  for (const role of ROLES) {
    const buttons = roleHomeFor(role);
    assert.ok(buttons.length >= 4 && buttons.length <= 6, `${role} has ${buttons.length} buttons`);
    const keys = new Set();
    for (const button of buttons) {
      assert.ok(button.key && !keys.has(button.key), `${role} repeats or drops a key: ${button.key}`);
      keys.add(button.key);
      assert.ok(button.en.length > 2, `${role}/${button.key} has no English label`);
      assert.match(button.hi, DEVANAGARI, `${role}/${button.key} has no Hindi label`);
      assert.ok(button.icon, `${role}/${button.key} has no icon`);
      assert.ok(routes.has(button.route), `${role}/${button.key} points at ${button.route}, which is not a route`);
    }
  }
});

test('only the money button opens a guided flow', () => {
  const flows = new Set();
  for (const role of ROLES) {
    for (const button of roleHomeFor(role)) {
      const flow = flowForButton(button);
      if (flow) flows.add(flow);
    }
  }
  assert.deepEqual([...flows], ['money-received']);
});

test('the simple home is on only when the person turned it on', () => {
  assert.equal(homeModeFor(null), 'workspace');
  assert.equal(homeModeFor({}), 'workspace');
  assert.equal(homeModeFor({ simpleHome: false }), 'workspace');
  assert.equal(homeModeFor({ simpleHome: true }), 'simple');
});

test('a flow asks one question at a time and will not save a half-filled draft', () => {
  for (const key of Object.keys(GUIDED_FLOWS)) {
    const draft = createDraft(key);
    const fields = GUIDED_FLOWS[key].fields;
    assert.equal(canSubmit(key, draft), fields.every(field => field.kind === 'choice'));
    assert.deepEqual(nextField(key, draft)?.key, fields.find(field => field.kind !== 'choice')?.key);

    let filled = draft;
    for (const field of fields) {
      filled = setDraftField(filled, field.key, field.kind === 'number' ? '2' : 'x');
    }
    assert.equal(answeredCount(key, filled), fields.length);
    assert.equal(nextField(key, filled), null);
    assert.equal(canSubmit(key, filled), true);
  }
});

test('a zero or blank answer is not an answer', () => {
  const started = receiptDraft({ amount: '' });
  assert.equal(nextField('money-received', started)?.key, 'amount');
  for (const bad of ['0', '', '   ', 'abc', '-2']) {
    const draft = setDraftField(started, 'amount', bad);
    assert.equal(nextField('money-received', draft)?.key, 'amount', `amount accepted ${JSON.stringify(bad)}`);
    assert.equal(canSubmit('money-received', draft), false);
  }
});

test('a receipt is not a receipt until a customer is picked', () => {
  const unpicked = receiptDraft({ partyId: '', partyName: '' });
  assert.equal(nextField('money-received', unpicked)?.key, 'partyId');
  assert.equal(canSubmit('money-received', unpicked), false);
});

test('a finished receipt reaches the payment save with the fields the API reads', () => {
  const when = new Date('2026-01-02T10:00:00.000Z');

  assert.deepEqual(toRequest('money-received', receiptDraft(), when), {
    resource: 'payment',
    payload: {
      type: 'receive',
      partyType: 'Customer',
      partyId: '64b7f0c2a1b2c3d4e5f60718',
      partyName: 'Sharma Clinic',
      amount: 750,
      mode: 'regular',
      paymentMethod: 'UPI',
      date: '2026-01-02',
    },
  });
});

test('the receipt carries the party id the payments route refuses to do without', () => {
  const { payload } = toRequest('money-received', receiptDraft());
  // server/validation/schemas.js: partyId is required unless partyType is Clearing.
  assert.match(payload.partyId, /^[a-f0-9]{24}$/);
  assert.equal(payload.partyType, 'Customer');
  assert.equal(payload.mode, 'regular');
  assert.ok(payload.amount > 0);
});

test('the summary shows the customer name, never the id', () => {
  const draft = receiptDraft();
  const [party] = GUIDED_FLOWS['money-received'].fields;
  assert.equal(displayValue(party, draft), 'Sharma Clinic');
  assert.equal(displayValue(GUIDED_FLOWS['money-received'].fields[1], draft), '750');
});

test('a bill is not a guided flow, because a sale needs an order and a challan first', () => {
  assert.deepEqual(Object.keys(GUIDED_FLOWS), ['money-received']);
  const bill = roleHomeFor('agent').find(button => button.key === 'bill');
  assert.equal(bill.flow, undefined);
  assert.equal(bill.route, '/sales-workspace');
});

test('an unfinished draft refuses to become a request', () => {
  assert.throws(() => toRequest('money-received', createDraft('money-received')), /missing partyId/);
});

test('every question is asked in both languages', () => {
  for (const [key, flow] of Object.entries(GUIDED_FLOWS)) {
    assert.match(flow.hi, DEVANAGARI, `${key} has no Hindi title`);
    assert.match(flow.saveHi, DEVANAGARI, `${key} has no Hindi save label`);
    for (const field of flow.fields) {
      assert.ok(field.en.length > 2, `${key}/${field.key} has no English question`);
      assert.match(field.hi, DEVANAGARI, `${key}/${field.key} has no Hindi question`);
      for (const option of field.options || []) {
        assert.ok(option.en.length > 1);
        // Acronyms such as UPI stay as they are; everything else must be Hindi.
        assert.ok(DEVANAGARI.test(option.hi) || /^[A-Z]{2,}$/.test(option.hi), `${key}/${field.key}/${option.value} has no Hindi label`);
      }
    }
  }
});

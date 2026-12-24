/**
 * C6: the general expenses screen exists and says the right things.
 *
 * The server has answered `GET/POST /api/general-expenses` and nothing in the client called
 * either, so office spending was invisible in the app. The arithmetic lives in
 * features/generalExpenses/expenseCopy.ts, which the runner compiles for these tests.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const copy = require('../.test-dist/features/generalExpenses/expenseCopy.js');

const money = (value) => `₹${value}`;

test('every category the model accepts has a label, and no other category exists', () => {
  const labels = copy.EXPENSE_CATEGORIES.map((row) => row.value);
  assert.deepEqual(labels, [
    'rent', 'utilities', 'office_supplies', 'logistics',
    'salaries', 'maintenance', 'marketing', 'other',
  ]);
  for (const row of copy.EXPENSE_CATEGORIES) {
    assert.equal(copy.categoryLabel(row.value), row.label);
  }
  assert.equal(copy.categoryLabel('nonsense'), 'Other');
});

test('the breakdown sorts by amount and drops categories nobody spent on', () => {
  const rows = copy.categoryBreakdown({
    expenses: [],
    totalAmount: 1000,
    categorySummary: { rent: 700, utilities: 0, marketing: 300 },
  });
  assert.deepEqual(rows.map((row) => row.label), ['Rent', 'Marketing']);
  assert.equal(rows[0].share, 0.7);
});

test('the breakdown survives a missing summary and a zero total', () => {
  assert.deepEqual(copy.categoryBreakdown(null), []);
  assert.deepEqual(copy.categoryBreakdown({ expenses: [], totalAmount: 0, categorySummary: {} }), []);
});

test('the headline names the total, the count and the biggest category', () => {
  const list = {
    expenses: [{}, {}],
    totalAmount: 1000,
    categorySummary: { rent: 900, utilities: 100 },
  };
  assert.equal(copy.headline(list, money), '₹1000 across 2 records, mostly rent');
  assert.equal(copy.headline({ expenses: [], totalAmount: 0, categorySummary: {} }, money), 'No expenses recorded for this filter');
});

test('a draft without a title, or with a zero amount, is refused before it is sent', () => {
  const base = { ...copy.emptyExpense, title: 'Electricity', amount: '500' };
  assert.equal(copy.expenseProblem(base), '');
  assert.match(copy.expenseProblem({ ...base, title: '  ' }), /title/);
  assert.match(copy.expenseProblem({ ...base, amount: '' }), /greater than zero/);
  assert.match(copy.expenseProblem({ ...base, amount: '0' }), /greater than zero/);
  assert.match(copy.expenseProblem({ ...base, amount: '-5' }), /greater than zero/);
  assert.match(copy.expenseProblem({ ...base, date: '11-03-2026' }), /YYYY-MM-DD/);
});

test('the payload sends numbers and an ISO date, and leaves the date out when empty', () => {
  const input = copy.toExpenseInput({
    ...copy.emptyExpense,
    title: ' Diesel ',
    amount: '1250.50',
    date: '2026-03-11',
    vendorName: ' Sharma Fuels ',
    notes: ' truck 2 ',
    category: 'logistics',
    paymentMode: 'cash',
  });
  assert.equal(input.title, 'Diesel');
  assert.equal(input.amount, 1250.5);
  assert.equal(input.vendorName, 'Sharma Fuels');
  assert.equal(input.notes, 'truck 2');
  assert.equal(input.category, 'logistics');
  assert.equal(input.paymentMode, 'cash');
  assert.match(input.date, /^2026-03-1\dT/);
  assert.equal(copy.toExpenseInput({ ...copy.emptyExpense, title: 'a', amount: '1' }).date, undefined);
});

test('a row reads as category, payee and how it was paid, without empty separators', () => {
  const row = { category: 'rent', vendorName: '', paymentMode: 'upi' };
  assert.equal(copy.describeExpense(row), 'Rent · UPI');
});

test('the screen loads, records and filters through the typed client', () => {
  const screen = read('screens/integrated/RouteScreen_general-expenses.tsx');
  assert.match(screen, /api\.getGeneralExpenses\(/);
  assert.match(screen, /can\('payment:create'\)/);
  assert.match(screen, /categoryBreakdown\(/);
  const modal = read('features/generalExpenses/RecordExpenseModal.tsx');
  assert.match(modal, /api\.createGeneralExpense\(/);
  assert.match(modal, /expenseProblem\(draft\)/);
});

test('the route and the navigation entry point at the screen', () => {
  assert.match(read('app/general-expenses/index.tsx'), /RouteScreen_general-expenses/);
  const routes = read('constants/routes.ts');
  assert.match(routes, /path: '\/general-expenses'/);
  assert.match(routes, /'\/general-expenses'/);
});

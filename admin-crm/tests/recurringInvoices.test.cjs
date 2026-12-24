/**
 * C7: the recurring template screen exists, counts down honestly, and never promises an invoice.
 *
 * `POST /api/recurring-invoices/:id/generate-now` raises a sales order, not an invoice, and the
 * screen has to say so: an invoice implies goods left the warehouse, and only a finalised sale
 * challan does that. The arithmetic lives in features/recurringInvoices/recurringCopy.ts.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const copy = require('../.test-dist/features/recurringInvoices/recurringCopy.js');

const today = new Date(2026, 4, 10);
const template = (overrides) => ({
  _id: 'a1',
  templateName: 'Monthly supply',
  customerName: 'Sharma Medicals',
  frequency: 'monthly',
  nextRunDate: new Date(2026, 4, 13).toISOString(),
  status: 'active',
  items: [{ name: 'Dolo 650', qty: 10, rate: 20, packing: 1, gstRate: 12, amount: 224 }],
  totalAmount: 224,
  generatedOrdersCount: 0,
  ...overrides,
});

test('every frequency and status the model accepts has a label', () => {
  assert.deepEqual(copy.FREQUENCIES.map((row) => row.value), ['weekly', 'monthly', 'quarterly']);
  assert.deepEqual(copy.STATUSES.map((row) => row.value), ['active', 'paused', 'cancelled']);
  assert.equal(copy.frequencyLabel('quarterly'), 'Quarterly');
  assert.equal(copy.frequencyLabel('daily'), 'Monthly');
  assert.equal(copy.statusLabel('paused'), 'Paused');
  assert.equal(copy.statusTone('cancelled'), 'danger');
});

test('the countdown reads in days and flips to late when the date has passed', () => {
  assert.equal(copy.daysUntil(new Date(2026, 4, 13), today), 3);
  assert.equal(copy.nextRunLabel(template(), today), 'Runs in 3 days');
  assert.equal(copy.nextRunLabel(template({ nextRunDate: new Date(2026, 4, 10).toISOString() }), today), 'Due today');
  assert.equal(copy.nextRunLabel(template({ nextRunDate: new Date(2026, 4, 11).toISOString() }), today), 'Due tomorrow');
  assert.equal(copy.nextRunLabel(template({ nextRunDate: new Date(2026, 4, 8).toISOString() }), today), '2 days late');
  assert.equal(copy.nextRunLabel(template({ nextRunDate: new Date(2026, 4, 9).toISOString() }), today), '1 day late');
});

test('a cancelled template stops counting down', () => {
  assert.equal(copy.nextRunLabel(template({ status: 'cancelled' }), today), 'Cancelled: no further runs');
});

test('the run order puts active templates first and then the nearest date', () => {
  const rows = [
    template({ _id: 'cancelled', status: 'cancelled' }),
    template({ _id: 'later', nextRunDate: new Date(2026, 5, 1).toISOString() }),
    template({ _id: 'paused', status: 'paused' }),
    template({ _id: 'sooner', nextRunDate: new Date(2026, 4, 11).toISOString() }),
  ];
  assert.deepEqual(copy.runOrder(rows).map((row) => row._id), ['sooner', 'later', 'paused', 'cancelled']);
});

test('the headline counts what is due, and stops counting once a template is paused', () => {
  const rows = [template(), template({ _id: 'b', nextRunDate: new Date(2026, 4, 1).toISOString() }), template({ _id: 'c', status: 'paused' })];
  assert.deepEqual(copy.counts(rows, today), { active: 2, paused: 1, cancelled: 0, dueSoon: 1 });
  assert.equal(copy.headline(rows, today), '3 templates, 2 active, 1 due or overdue');
  assert.equal(copy.headline([], today), 'No recurring templates yet');
  assert.equal(copy.headline([template()], today), '1 template, 1 active');
});

test('a line is priced the way the server prices it, tax included', () => {
  assert.equal(copy.lineAmount({ productId: '', name: 'x', packing: '1', qty: '10', rate: '20', gstRate: '12' }), 224);
  assert.equal(copy.lineAmount({ productId: '', name: 'x', packing: '2', qty: '5', rate: '10', gstRate: '0' }), 100);
  const draft = { ...copy.emptyDraft(), lines: [
    { productId: '', name: 'a', packing: '1', qty: '1', rate: '100', gstRate: '0' },
    { productId: '', name: 'b', packing: '1', qty: '1', rate: '100', gstRate: '18' },
  ] };
  assert.equal(copy.draftTotal(draft), 218);
});

test('a template is refused without a customer, a line, or a positive quantity', () => {
  const base = { ...copy.emptyDraft(), templateName: 'T', customerId: 'c1', customerName: 'C', lines: [copy.emptyLine()] };
  assert.match(copy.draftProblem(base, today), /needs a product/);
  assert.match(copy.draftProblem({ ...base, templateName: ' ' }, today), /name/);
  assert.match(copy.draftProblem({ ...base, customerId: '' }, today), /customer/);
  assert.match(copy.draftProblem({ ...base, lines: [] }, today), /at least one product line/);
  const withProduct = { ...base, lines: [{ ...copy.emptyLine(), name: 'Dolo', rate: '20' }] };
  assert.match(copy.draftProblem({ ...withProduct, lines: [{ ...withProduct.lines[0], qty: '0' }] }, today), /quantity above zero/);
  assert.equal(copy.draftProblem(withProduct, today), '');
});

test('a start date in the past is refused, and an empty one becomes today', () => {
  const base = {
    ...copy.emptyDraft(),
    templateName: 'T',
    customerId: 'c1',
    customerName: 'C',
    lines: [{ ...copy.emptyLine(), name: 'Dolo', rate: '20' }],
  };
  assert.match(copy.draftProblem({ ...base, startDate: '2026-01-01' }, today), /past/);
  assert.match(copy.draftProblem({ ...base, startDate: '01-01-2026' }, today), /YYYY-MM-DD/);
  assert.match(copy.toTemplateInput({ ...base, startDate: '2026-05-10' }).startDate, /^2026-05-09T|^2026-05-10T/);
  const input = copy.toTemplateInput(base);
  assert.equal(input.items[0].qty, 1);
  assert.equal(input.items[0].rate, 20);
  assert.equal(input.items[0].productId, null);
});

test('the row says how many orders it raised, and does not call them invoices', () => {
  assert.equal(copy.describeTemplate(template({ generatedOrdersCount: 3 })), 'Sharma Medicals · Monthly · 1 line · 3 orders raised');
  assert.equal(copy.describeTemplate(template()), 'Sharma Medicals · Monthly · 1 line · nothing raised yet');
  const screen = read('screens/integrated/RouteScreen_recurring-invoices.tsx');
  assert.match(screen, /raises a sales order/i);
  assert.doesNotMatch(screen, /generat\w+ an invoice/i);
});

test('the screen offers generate, pause, resume and cancel within their own permissions', () => {
  const screen = read('screens/integrated/RouteScreen_recurring-invoices.tsx');
  assert.match(screen, /can\('order:create'\)/);
  assert.match(screen, /can\('invoice:edit'\)/);
  assert.match(screen, /api\.generateRecurringNow\(/);
  assert.match(screen, /api\.setRecurringInvoiceStatus\(/);
  assert.match(read('app/recurring-invoices/index.tsx'), /RouteScreen_recurring-invoices/);
  assert.match(read('constants/routes.ts'), /path: '\/recurring-invoices'/);
});

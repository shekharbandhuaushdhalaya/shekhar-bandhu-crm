const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const screenSource = fs.readFileSync(path.join(__dirname, '../app/ageing/index.tsx'), 'utf8');
const apiSource = fs.readFileSync(path.join(__dirname, '../utils/api/domains/finance.ts'), 'utf8');
// The chip owns the 44-point target and the selected state; the screen only says which is selected.
const chipSource = fs.readFileSync(path.join(__dirname, '../components/FilterChip.tsx'), 'utf8');

const contains = (haystack, needle) => assert.ok(haystack.includes(needle), `missing: ${needle}`);

test('receivable ageing offers accessible invoice date period controls with 44-point targets', () => {
  contains(screenSource, 'Invoice date window (ageing is calculated as of today)');
  contains(screenSource, "{ id: 'thisMonth', label: 'This month' }");
  contains(screenSource, "{ id: 'lastMonth', label: 'Last month' }");
  contains(screenSource, "{ id: 'thisQuarter', label: 'This quarter' }");
  contains(screenSource, 'accessibilityLabel={`${option.label} receivable invoice date window`}');
  contains(screenSource, 'selected={dateRange === option.id}');
  contains(chipSource, 'accessibilityState={{ selected, disabled: Boolean(disabled) }}');
  contains(chipSource, 'minHeight: 44, minWidth: 44');
});

test('receivable ageing passes the selected invoice period to every page request', () => {
  contains(screenSource, 'getDashboardDateBounds(dateRange)');
  // One retained-query page loader serves the first page and every scroll after it.
  contains(screenSource, 'api.getReceivableAgeing(page, 50, from, to, bucket || undefined)');
  contains(apiSource, 'getReceivableAgeing(page?: number, limit?: number, from?: string, to?: string, bucket?: AgeingBucket, sort?: AgeingSort)');
  contains(apiSource, "params.set('from', from)");
  contains(apiSource, "params.set('to', to)");
});

test('receivable ageing explains that invoice issue date is filtered while ageing stays current-date based', () => {
  contains(screenSource, "The selected period filters finalized invoices by issue date; outstanding balances are aged against today's date.");
});

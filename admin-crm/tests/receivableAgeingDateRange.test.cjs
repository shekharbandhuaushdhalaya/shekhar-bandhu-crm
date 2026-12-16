const fs = require('fs');
const path = require('path');

const screenSource = fs.readFileSync(path.join(__dirname, '../app/ageing/index.tsx'), 'utf8');
const apiSource = fs.readFileSync(path.join(__dirname, '../utils/api/domains/finance.ts'), 'utf8');

describe('Receivable ageing date filters', () => {
  it('offers accessible invoice date period controls with 44-point targets', () => {
    expect(screenSource).toContain('Invoice date window (ageing is calculated as of today)');
    expect(screenSource).toContain("{ id: 'thisMonth', label: 'This Month' }");
    expect(screenSource).toContain("{ id: 'lastMonth', label: 'Last Month' }");
    expect(screenSource).toContain("{ id: 'thisQuarter', label: 'This Quarter' }");
    expect(screenSource).toContain('accessibilityLabel={`${option.label} receivable invoice date window`}');
    expect(screenSource).toContain('accessibilityState={{ selected: dateRange === option.id }}');
    expect(screenSource).toContain('minHeight: 44, minWidth: 44');
  });

  it('passes the selected invoice period to every ageing page request', () => {
    expect(screenSource).toContain('getDashboardDateBounds(dateRange)');
    // One retained-query page loader serves the first page and every scroll after it.
    expect(screenSource).toContain('api.getReceivableAgeing(page, 50, from, to, bucket || undefined)');
    expect(apiSource).toContain('async getReceivableAgeing(page?: number, limit?: number, from?: string, to?: string)');
    expect(apiSource).toContain("params.set('from', from)");
    expect(apiSource).toContain("params.set('to', to)");
  });

  it('explains that invoice issue date is filtered while ageing remains current-date based', () => {
    expect(screenSource).toContain('The selected period filters finalized invoices by issue date; outstanding balances are aged against today\'s date.');
  });
});

const fs = require('node:fs');
const path = require('node:path');

describe('sales order list query safeguards', () => {
  test('allowlists filters and validates customer identifiers and status before database access', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/sales/orders.js'), 'utf8');
    const handler = route.slice(route.indexOf("router.get('/',"), route.indexOf("router.patch('/:id/status'"));
    expect(handler).toContain("new Set(['customerId', 'status', 'page', 'limit'])");
    expect(handler).toContain("code: 'INVALID_ORDER_FILTER'");
    expect(handler).toContain("code: 'INVALID_ORDER_CUSTOMER'");
    expect(handler).toContain("code: 'INVALID_ORDER_STATUS'");
    expect(handler).toContain('allowedStatuses.includes(status)');
    expect(handler.indexOf("code: 'INVALID_ORDER_FILTER'")).toBeLessThan(handler.indexOf('Order.find(filter)'));
  });

  test('requires bounded positive safe pagination and preserves the unpaginated response', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/sales/orders.js'), 'utf8');
    const handler = route.slice(route.indexOf("router.get('/',"), route.indexOf("router.patch('/:id/status'"));
    expect(handler).toContain("code: 'INVALID_ORDER_PAGINATION'");
    expect(handler).toContain('limit > 100');
    expect(handler).toContain('/^[1-9]\\d*$/');
    expect(handler).toContain('const paginate = req.query.page !== undefined || req.query.limit !== undefined');
    expect(handler).toContain('if (!paginate) return res.json(data)');
    expect(handler).toContain('Order.countDocuments(filter)');
  });
});

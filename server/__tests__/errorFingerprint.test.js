const { fingerprintOf, normalizeMessage, firstFrame } = require('../utils/errorFingerprint');

function errorWith(message, stackLine) {
  const error = new Error(message);
  error.stack = `Error: ${message}\n    at ${stackLine}`;
  return error;
}

describe('error fingerprint', () => {
  test('the same failure with different ids is one fingerprint', () => {
    const first = errorWith('Invoice 507f1f77bcf86cd799439011 not found', 'getInvoice (/app/server/routes/sales/invoices.js:41:9)');
    const second = errorWith('Invoice 507f1f77bcf86cd799439012 not found', 'getInvoice (/app/server/routes/sales/invoices.js:41:9)');
    expect(fingerprintOf(first)).toBe(fingerprintOf(second));
  });

  test('different code paths stay apart', () => {
    const first = errorWith('Not found', 'getInvoice (/app/server/routes/sales/invoices.js:41:9)');
    const second = errorWith('Not found', 'getOrder (/app/server/routes/sales/orders.js:88:3)');
    expect(fingerprintOf(first)).not.toBe(fingerprintOf(second));
  });

  test('different messages stay apart', () => {
    const first = errorWith('Stock short by 4 units', 'issue (/app/server/routes/inventory/x.js:1:1)');
    const second = errorWith('Stock short by 9 units', 'issue (/app/server/routes/inventory/x.js:1:1)');
    // Only the numbers differ, so these are the same failure seen twice.
    expect(fingerprintOf(first)).toBe(fingerprintOf(second));
    const third = errorWith('Batch expired', 'issue (/app/server/routes/inventory/x.js:1:1)');
    expect(fingerprintOf(third)).not.toBe(fingerprintOf(first));
  });

  test('normalises ids, numbers, quoted values and whitespace', () => {
    expect(normalizeMessage('Customer "Acme" 42 failed   on 2026-12-10T07:29:00.000Z'))
      .toBe('Customer <v> <v> failed on <v>');
  });

  test('takes the first stack frame without line numbers', () => {
    const error = errorWith('boom', 'handler (/app/server/routes/a.js:12:34)');
    expect(firstFrame(error.stack)).toBe('at handler (server/routes/a.js)');
  });

  test('survives an error with no stack', () => {
    expect(fingerprintOf({ name: 'MongoError', message: 'E11000 duplicate key' })).toHaveLength(12);
  });

  test('a directory containing parentheses still shortens to server/', () => {
    const error = errorWith('boom', 'handler (/opt/my (app)/server/routes/a.js:12:34)');
    expect(firstFrame(error.stack)).toBe('at handler (server/routes/a.js)');
  });

  test('a stack line full of parentheses is shortened without backtracking', () => {
    // /\(.*\/server\// restarted its scan at every '(' and took seconds on this input
    // (js/polynomial-redos); the bound is generous because the linear version returns in
    // well under a millisecond.
    const line = `at handler ${'('.repeat(200000)}`;
    const started = Date.now();
    expect(firstFrame(`Error: boom\n    ${line}`)).toBe(line);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

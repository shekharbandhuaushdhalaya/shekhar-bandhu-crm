const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const root = path.join(__dirname, '..');
const script = path.join(root, 'scripts', 'api-route-coverage.cjs');
const { classify } = require(script);

test('the coverage document matches the routers', () => {
  assert.doesNotThrow(() => {
    execFileSync(process.execPath, [script, '--check'], { cwd: root, stdio: 'pipe' });
  }, 'run node admin-crm/scripts/api-route-coverage.cjs --write');
});

test('a webhook is not counted as a screen the app is missing', () => {
  assert.equal(classify({ method: 'POST', path: '/api/payments/webhook/razorpay' }), 'webhook');
  assert.equal(classify({ method: 'POST', path: '/api/public/verify-batch/abc' }), 'public');
  assert.equal(classify({ method: 'GET', path: '/api/portal/invoices' }), 'portal');
  assert.equal(classify({ method: 'GET', path: '/api/health' }), 'operations');
});

test('a module the app does own stays in the gap list', () => {
  assert.equal(classify({ method: 'POST', path: '/api/debit-notes' }), 'app');
  assert.equal(classify({ method: 'PUT', path: '/api/auth/mfa/admin-disable/:id' }), 'app');
});

test('the report states its own totals rather than only listing routes', () => {
  const doc = require('node:fs').readFileSync(path.join(root, '..', 'docs', 'API_ROUTE_COVERAGE.md'), 'utf8');
  assert.match(doc, /App surface never called.*\d+.*\(\d+%\)/, 'a total a reader can act on');
  assert.match(doc, /## Gaps by module/, 'grouped, so the work can be scheduled');
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const vercel = require('../vercel.json');
const nginx = fs.readFileSync(path.join(__dirname, '..', 'nginx.conf'), 'utf8');

test('Vercel serves a report-only CSP and baseline browser security headers', () => {
  const headers = vercel.headers.find(item => item.source === '/(.*)').headers;
  const values = Object.fromEntries(headers.map(item => [item.key.toLowerCase(), item.value]));
  assert.ok(values['content-security-policy-report-only']);
  assert.equal(values['content-security-policy'], undefined);
  assert.match(values['content-security-policy-report-only'], /default-src 'self'/);
  assert.match(values['content-security-policy-report-only'], /object-src 'none'/);
  assert.equal(values['x-content-type-options'], 'nosniff');
  assert.equal(values['x-frame-options'], 'DENY');
  assert.equal(values['referrer-policy'], 'strict-origin-when-cross-origin');
});

test('Nginx serves report-only CSP on both document and immutable asset locations', () => {
  assert.match(nginx, /add_header Content-Security-Policy-Report-Only /);
  assert.doesNotMatch(nginx, /add_header Content-Security-Policy\s+"/);
  assert.ok(nginx.includes('location ~* \\.(js|css|png'));
  assert.match(nginx, /add_header X-Content-Type-Options "nosniff" always;/);
});

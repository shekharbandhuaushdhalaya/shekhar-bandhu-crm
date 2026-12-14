const test = require('node:test');
const assert = require('node:assert/strict');
const { escapePrintHtml, getSafePrintImageUrl } = require('../.test-dist/utils/printHtmlSecurity.js');

test('escapes every HTML-sensitive character in untrusted print text', () => {
  assert.equal(
    escapePrintHtml(`&<>"'`),
    '&amp;&lt;&gt;&quot;&#39;'
  );
  assert.equal(escapePrintHtml(null), '');
  assert.equal(escapePrintHtml(`<img src=x onerror="alert(1)">`), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
});

test('allows HTTPS and supported raster data URLs for print signatures', () => {
  assert.equal(getSafePrintImageUrl(' https://cdn.example.com/signature.png '), 'https://cdn.example.com/signature.png');
  assert.equal(getSafePrintImageUrl('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
  assert.equal(getSafePrintImageUrl('data:image/webp;base64,AAAA'), 'data:image/webp;base64,AAAA');
});

test('rejects scriptable, vector, and malformed signature image sources', () => {
  for (const value of [
    'javascript:alert(1)',
    'data:image/svg+xml,<svg onload=alert(1)>',
    'data:image/png;base64,not base64!',
    '//attacker.example/signature.png',
    'file:///etc/passwd',
    null,
    42,
  ]) {
    assert.equal(getSafePrintImageUrl(value), '');
  }
});

const { printHtml, rawHtml, withPrintContentSecurityPolicy } = require('../.test-dist/utils/printHtmlSecurity.js');

test('printHtml escapes every interpolated value by default', () => {
  const name = '<img src=x onerror=alert(1)>';
  const html = printHtml`<td>${name}</td>`;
  assert.equal(html, '<td>&lt;img src=x onerror=alert(1)&gt;</td>');
  assert.ok(!html.includes('<img'));
});

test('printHtml escapes a payload that tries to close the attribute and tag', () => {
  const payload = '"><script>alert(1)</script>';
  const html = printHtml`<div title="${payload}">x</div>`;
  assert.ok(!html.includes('<script'));
  assert.ok(html.includes('&quot;&gt;&lt;script&gt;'));
});

test('printHtml escapes numbers, null and undefined consistently', () => {
  assert.equal(printHtml`${1}${null}${undefined}${'&'}`, '1&amp;');
});

test('rawHtml keeps an already-escaped fragment as markup', () => {
  const rows = '<tr><td>&lt;b&gt;</td></tr>';
  assert.equal(printHtml`<table>${rawHtml(rows)}</table>`, '<table><tr><td>&lt;b&gt;</td></tr></table>');
});

test('a raw fragment cannot be smuggled through a plain interpolation', () => {
  const fragment = rawHtml('<script>alert(1)</script>');
  assert.equal(printHtml`${fragment}`, '<script>alert(1)</script>');
  assert.equal(printHtml`${String(fragment)}`, '[object Object]');
});

test('CSP is injected into a document that has a head', () => {
  const out = withPrintContentSecurityPolicy('<html><head><title>t</title></head><body></body></html>');
  assert.ok(out.includes("default-src 'none'"));
  assert.ok(out.indexOf('Content-Security-Policy') < out.indexOf('<title>'));
});

test('CSP is added when the document has html but no head', () => {
  const out = withPrintContentSecurityPolicy('<html><body>x</body></html>');
  assert.ok(out.includes('<head><meta http-equiv="Content-Security-Policy"'));
});

test('CSP is prefixed when the document is a bare fragment', () => {
  const out = withPrintContentSecurityPolicy('<div>x</div>');
  assert.ok(out.startsWith('<meta http-equiv="Content-Security-Policy"'));
});

test('an existing CSP is not duplicated', () => {
  const html = '<html><head><meta http-equiv="Content-Security-Policy" content="default-src \'none\'"></head></html>';
  assert.equal(withPrintContentSecurityPolicy(html), html);
});

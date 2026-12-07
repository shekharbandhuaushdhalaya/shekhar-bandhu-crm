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

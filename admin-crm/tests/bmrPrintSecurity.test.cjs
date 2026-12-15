const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'features', 'manufacturing', 'modals', 'BMRReportModal.tsx'),
  'utf8'
);

test('BMR print HTML escapes batch and user-controlled record fields', () => {
  assert.match(source, /escapePrintHtml\(bmrReport\.batchNo\)/);
  assert.match(source, /escapePrintHtml\(header\?\.firmName/);
  assert.match(source, /escapePrintHtml\(ing\.name\)/);
  assert.match(source, /escapePrintHtml\(ing\.botanicalName/);
  assert.match(source, /escapePrintHtml\(s\.name\)/);
  assert.match(source, /escapePrintHtml\(test\.name/);
  assert.match(source, /escapePrintHtml\(bmrReport\.independentQaRelease\?\.name/);
  assert.match(source, /escapePrintHtml\(bmrReport\.productDetails\.name/);
  assert.match(source, /escapePrintHtml\(bmrReport\.productDetails\.sku/);
  assert.match(source, /escapePrintHtml\(bmrReport\.bmrApproval\.name/);
  assert.doesNotMatch(source, /<title>INTERNAL_BMR_\$\{bmrReport\.batchNo\}/);
});

test('BMR print HTML validates the generated QR image URL before using it as an image source', () => {
  assert.match(source, /getSafePrintImageUrl\(bmrReport\.batchVerificationQr\?\.qrImageDataUrl\)/);
  assert.match(source, /escapePrintHtml\(qrImageDataUrl\)/);
});

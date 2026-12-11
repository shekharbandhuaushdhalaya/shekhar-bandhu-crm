const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('invoice print template and embedded logo are loaded on demand', () => {
  const sale = read('app/invoices/sale.tsx');
  const template = read('utils/printInvoiceTemplate.ts');

  assert.doesNotMatch(sale, /from ['"][^'"]*utils\/(?:logo|printInvoiceTemplate)['"]/);
  assert.match(sale, /import\(['"]\.\.\/\.\.\/utils\/printInvoiceTemplate['"]\)/);
  assert.match(sale, /onPressIn=\{\(\) => \{ void loadInvoicePrintModule\(\)/);
  assert.match(sale, /printInvoiceOnDemand\(item/);
  assert.match(template, /LOGO_SRC/);
  assert.match(template, /printHtmlInWeb\(html\)/);
});

test('quotation print module is lazy and uses a synchronously opened window', () => {
  const quotations = read('app/quotations.tsx');
  const detail = read('app/quotations/modals/QuotationDetailModal.tsx');
  const template = read('app/quotations/printQuotation.ts');

  assert.doesNotMatch(quotations, /from ['"][^'"]*(?:utils\/logo|printQuotation)['"]/);
  assert.doesNotMatch(detail, /from ['"]\.\.\/printQuotation['"]/);
  assert.match(detail, /const printWindow = Platform\.OS === 'web'[\s\S]*?window\.open/);
  assert.match(detail, /import\(['"]\.\.\/printQuotation['"]\)/);
  assert.match(template, /printWindow\?: Window \| null/);
  assert.match(template, /printWindow \|\| window\.open/);
  assert.match(template, /LOGO_BASE64/);
});


test('bundle profiler reports source modules against their owning web chunk', () => {
  const metrics = read('scripts/performance-bundle-metrics.cjs');
  assert.match(metrics, /const chunkProfiles = js\.map/);
  assert.match(metrics, /const mapFile = file \+ '\.map'/);
  assert.match(metrics, /ENTRY_SOURCE_MODULE/);
  assert.match(metrics, /sourceMapAvailable/);
  assert.match(metrics, /CHUNK_SOURCE_PROFILE/);
});


test('web print uses a public logo asset while native keeps the embedded fallback', () => {
  const webLogo = read('utils/logo.web.ts');
  const nativeLogo = read('utils/logo.ts');
  const invoiceTemplate = read('utils/printInvoiceTemplate.ts');
  const quotationTemplate = read('app/quotations/printQuotation.ts');
  const publicLogo = path.join(__dirname, '..', 'public', 'logo.png');

  assert.match(webLogo, /LOGO_SRC = ['"]\\/logo\\.png['"]/);
  assert.doesNotMatch(webLogo, /LOGO_BASE64|iVBORw0KGgo/);
  assert.match(nativeLogo, /data:image\\/png;base64,/);
  assert.match(invoiceTemplate, /import \\{ LOGO_SRC \\} from ['"]\\.\\/logo['"]/);
  assert.match(quotationTemplate, /import \\{ LOGO_SRC \\} from ['"]\\.\\.\\/\\.\\.\\/utils\\/logo['"]/);
  assert.match(invoiceTemplate, /<img src="\\$\\{LOGO_SRC\\}"/);
  assert.match(quotationTemplate, /<img src="\\$\\{LOGO_SRC\\}"/);
  assert.doesNotMatch(invoiceTemplate, /LOGO_BASE64/);
  assert.doesNotMatch(quotationTemplate, /LOGO_BASE64/);
  assert.ok(fs.existsSync(publicLogo), 'the web print logo must be copied from the public directory');
  assert.ok(fs.statSync(publicLogo).size > 250000, 'the public print logo must contain the full PNG asset');
});

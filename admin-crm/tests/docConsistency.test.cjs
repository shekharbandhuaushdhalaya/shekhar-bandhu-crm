const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { counts, render, block } = require('../../scripts/update-readme-counts.js');
const { citedPaths, linkedDocuments, looksLikePath, check } = require('../../scripts/check-doc-links.js');

const ROOT = path.resolve(__dirname, '..', '..');

test('the README test counts match the tree', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.equal(render(readme, counts()), readme, 'run node scripts/update-readme-counts.js');
});

test('the count block is replaced in place, not appended', () => {
  const fake = `intro\n${block({ serverSuites: 1, clientFiles: 2 })}\noutro`;
  const rendered = render(fake, { serverSuites: 7, clientFiles: 8 });
  assert.match(rendered, /Server: \*\*7\*\*/);
  assert.equal(rendered.match(/test-counts:start/g).length, 1);
  assert.match(rendered, /^intro/);
});

test('a README without the count block is rejected instead of silently passing', () => {
  assert.throws(() => render('no block here', { serverSuites: 1, clientFiles: 1 }), /missing the/);
});

test('a citation must look like a file path', () => {
  assert.equal(looksLikePath('server/models/Uom.js'), true);
  assert.equal(looksLikePath('POST /api/inventory/compliance/write-off'), false);
  assert.equal(looksLikePath('https://example.com/a.js'), false);
  assert.equal(looksLikePath('server/routes/**/*.js'), false);
  assert.equal(looksLikePath('Uom'), false);
});

test('citations and links are extracted from prose', () => {
  const text = 'See `server/models/Uom.js` and [the standard](../docs/UI_STANDARDS.md).';
  assert.deepEqual(citedPaths(text), ['server/models/Uom.js']);
  assert.deepEqual(linkedDocuments(text), ['../docs/UI_STANDARDS.md']);
});

test('every path cited by a document that describes the current tree exists', () => {
  const documents = [
    'docs/OPERATION_COVERAGE.md',
    'docs/DECISION_COVERAGE.md',
    'docs/LEDGER_PRODUCTION_DESIGN.md',
    'docs/LEDGER_COSTING_DESIGN.md',
    'docs/UI_STANDARDS.md',
    'docs/ROADMAP.md',
  ];
  const missing = check(documents).filter(item => item.reason === 'no such file');
  assert.deepEqual(missing, []);
});

test('a document citing a file that was deleted is caught', () => {
  const fixture = path.join(ROOT, 'docs', '.link-fixture.md');
  fs.writeFileSync(fixture, 'Evidence: `server/models/NoSuchModel.js`\n');
  try {
    const missing = check(['docs/.link-fixture.md']);
    assert.equal(missing.length, 1);
    assert.equal(missing[0].token, 'server/models/NoSuchModel.js');
  } finally {
    fs.unlinkSync(fixture);
  }
});

test('a broken markdown link is caught', () => {
  const fixture = path.join(ROOT, 'docs', '.link-fixture.md');
  fs.writeFileSync(fixture, '[gone](./archive/NO_SUCH_DOC.md)\n');
  try {
    const missing = check(['docs/.link-fixture.md']);
    assert.equal(missing[0].reason, 'broken link');
  } finally {
    fs.unlinkSync(fixture);
  }
});

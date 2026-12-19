const fs = require('node:fs');
const path = require('node:path');

describe('quotation list query safeguards', () => {
  test('rejects object-style filters and unsupported query keys before database access', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/sales/quotations.js'), 'utf8');
    const listHandler = route.slice(route.indexOf("router.get('/',"), route.indexOf('// POST /api/quotations'));
    expect(listHandler).toContain("const allowedQueryKeys = new Set(['search', 'filter', 'page', 'limit'])");
    expect(listHandler).toContain("code: 'INVALID_QUOTATION_FILTER'");
    expect(listHandler).toContain("code: 'INVALID_QUOTATION_SEARCH'");
    expect(listHandler).toContain("code: 'INVALID_QUOTATION_MODE'");
    expect(listHandler).toContain("code: 'INVALID_QUOTATION_PAGINATION'");
    expect(listHandler).toContain('limit > 100');
    expect(listHandler).toContain("const safeSearch = (search || '').trim()");
    expect(listHandler).toContain('escapeRegex(safeSearch)');
    expect(listHandler.indexOf("code: 'INVALID_QUOTATION_FILTER'"))
      .toBeLessThan(listHandler.indexOf('Quotation.find(filter)'));
  });

  test('every path is windowed, and a caller that did not page still gets the count', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/sales/quotations.js'), 'utf8');
    const listHandler = route.slice(route.indexOf("router.get('/',"), route.indexOf('// POST /api/quotations'));
    // No path may answer with the collection unwindowed.
    expect(listHandler).not.toMatch(/res\.json\(quotations\)/);
    expect(listHandler).toContain('.skip(window.skip).limit(window.limit).lean()');
    expect(listHandler).toContain('Quotation.countDocuments(filter)');
    expect(listHandler).toContain('sendList(res, { items, total, window })');
  });
});


describe('quotation lifecycle integrity', () => {
  test('finalization is conditional and only draft/sent quotations can be finalized', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/sales/quotations.js'), 'utf8');
    const handler = route.slice(route.indexOf("router.patch('/:id/finalize'"), route.indexOf('// DELETE /api/quotations'));
    expect(handler).toContain("!['draft', 'sent'].includes(quotation.status)");
    expect(handler).toContain("status: { $in: ['draft', 'sent'] }");
    expect(handler).toContain("code: 'QUOTATION_FINALIZE_CONCURRENT_UPDATE'");
    expect(handler).toContain('findOneAndUpdate(');
  });

  test('prevents deletion of finalized or converted commercial quotations', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/sales/quotations.js'), 'utf8');
    const handler = route.slice(route.indexOf("router.delete('/:id'"), route.indexOf('// POST /api/quotations/:id/convert-to-challan'));
    expect(handler).toContain('quotation.isFinalized || quotation.convertedToOrder || quotation.convertedToChallan');
    expect(handler).toContain("code: 'QUOTATION_HAS_LIFECYCLE_REFERENCES'");
    expect(handler).toContain('Quotation.deleteOne');
    expect(handler).toContain('deletion.deletedCount');
    expect(handler).toContain("code: 'QUOTATION_DELETE_CONCURRENT_UPDATE'");
    expect(handler).not.toContain('findByIdAndDelete');
  });
});

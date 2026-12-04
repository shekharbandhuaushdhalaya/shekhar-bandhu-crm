const fs = require('node:fs');
const path = require('node:path');

describe('quotation list query safeguards', () => {
  test('rejects object-style filters and unsupported query keys before database access', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/sales/quotations.js'), 'utf8');
    const listHandler = route.slice(route.indexOf("router.get('/',"), route.indexOf("// POST /api/quotations"));
    expect(listHandler).toContain("const allowedQueryKeys = new Set(['search', 'filter', 'page', 'limit'])");
    expect(listHandler).toContain("code: 'INVALID_QUOTATION_FILTER'");
    expect(listHandler).toContain("code: 'INVALID_QUOTATION_SEARCH'");
    expect(listHandler).toContain("code: 'INVALID_QUOTATION_MODE'");
    expect(listHandler).toContain("code: 'INVALID_QUOTATION_PAGINATION'");
    expect(listHandler).toContain('limit > 100');
    expect(listHandler).toContain('escapeRegex(safeSearch)');
    expect(listHandler.indexOf("code: 'INVALID_QUOTATION_FILTER'"))
      .toBeLessThan(listHandler.indexOf('Quotation.find(filter)'));
  });

  test('keeps the unpaginated array contract and paginates only when requested', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/sales/quotations.js'), 'utf8');
    const listHandler = route.slice(route.indexOf("router.get('/',"), route.indexOf("// POST /api/quotations"));
    expect(listHandler).toContain('if (!hasPagination)');
    expect(listHandler).toContain('query.skip((page - 1) * limit).limit(limit).lean()');
    expect(listHandler).toContain('Quotation.countDocuments(filter)');
  });
});

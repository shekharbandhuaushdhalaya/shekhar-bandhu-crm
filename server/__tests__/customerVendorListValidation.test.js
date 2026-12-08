const fs = require('node:fs');
const path = require('node:path');

function readListHandler(file, nextRoute) {
  const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
  return source.slice(source.indexOf("router.get('/',"), source.indexOf(nextRoute));
}

describe('customer and vendor list query safeguards', () => {
  test('customer search, mode, and pagination are validated and bounded', () => {
    const handler = readListHandler('../routes/sales/customers.js', "// POST /api/customers");
    expect(handler).toContain("const allowedQueryKeys = new Set(['search', 'page', 'limit', 'mode', 'segment'])");
    expect(handler).toContain("code: 'INVALID_CUSTOMER_FILTER'");
    expect(handler).toContain("code: 'INVALID_CUSTOMER_SEARCH'");
    expect(handler).toContain("code: 'INVALID_CUSTOMER_MODE'");
    expect(handler).toContain("code: 'INVALID_CUSTOMER_PAGINATION'");
    expect(handler).toContain('limitNum > 100');
    expect(handler).toContain('mongoose.trusted({ $search: safeSearch })');
    expect(handler).toContain('mongoose.sanitizeFilter(filter)');
    expect(handler).toContain('Customer.countDocuments(safeFilter)');
  });

  test('doctor/HCP customer profiles cannot bypass MR onboarding or be edited as financial parties', () => {
    const source = fs.readFileSync(path.join(__dirname, '../routes/sales/customers.js'), 'utf8');
    expect(source).toContain("data.customerSegment === 'doctor' || data.partySubType === 'doctor'");
    expect(source).toContain("customer?.customerSegment === 'doctor'");
    expect(source).toContain("code: 'DOCTOR_PROFILE_READ_ONLY'");
    expect(source).toContain('Doctor/HCP profiles are created only through the approved MR onboarding workflow');
  });

  test('customer exports retain B2C, B2B and HCP classification', () => {
    const source = fs.readFileSync(path.join(__dirname, '../routes/sales/customers.js'), 'utf8');
    expect(source).toContain('CustomerSegment,PartySubType');
    expect(source).toContain("const segment = c.customerSegment || 'b2b'");
    expect(source).toContain('const subType = c.partySubType ||');
  });

  test('vendor search and pagination are validated and bounded', () => {
    const handler = readListHandler('../routes/sales/vendors.js', "// POST /api/vendors");
    expect(handler).toContain("const allowedQueryKeys = new Set(['search', 'page', 'limit'])");
    expect(handler).toContain("code: 'INVALID_VENDOR_FILTER'");
    expect(handler).toContain("code: 'INVALID_VENDOR_SEARCH'");
    expect(handler).toContain("code: 'INVALID_VENDOR_PAGINATION'");
    expect(handler).toContain('limitNum > 100');
    expect(handler).toContain('escapeRegex(safeSearch)');
    expect(handler).toContain('Vendor.countDocuments(filter)');
  });

  test('customer and vendor endpoints preserve the plain-array response without pagination', () => {
    const customer = readListHandler('../routes/sales/customers.js', "// POST /api/customers");
    const vendor = readListHandler('../routes/sales/vendors.js', "// POST /api/vendors");
    expect(customer).toContain('if (hasPagination)');
    expect(vendor).toContain('if (hasPagination)');
    expect(customer).toContain('res.json(sanitized)');
    expect(vendor).toContain('res.json(sanitized)');
  });
});

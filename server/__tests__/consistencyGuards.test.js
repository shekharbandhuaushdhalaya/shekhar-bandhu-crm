const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const { escapeRegex } = require('../utils/escapeRegex');
const {
  getCustomerReferenceCounts,
  getVendorReferenceCounts,
  ReferenceCountUnavailable,
} = require('../utils/partyReferenceCounts');
const { finishedGoodsPipeline, rawMaterialPipeline } = require('../utils/inventoryReconciliation');
const { runWithTenant } = require('../utils/tenantContext');

const MODELS = [
  'Invoice', 'Order', 'Challan', 'Quotation', 'Payment', 'CreditNote', 'SalesReturn',
  'PurchaseOrder', 'GoodsReceivedNote', 'RawMaterialEntry', 'SupplierReturn',
  'SupplierQuotation', 'VendorQualification',
];

function stubModelCounts(value = 0) {
  return MODELS.map(name => {
    const model = require(`../models/${name}`);
    return jest.spyOn(model, 'countDocuments').mockResolvedValue(value);
  });
}

function withLegacyCollection(behaviour) {
  Object.defineProperty(mongoose.connection, 'db', {
    configurable: true,
    get: () => ({ collection: () => behaviour }),
  });
}

describe('one escapeRegex', () => {
  test('the shared helper escapes every metacharacter and bounds the input', () => {
    expect(escapeRegex('a.b*c+d?e^f$g{h}i(j)k|l[m]n\\o')).toBe(
      'a\\.b\\*c\\+d\\?e\\^f\\$g\\{h\\}i\\(j\\)k\\|l\\[m\\]n\\\\o'
    );
    expect(escapeRegex('x'.repeat(500))).toHaveLength(100);
    expect(escapeRegex('')).toBe('');
  });

  test('nothing else in the tree defines its own copy', () => {
    const offenders = [];
    const walk = dir =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        if (entry.name === 'node_modules' || entry.name === '__tests__') return [];
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return walk(full);
        return full.endsWith('.js') ? [full] : [];
      });
    for (const file of walk(path.join(__dirname, '..'))) {
      if (file.endsWith(path.join('utils', 'escapeRegex.js'))) continue;
      const source = fs.readFileSync(file, 'utf8');
      if (/(?:function escapeRegex\s*\(|const escapeRegex\s*=)/.test(source)) {
        offenders.push(path.relative(path.join(__dirname, '..'), file));
      }
    }
    expect(offenders).toEqual([]);
  });

  test('the eight files that used to carry a copy now import the helper', () => {
    const files = [
      'utils/botanicalLookup.js',
      'routes/finance/generalExpenses.js',
      'routes/finance/payments.js',
      'routes/sales/salesReturns.js',
      'routes/operations/dispatches.js',
      'routes/manufacturing/pharmacopoeia.js',
      'routes/manufacturing/coa.js',
      'services/bmrPharmacopoeiaReadService.js',
    ];
    for (const file of files) {
      const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
      expect(source).toMatch(/const \{ escapeRegex \} = require\('[^']*escapeRegex'\);/);
    }
  });
});

describe('a reference count that could not be taken refuses the delete', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    delete mongoose.connection.db;
  });

  test('an unreadable legacy collection rejects instead of answering zero', async () => {
    stubModelCounts(0);
    withLegacyCollection({ countDocuments: async () => { throw new Error('collection locked'); } });
    await expect(getCustomerReferenceCounts(new mongoose.Types.ObjectId())).rejects.toThrow(ReferenceCountUnavailable);
    await expect(getVendorReferenceCounts(new mongoose.Types.ObjectId())).rejects.toMatchObject({
      code: 'REFERENCE_COUNT_UNAVAILABLE',
    });
  });

  test('no database connection is a refusal too, not an empty reference list', async () => {
    stubModelCounts(0);
    Object.defineProperty(mongoose.connection, 'db', { configurable: true, get: () => undefined });
    await expect(getCustomerReferenceCounts(new mongoose.Types.ObjectId())).rejects.toMatchObject({
      code: 'REFERENCE_COUNT_UNAVAILABLE',
    });
  });

  test('a readable collection still answers with a number', async () => {
    stubModelCounts(0);
    withLegacyCollection({ countDocuments: async () => 3 });
    const counts = await getCustomerReferenceCounts(new mongoose.Types.ObjectId());
    expect(counts.debitNotes).toBe(3);
  });
});

describe('a sub-pipeline that runs raw still filters by firm', () => {
  const firmId = new mongoose.Types.ObjectId();

  const unionMatchesFirm = pipeline => {
    const unions = pipeline.filter(stage => stage.$unionWith);
    expect(unions.length).toBeGreaterThan(0);
    for (const { $unionWith } of unions) {
      expect($unionWith.pipeline[0].$match.firmId).toEqual(firmId);
    }
  };

  test('the finished-goods reconciliation scopes every union it opens', () => {
    runWithTenant({ firmId: String(firmId) }, () => {
      unionMatchesFirm(finishedGoodsPipeline({ firmId, limit: 10 }));
    });
  });

  test('the raw-material reconciliation scopes every union it opens', () => {
    runWithTenant({ firmId: String(firmId) }, () => {
      unionMatchesFirm(rawMaterialPipeline({ firmId, limit: 10 }));
    });
  });

  test('the batch-product lookup filters by firm, because Product carries one', () => {
    const Product = require('../models/Product');
    expect(Product.schema.path('firmId')).toBeDefined();
    const analytics = fs.readFileSync(path.join(__dirname, '../routes/analytics/analytics.js'), 'utf8');
    const at = analytics.indexOf('$lookup: {\n        from: Product.collection.name');
    expect(at).toBeGreaterThan(-1);
    const lookup = analytics.slice(at, analytics.indexOf('as: \'product\'', at));
    expect(lookup).toContain('firmMatch');
    expect(lookup).not.toContain('localField');
  });
});

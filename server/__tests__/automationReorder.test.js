const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const AutomationRule = require('../models/AutomationRule');
const Decision = require('../models/Decision');
const DecisionPolicy = require('../models/DecisionPolicy');
const RawMaterial = require('../models/RawMaterial');
const RawMaterialEntry = require('../models/RawMaterialEntry');
const Product = require('../models/Product');
const InventoryEntry = require('../models/InventoryEntry');
const automationRules = require('../services/automationRules');
const reorder = require('../services/rules/reorder');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);
const warehouseId = new mongoose.Types.ObjectId();

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([
    AutomationRule.deleteMany({}), Decision.deleteMany({}), DecisionPolicy.deleteMany({}),
    RawMaterial.deleteMany({}), RawMaterialEntry.deleteMany({}),
    Product.deleteMany({}), InventoryEntry.deleteMany({}),
  ]);
});

const material = (overrides = {}) => RawMaterial.create({ name: 'Ashwagandha', sku: `RM-${Math.random()}`, unit: 'kg', minReorder: 20, ...overrides });
const lot = (rawMaterialId, qty, overrides = {}) => RawMaterialEntry.create({
  rawMaterialId, warehouseId, warehouseName: 'Main', batchNo: `B-${Math.random()}`,
  qty, qcStatus: 'approved', ...overrides,
});
const product = (overrides = {}) => Product.create({ name: 'Chyawanprash 500g', sku: `SKU-${Math.random()}`, minReorder: 10, ...overrides });
const stockRow = (productId, qtyBoxes, overrides = {}) => InventoryEntry.create({
  warehouseId, warehouseName: 'Main', productId, packing: 10, qtyBoxes,
  qcStatus: 'approved', marketReleased: true, batchNo: `B-${Math.random()}`, ...overrides,
});

describe('the reorder rule reads stock from the lots', () => {
  test('a raw material under its reorder point raises a decision with the shortfall', async () => {
    const rm = await asFirm(() => material({ minReorder: 20 }));
    await asFirm(() => lot(rm._id, 6));
    await asFirm(() => lot(rm._id, 4));

    const summary = await asFirm(() => automationRules.runRule('reorder'));
    expect(summary.raised).toBe(1);
    const decision = await asFirm(() => Decision.findOne({ type: 'reorder' }).lean());
    expect(decision.subjectModel).toBe('RawMaterial');
    expect(decision.evidence.currentStock).toBe(10);
    expect(decision.evidence.shortfall).toBe(10);
    expect(decision.evidence.suggestedOrderQty).toBe(30);
  });

  test('stock above the reorder point raises nothing', async () => {
    const rm = await asFirm(() => material({ minReorder: 20 }));
    await asFirm(() => lot(rm._id, 50));
    const summary = await asFirm(() => automationRules.runRule('reorder'));
    expect(summary.raised).toBe(0);
  });

  test('a product is measured in pieces from its packing, not from the legacy aggregate', async () => {
    const p = await asFirm(() => product({ minReorder: 100, stockLevel: 999 }));
    await asFirm(() => stockRow(p._id, 5)); // 5 boxes x 10 = 50 pcs

    const summary = await asFirm(() => automationRules.runRule('reorder'));
    expect(summary.raised).toBe(1);
    const decision = await asFirm(() => Decision.findOne({ type: 'reorder' }).lean());
    expect(decision.evidence.currentStock).toBe(50);
    expect(decision.evidence.shortfall).toBe(50);
  });

  test('stock that is not approved is not counted', async () => {
    const rm = await asFirm(() => material({ minReorder: 20 }));
    await asFirm(() => lot(rm._id, 100, { qcStatus: 'under_test' }));
    const summary = await asFirm(() => automationRules.runRule('reorder'));
    expect(summary.raised).toBe(1);
    const decision = await asFirm(() => Decision.findOne({ type: 'reorder' }).lean());
    expect(decision.evidence.currentStock).toBe(0);
  });

  test('an item with no reorder point set is not examined', async () => {
    const rm = await asFirm(() => material({ minReorder: 0 }));
    await asFirm(() => lot(rm._id, 0));
    const summary = await asFirm(() => automationRules.runRule('reorder'));
    expect(summary.examined).toBe(0);
    expect(summary.raised).toBe(0);
  });

  test('a second run does not raise the same item twice', async () => {
    const rm = await asFirm(() => material({ minReorder: 20 }));
    await asFirm(() => lot(rm._id, 5));
    const first = await asFirm(() => automationRules.runRule('reorder'));
    const second = await asFirm(() => automationRules.runRule('reorder'));
    expect(first.raised).toBe(1);
    expect(second.raised).toBe(0);
    expect(second.skippedOpen).toBe(1);
  });

  test('a decision that was acted on lets the item be raised again if it is still short', async () => {
    const rm = await asFirm(() => material({ minReorder: 20 }));
    await asFirm(() => lot(rm._id, 5));
    await asFirm(() => automationRules.runRule('reorder'));
    await asFirm(() => Decision.updateMany({ type: 'reorder' }, { $set: { status: 'approved' } }));

    const again = await asFirm(() => automationRules.runRule('reorder'));
    expect(again.raised).toBe(1);
  });

  test('the suggested order follows the configured multiple', async () => {
    const rm = await asFirm(() => material({ minReorder: 20 }));
    await asFirm(() => lot(rm._id, 5));
    await asFirm(() => automationRules.updateRule('reorder', { config: { targetMultiple: 3 } }));
    await asFirm(() => automationRules.runRule('reorder'));

    const decision = await asFirm(() => Decision.findOne({ type: 'reorder' }).lean());
    expect(decision.evidence.suggestedOrderQty).toBe(55);
  });

  test('the suggested order never goes below the shortfall', () => {
    expect(reorder.suggestedOrder(0, 20, 1)).toBe(20);
    expect(reorder.suggestedOrder(19, 20, 2)).toBe(21);
  });

  test('the configured policy supplies the approver', async () => {
    await asFirm(() => DecisionPolicy.create({
      name: 'Buying', subjectType: 'reorder', isActive: true,
      bands: [{ minAmount: 0, maxAmount: null, approverRoles: ['store_manager'], mode: 'any' }],
    }));
    const rm = await asFirm(() => material({ minReorder: 20 }));
    await asFirm(() => lot(rm._id, 1));
    await asFirm(() => automationRules.runRule('reorder'));

    const decision = await asFirm(() => Decision.findOne({ type: 'reorder' }).lean());
    expect(decision.steps[0].role).toBe('store_manager');
  });
});

describe('the reorder endpoint and the alert job use the same numbers as the rule', () => {
  test('the endpoint lists a product under its own reorder point', async () => {
    const p = await asFirm(() => product({ minReorder: 100, stockLevel: 500 }));
    await asFirm(() => stockRow(p._id, 2));

    const { rawMaterialStock, productStock } = reorder;
    const stock = await asFirm(() => productStock([p._id]));
    expect(stock.get(String(p._id))).toBe(20);

    const rm = await asFirm(() => material({ minReorder: 20 }));
    await asFirm(() => lot(rm._id, 3));
    const rawStock = await asFirm(() => rawMaterialStock([rm._id]));
    expect(rawStock.get(String(rm._id))).toBe(3);
  });
});

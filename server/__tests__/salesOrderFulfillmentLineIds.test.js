const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Challan = require('../models/Challan');
const Customer = require('../models/Customer');
const InventoryEntry = require('../models/InventoryEntry');
const Product = require('../models/Product');
const Warehouse = require('../models/Warehouse');
const { createSalesOrder, createDraftFulfillment } = require('../services/salesOrderService');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongo;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([
    Challan.deleteMany({}), Customer.deleteMany({}), InventoryEntry.deleteMany({}),
    Product.deleteMany({}), Warehouse.deleteMany({}),
  ]);
});

async function seedOrder(packing = 1) {
  return asFirm(async () => {
    const warehouse = await Warehouse.create({ name: 'Main', city: 'Pune' });
    const product = await Product.create({ name: 'Brahmi Ghrita 50g', sku: 'BG-50', packing, sellingPrice: 200, gstRate: 12 });
    await InventoryEntry.create({
      warehouseId: warehouse._id, warehouseName: 'Main', productId: product._id, packing,
      qtyBoxes: 20, qcStatus: 'approved', marketReleased: true, batchNo: 'BG-1',
      expiryDate: new Date(Date.now() + 365 * 24 * 3600 * 1000),
      vendorId: new mongoose.Types.ObjectId(), vendorName: 'Herb Traders',
      purchaseRate: 120, purchaseRateBasis: 'per_box',
    });
    const customer = await Customer.create({ name: 'Ravi Traders', phone: '9822010000', creditLimit: 0 });
    const { order } = await createSalesOrder({
      customerId: String(customer._id),
      warehouseId: String(warehouse._id),
      items: [{ productId: String(product._id), qty: 3 }],
    });
    return { order, warehouse, product };
  });
}

describe('a draft fulfillment reads its lines from the order', () => {
  // The routes hand `createDraftFulfillment` the product id straight off `order.items`, which
  // Mongoose returns as an ObjectId. A service that only accepted strings rejected every
  // quick sale, quotation conversion and fulfill request with INVALID_PRODUCT_ID.
  test('accepts the ObjectId the order carries', async () => {
    const { order, warehouse } = await seedOrder();
    expect(order.items[0].productId).toBeInstanceOf(mongoose.Types.ObjectId);

    const challan = await asFirm(() => createDraftFulfillment(order, {
      warehouseId: String(warehouse._id),
      items: [{ productId: order.items[0].productId, qty: 2, packing: 1 }],
    }));

    expect(challan.status).toBe('draft');
    expect(challan.items).toHaveLength(1);
    expect(Number(challan.items[0].qty)).toBe(2);
    expect(challan.items[0].batchNo).toBe('BG-1');
  });

  test('accepts the string form the client sends', async () => {
    const { order, warehouse } = await seedOrder();
    const challan = await asFirm(() => createDraftFulfillment(order, {
      warehouseId: String(warehouse._id),
      items: [{ productId: String(order.items[0].productId), qty: 1, packing: 1 }],
    }));
    expect(challan.items).toHaveLength(1);
  });

  test('still refuses an identifier that is not one', async () => {
    const { order, warehouse } = await seedOrder();
    await expect(asFirm(() => createDraftFulfillment(order, {
      warehouseId: String(warehouse._id),
      items: [{ productId: 'not-an-id', qty: 1, packing: 1 }],
    }))).rejects.toMatchObject({ code: 'INVALID_PRODUCT_ID' });
  });

  test('takes the pack from the lot when the caller names none', async () => {
    const { order, warehouse } = await seedOrder(12);
    const challan = await asFirm(() => createDraftFulfillment(order, {
      warehouseId: String(warehouse._id),
      items: [{ productId: String(order.items[0].productId), qty: 1 }],
    }));
    expect(Number(challan.items[0].packing)).toBe(12);
  });

  test('still refuses a product that belongs to another order', async () => {
    const { order, warehouse } = await seedOrder();
    await expect(asFirm(() => createDraftFulfillment(order, {
      warehouseId: String(warehouse._id),
      items: [{ productId: new mongoose.Types.ObjectId(), qty: 1, packing: 1 }],
    }))).rejects.toMatchObject({ code: 'ORDER_ITEM_NOT_FOUND' });
  });
});

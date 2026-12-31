process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-invoice-posting-jwt-secret-123456789';

const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const { runWithTenant } = require('../utils/tenantContext');
const { clearPermissionCache } = require('../middleware/authorize');

const Firm = require('../models/Firm');
const Warehouse = require('../models/Warehouse');
const ManufacturingUnit = require('../models/ManufacturingUnit');
const Vendor = require('../models/Vendor');
const Product = require('../models/Product');
const RawMaterial = require('../models/RawMaterial');
const Customer = require('../models/Customer');
const Challan = require('../models/Challan');
const Invoice = require('../models/Invoice');
const InventoryEntry = require('../models/InventoryEntry');
const RawMaterialEntry = require('../models/RawMaterialEntry');
const StockLedger = require('../models/StockLedger');

const invoicesRouter = require('../routes/sales/invoices');

const USER_ID = '507f1f77bcf86cd799439011';

let replSet;
let app;
let firmA;
let firmB;
let warehouseA;
let vendorA;
let productA;
let customerA;

function buildApp() {
  const instance = express();
  instance.use(express.json());
  instance.use((req, res, next) => {
    const firmId = req.headers['x-test-firm'];
    if (!firmId) return res.status(401).json({ error: 'x-test-firm header is required' });
    const role = req.headers['x-test-role'] || 'admin';
    req.user = { id: USER_ID, name: 'Test Admin', role, firmRole: role, firmId };
    return runWithTenant({ firmId, userId: USER_ID }, next);
  });
  instance.use('/api/invoices', invoicesRouter);
  return instance;
}

async function asFirm(firmId, work) {
  return runWithTenant({ firmId: String(firmId), userId: USER_ID }, work);
}

function purchasePayload(overrides = {}) {
  return {
    supplierName: 'Herb Traders',
    amount: 2360,
    date: '2026-11-05',
    items: [{
      productId: String(productA._id),
      name: 'Chyawanprash 500g',
      qty: 10,
      boxes: 10,
      packing: 1,
      rate: 200,
      gstRate: 18,
      hsnCode: '30049011',
      batchNo: 'B-2026-11',
    }],
    ...overrides,
  };
}

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(replSet.getUri());
  app = buildApp();
}, 90000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

beforeEach(async () => {
  await mongoose.connection.dropDatabase();
  // dropDatabase() takes the unique indexes with it and Mongoose builds them once at model
  // init, so without this the duplicate tests pass because nothing is enforcing uniqueness.
  await Invoice.syncIndexes();
  clearPermissionCache();

  firmA = await Firm.create({ name: 'Shekhar Bandhu', active: true });
  firmB = await Firm.create({ name: 'Second GSTIN Unit', active: true });

  await asFirm(firmA._id, async () => {
    warehouseA = await Warehouse.create({ name: 'Main Store', active: true });
    vendorA = await Vendor.create({ name: 'Herb Traders', company: 'Herb Traders', regularBalance: 0, cashBalance: 0 });
    productA = await Product.create({ name: 'Chyawanprash 500g', sku: 'CHY-500', stockLevel: 0 });
    customerA = await Customer.create({ name: 'Gupta Medical Store', regularBalance: 0, cashBalance: 0 });
  });
});

describe('purchase invoice posting', () => {
  test('creates a draft with a firm-owned document number and moves no stock', async () => {
    const response = await request(app)
      .post('/api/invoices/purchases')
      .set('x-test-firm', String(firmA._id))
      .send(purchasePayload());

    expect(response.status).toBe(201);
    expect(response.body.invoiceNo).toBe('INV-PURCH-000001');
    expect(response.body.isFinalized).toBe(false);
    expect(String(response.body.firmId)).toBe(String(firmA._id));

    const product = await asFirm(firmA._id, () => Product.findById(productA._id).lean());
    expect(product.stockLevel).toBe(0);
  });

  test('gives every firm its own document series', async () => {
    const first = await request(app)
      .post('/api/invoices/purchases')
      .set('x-test-firm', String(firmA._id))
      .send(purchasePayload());
    const second = await request(app)
      .post('/api/invoices/purchases')
      .set('x-test-firm', String(firmB._id))
      .send(purchasePayload());

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(first.body.invoiceNo).toBe('INV-PURCH-000001');
    expect(second.body.invoiceNo).toBe('INV-PURCH-000001');
  });

  test('continues its own series without consuming the other firm counter', async () => {
    await request(app).post('/api/invoices/purchases').set('x-test-firm', String(firmA._id)).send(purchasePayload());
    await request(app).post('/api/invoices/purchases').set('x-test-firm', String(firmB._id)).send(purchasePayload());
    const third = await request(app).post('/api/invoices/purchases').set('x-test-firm', String(firmA._id)).send(purchasePayload());

    expect(third.body).toMatchObject({ invoiceNo: 'INV-PURCH-000002' });
  });

  test('rejects a duplicate number for the same supplier but allows it for another supplier', async () => {
    await request(app)
      .post('/api/invoices/purchases')
      .set('x-test-firm', String(firmA._id))
      .send(purchasePayload({ invoiceNo: 'PUR-777' }));

    const duplicate = await request(app)
      .post('/api/invoices/purchases')
      .set('x-test-firm', String(firmA._id))
      .send(purchasePayload({ invoiceNo: 'PUR-777' }));
    expect(duplicate.status).toBe(400);

    const otherSupplier = await request(app)
      .post('/api/invoices/purchases')
      .set('x-test-firm', String(firmA._id))
      .send(purchasePayload({ invoiceNo: 'PUR-777', supplierName: 'Other Supplier' }));
    expect(otherSupplier.status).toBe(201);
  });

  test('refuses the duplicate through the unique index and names the supplier', async () => {
    await request(app)
      .post('/api/invoices/purchases')
      .set('x-test-firm', String(firmA._id))
      .send(purchasePayload({ invoiceNo: 'PUR-900' }));

    const findOne = jest.spyOn(Invoice, 'findOne');
    const duplicate = await request(app)
      .post('/api/invoices/purchases')
      .set('x-test-firm', String(firmA._id))
      .send(purchasePayload({ invoiceNo: 'PUR-900' }));
    const preFlight = findOne.mock.calls.filter(([filter]) => filter && filter.supplierName);
    findOne.mockRestore();

    expect(duplicate.status).toBe(400);
    expect(duplicate.body.error).toContain('PUR-900');
    expect(duplicate.body.error).toContain('Herb Traders');
    // The duplicate is decided by the insert, so no query is spent looking for it first.
    expect(preFlight).toEqual([]);
    expect(await asFirm(firmA._id, () => Invoice.countDocuments({ invoiceNo: 'PUR-900' }))).toBe(1);
  });

  test('two concurrent creates cannot both pass a duplicate check', async () => {
    const send = () => request(app)
      .post('/api/invoices/purchases')
      .set('x-test-firm', String(firmA._id))
      .send(purchasePayload({ invoiceNo: 'PUR-RACE' }));

    const [first, second] = await Promise.all([send(), send()]);

    expect([first.status, second.status].sort()).toEqual([201, 400]);
    expect(await asFirm(firmA._id, () => Invoice.countDocuments({ invoiceNo: 'PUR-RACE' }))).toBe(1);
  });

  test('posts stock, ledger, batch entry and vendor liability when finalized', async () => {
    const created = await request(app)
      .post('/api/invoices/purchases')
      .set('x-test-firm', String(firmA._id))
      .send(purchasePayload({ warehouseId: String(warehouseA._id), vendorId: String(vendorA._id) }));

    const finalized = await request(app)
      .patch(`/api/invoices/purchases/${created.body._id}/finalize`)
      .set('x-test-firm', String(firmA._id))
      .send({});

    expect(finalized.status).toBe(200);
    expect(finalized.body.isFinalized).toBe(true);

    const state = await asFirm(firmA._id, async () => ({
      product: await Product.findById(productA._id).lean(),
      vendor: await Vendor.findById(vendorA._id).lean(),
      entries: await InventoryEntry.find({ productId: productA._id }).lean(),
      ledger: await StockLedger.find({ productId: productA._id }).lean(),
    }));

    expect(state.product.stockLevel).toBe(10);
    expect(state.vendor.regularBalance).toBe(2360);
    expect(state.entries).toHaveLength(1);
    expect(state.entries[0].qtyBoxes).toBe(10);
    expect(state.entries[0].batchNo).toBe('B-2026-11');
    expect(state.ledger).toHaveLength(1);
    expect(state.ledger[0].type).toBe('IN');
    expect(state.ledger[0].qtyBoxes).toBe(10);
    expect(state.ledger[0].movementKey).toContain('purchase-invoice');
  });

  test('refuses to post the same purchase invoice twice', async () => {
    const created = await request(app)
      .post('/api/invoices/purchases')
      .set('x-test-firm', String(firmA._id))
      .send(purchasePayload({ warehouseId: String(warehouseA._id), vendorId: String(vendorA._id) }));

    await request(app).patch(`/api/invoices/purchases/${created.body._id}/finalize`).set('x-test-firm', String(firmA._id)).send({});
    const second = await request(app).patch(`/api/invoices/purchases/${created.body._id}/finalize`).set('x-test-firm', String(firmA._id)).send({});

    expect(second.status).toBe(409);
    expect(second.body.code).toBe('INVOICE_ALREADY_FINALIZED');

    const product = await asFirm(firmA._id, () => Product.findById(productA._id).lean());
    expect(product.stockLevel).toBe(10);
  });

  test('blocks finalization without a receiving warehouse and leaves stock untouched', async () => {
    const created = await request(app)
      .post('/api/invoices/purchases')
      .set('x-test-firm', String(firmA._id))
      .send(purchasePayload({ vendorId: String(vendorA._id) }));

    const finalized = await request(app)
      .patch(`/api/invoices/purchases/${created.body._id}/finalize`)
      .set('x-test-firm', String(firmA._id))
      .send({});

    expect(finalized.status).toBe(409);
    expect(finalized.body.code).toBe('WAREHOUSE_REQUIRED');

    const product = await asFirm(firmA._id, () => Product.findById(productA._id).lean());
    expect(product.stockLevel).toBe(0);
  });

  test('a destination that names a manufacturing unit receives into that unit\'s production house', async () => {
    // The purchase form's only destination is a manufacturing unit, and it used to send the
    // unit's id as warehouseId, so every bill created there failed finalization with
    // WAREHOUSE_NOT_FOUND. The unit's production house is where the stock belongs.
    const { unit, productionHouse } = await asFirm(firmA._id, async () => {
      const createdUnit = await ManufacturingUnit.create({ name: 'Varanasi Unit', code: 'MFG-VNS' });
      const house = await Warehouse.create({ name: 'Varanasi Unit Production House', type: 'manufacturing', manufacturingUnitId: createdUnit._id });
      return { unit: createdUnit, productionHouse: house };
    });

    const created = await request(app)
      .post('/api/invoices/purchases')
      .set('x-test-firm', String(firmA._id))
      .send(purchasePayload({ warehouseId: String(unit._id), vendorId: String(vendorA._id) }));

    const finalized = await request(app)
      .patch(`/api/invoices/purchases/${created.body._id}/finalize`)
      .set('x-test-firm', String(firmA._id))
      .send({});

    expect(finalized.status).toBe(200);
    expect(finalized.body.warehouseName).toBe(productionHouse.name);

    const entries = await asFirm(firmA._id, () => InventoryEntry.find({ warehouseId: productionHouse._id }).lean());
    expect(entries).toHaveLength(1);
    expect(entries[0].qtyBoxes).toBe(10);
  });

  test('a unit with no production house says so instead of reporting a missing warehouse', async () => {
    const unit = await asFirm(firmA._id, () => ManufacturingUnit.create({ name: 'Bare Unit', code: 'MFG-BARE' }));

    const created = await request(app)
      .post('/api/invoices/purchases')
      .set('x-test-firm', String(firmA._id))
      .send(purchasePayload({ warehouseId: String(unit._id), vendorId: String(vendorA._id) }));

    const finalized = await request(app)
      .patch(`/api/invoices/purchases/${created.body._id}/finalize`)
      .set('x-test-firm', String(firmA._id))
      .send({});

    // WAREHOUSE_NOT_FOUND is the route's 404, and the message names the unit so the fix
    // ("give it a production house") is visible in the response.
    expect(finalized.status).toBe(404);
    expect(finalized.body.code).toBe('WAREHOUSE_NOT_FOUND');
    expect(finalized.body.error).toMatch(/no production-house warehouse/);
  });

  test('posts a raw material line into the batch stock without touching product stock', async () => {
    const rawMaterial = await asFirm(firmA._id, () => RawMaterial.create({ name: 'Ashwagandha Root', sku: 'RM-ASH-01', unit: 'kg' }));

    const created = await request(app)
      .post('/api/invoices/purchases')
      .set('x-test-firm', String(firmA._id))
      .send(purchasePayload({
        warehouseId: String(warehouseA._id),
        vendorId: String(vendorA._id),
        amount: 5000,
        items: [{
          rawMaterialId: String(rawMaterial._id),
          itemType: 'raw_material',
          name: 'Ashwagandha Root',
          qty: 50,
          boxes: 50,
          packing: 1,
          rate: 100,
          batchNo: 'RM-2026-11',
        }],
      }));

    const finalized = await request(app)
      .patch(`/api/invoices/purchases/${created.body._id}/finalize`)
      .set('x-test-firm', String(firmA._id))
      .send({});
    expect(finalized.status).toBe(200);

    const state = await asFirm(firmA._id, async () => ({
      entries: await RawMaterialEntry.find({ rawMaterialId: rawMaterial._id }).lean(),
      product: await Product.findById(productA._id).lean(),
    }));
    expect(state.entries).toHaveLength(1);
    expect(state.entries[0].qty).toBe(50);
    expect(state.product.stockLevel).toBe(0);
  });
});

describe('invoice firm isolation', () => {
  test('hides another firm invoice from read, finalize and list', async () => {
    const created = await request(app)
      .post('/api/invoices/purchases')
      .set('x-test-firm', String(firmA._id))
      .send(purchasePayload({ warehouseId: String(warehouseA._id), vendorId: String(vendorA._id) }));

    const listB = await request(app).get('/api/invoices/purchases').set('x-test-firm', String(firmB._id));
    expect(listB.status).toBe(200);
    expect(listB.body).toHaveLength(0);

    const finalizeB = await request(app)
      .patch(`/api/invoices/purchases/${created.body._id}/finalize`)
      .set('x-test-firm', String(firmB._id))
      .send({});
    expect(finalizeB.status).toBe(404);

    const listA = await request(app).get('/api/invoices/purchases').set('x-test-firm', String(firmA._id));
    expect(listA.body).toHaveLength(1);

    const product = await asFirm(firmA._id, () => Product.findById(productA._id).lean());
    expect(product.stockLevel).toBe(0);
  });

  test('denies the write without invoice:create permission', async () => {
    const response = await request(app)
      .post('/api/invoices/purchases')
      .set('x-test-firm', String(firmA._id))
      .set('x-test-role', 'viewer')
      .send(purchasePayload());

    expect(response.status).toBe(403);
    const count = await asFirm(firmA._id, () => Invoice.countDocuments({ type: 'purchase' }));
    expect(count).toBe(0);
  });
});

describe('sale invoice finalization', () => {
  test('retires direct sale invoice creation', async () => {
    const response = await request(app)
      .post('/api/invoices/sales')
      .set('x-test-firm', String(firmA._id))
      .send({ customerName: 'Gupta Medical Store', amount: 100 });

    expect(response.status).toBe(410);
    expect(response.body.code).toBe('SALE_INVOICE_FROM_CHALLAN_REQUIRED');
  });

  test('requires a posted sale challan before a sale invoice can be finalized', async () => {
    const draft = await asFirm(firmA._id, () => Invoice.create({
      type: 'sale',
      invoiceNo: 'SALE-DRAFT-1',
      customerId: customerA._id,
      customerName: customerA.name,
      amount: 1180,
      items: [{ name: 'Chyawanprash 500g', qty: 2, boxes: 2, packing: 1, rate: 500 }],
    }));

    const response = await request(app)
      .patch(`/api/invoices/sales/${draft._id}/finalize`)
      .set('x-test-firm', String(firmA._id))
      .send({});

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('SALE_CHALLAN_REQUIRED');
  });

  test('finalizes from a posted challan and books the receivable without moving stock', async () => {
    const challan = await asFirm(firmA._id, () => Challan.create({
      challanNo: 'CH-2026-001',
      challanType: 'sale',
      status: 'finalized',
      inventoryPostingStatus: 'posted',
      customerId: customerA._id,
      partyName: customerA.name,
      amount: 1180,
      items: [{ name: 'Chyawanprash 500g', qty: 2, boxes: 2, packing: 1, rate: 500 }],
    }));

    const draft = await asFirm(firmA._id, () => Invoice.create({
      type: 'sale',
      invoiceNo: 'SALE-2026-001',
      customerId: customerA._id,
      customerName: customerA.name,
      amount: 1180,
      sourceDocType: 'Challan',
      sourceDocId: challan._id,
      items: [{ name: 'Chyawanprash 500g', qty: 2, boxes: 2, packing: 1, rate: 500 }],
    }));

    const response = await request(app)
      .patch(`/api/invoices/sales/${draft._id}/finalize`)
      .set('x-test-firm', String(firmA._id))
      .send({});

    expect(response.status).toBe(200);
    expect(response.body.isFinalized).toBe(true);

    const state = await asFirm(firmA._id, async () => ({
      customer: await Customer.findById(customerA._id).lean(),
      product: await Product.findById(productA._id).lean(),
      ledger: await StockLedger.find({}).lean(),
    }));
    expect(state.customer.regularBalance).toBe(1180);
    expect(state.product.stockLevel).toBe(0);
    expect(state.ledger).toHaveLength(0);
  });
});

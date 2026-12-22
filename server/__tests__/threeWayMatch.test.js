process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-three-way-match-jwt-secret-123456789';

const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const { runWithTenant } = require('../utils/tenantContext');
const { clearPermissionCache } = require('../middleware/authorize');

const Firm = require('../models/Firm');
const Warehouse = require('../models/Warehouse');
const Vendor = require('../models/Vendor');
const RawMaterial = require('../models/RawMaterial');
const Invoice = require('../models/Invoice');
const PurchaseOrder = require('../models/PurchaseOrder');
const GoodsReceivedNote = require('../models/GoodsReceivedNote');
const RawMaterialEntry = require('../models/RawMaterialEntry');

const invoicesRouter = require('../routes/sales/invoices');
const { matchLines, rateTolerancePct } = require('../services/threeWayMatch');

const USER_ID = '507f1f77bcf86cd799439011';

let replSet;
let app;
let firm;
let warehouse;
let vendor;
let rawMaterial;
let purchaseOrder;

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

function asFirm(firmId, work) {
  return runWithTenant({ firmId: String(firmId), userId: USER_ID }, work);
}

function invoiceItems(overrides = {}) {
  return [{
    rawMaterialId: String(rawMaterial._id),
    itemType: 'raw_material',
    name: 'Ashwagandha Root',
    unit: 'kg',
    qty: 10,
    boxes: 10,
    packing: 1,
    rate: 200,
    gstRate: 18,
    hsnCode: '12119000',
    batchNo: 'RM-2026-11',
    ...overrides,
  }];
}

function invoicePayload(overrides = {}) {
  return {
    supplierName: 'Herb Traders',
    amount: 2360,
    date: '2026-11-05',
    grnNo: 'GRN-0001',
    warehouseId: String(warehouse._id),
    items: invoiceItems(),
    ...overrides,
  };
}

async function createGRN({ status = 'verified', qtyAccepted = 10, grnNo = 'GRN-0001' } = {}) {
  return GoodsReceivedNote.create({
    grnNo,
    poId: purchaseOrder._id,
    poNo: purchaseOrder.poNo,
    vendorId: vendor._id,
    vendorName: 'Herb Traders',
    warehouseId: warehouse._id,
    items: [{
      rawMaterialId: rawMaterial._id,
      name: 'Ashwagandha Root',
      qtyReceived: qtyAccepted,
      qtyAccepted,
      qtyRejected: 0,
      batchNo: 'RM-2026-11',
    }],
    status,
  });
}

async function draftAndFinalize(payload) {
  const draft = await request(app)
    .post('/api/invoices/purchases')
    .set('x-test-firm', String(firm._id))
    .send(payload);
  if (draft.status !== 201) return { draft, finalized: null };
  const finalized = await request(app)
    .patch(`/api/invoices/purchases/${draft.body._id}/finalize`)
    .set('x-test-firm', String(firm._id))
    .send({});
  return { draft, finalized };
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
  await Invoice.syncIndexes();
  clearPermissionCache();
  delete process.env.THREE_WAY_RATE_TOLERANCE_PCT;

  firm = await Firm.create({ name: 'Shekhar Bandhu', active: true });
  await asFirm(firm._id, async () => {
    warehouse = await Warehouse.create({ name: 'Main Store', active: true });
    vendor = await Vendor.create({ name: 'Herb Traders', company: 'Herb Traders', regularBalance: 0, cashBalance: 0 });
    rawMaterial = await RawMaterial.create({ name: 'Ashwagandha Root', sku: 'RM-ASH', unit: 'kg' });
    purchaseOrder = await PurchaseOrder.create({
      poNo: 'PO-0001',
      vendorId: vendor._id,
      vendorName: 'Herb Traders',
      status: 'approved',
      items: [{ rawMaterialId: rawMaterial._id, name: 'Ashwagandha Root', qtyOrdered: 10, unitPrice: 200, unit: 'kg' }],
    });
  });
});

describe('the rule itself', () => {
  const order = [{ rawMaterialId: 'rm1', name: 'Ashwagandha Root', unitPrice: 200 }];
  const receipt = [{ rawMaterialId: 'rm1', name: 'Ashwagandha Root', qtyAccepted: 10 }];

  test('a bill that agrees with the order and the receipt has nothing to report', () => {
    expect(matchLines({
      items: [{ rawMaterialId: 'rm1', name: 'Ashwagandha Root', qty: 10, rate: 200 }],
      grnItems: receipt,
      poItems: order,
    })).toEqual([]);
  });

  test('billing more than the gate accepted is a quantity breach', () => {
    const problems = matchLines({
      items: [{ rawMaterialId: 'rm1', name: 'Ashwagandha Root', qty: 12, rate: 200 }],
      grnItems: receipt,
      poItems: order,
    });
    expect(problems).toHaveLength(1);
    expect(problems[0].code).toBe('THREE_WAY_MATCH_QTY_EXCEEDED');
    expect(problems[0].message).toContain('12');
  });

  test('the accepted quantity is a cap across invoices, not per invoice', () => {
    const problems = matchLines({
      items: [{ rawMaterialId: 'rm1', name: 'Ashwagandha Root', qty: 4, rate: 200 }],
      grnItems: receipt,
      poItems: order,
      invoicedQty: { 'rm:rm1': 8 },
    });
    expect(problems.map(problem => problem.code)).toEqual(['THREE_WAY_MATCH_QTY_EXCEEDED']);
    expect(problems[0].message).toContain('already invoiced');
  });

  test('a rate above the order is allowed inside the tolerance and refused outside it', () => {
    const inside = matchLines({
      items: [{ rawMaterialId: 'rm1', name: 'Ashwagandha Root', qty: 1, rate: 204 }],
      grnItems: receipt,
      poItems: order,
    });
    expect(inside).toEqual([]);

    const outside = matchLines({
      items: [{ rawMaterialId: 'rm1', name: 'Ashwagandha Root', qty: 1, rate: 210 }],
      grnItems: receipt,
      poItems: order,
      tolerancePct: 2,
    });
    expect(outside.map(problem => problem.code)).toEqual(['THREE_WAY_MATCH_RATE_EXCEEDED']);
  });

  test('a cheaper bill is never a breach', () => {
    expect(matchLines({
      items: [{ rawMaterialId: 'rm1', name: 'Ashwagandha Root', qty: 1, rate: 150 }],
      grnItems: receipt,
      poItems: order,
    })).toEqual([]);
  });

  test('a line the gate never accepted is refused rather than guessed at', () => {
    const problems = matchLines({
      items: [{ rawMaterialId: 'rm2', name: 'Brahmi Leaf', qty: 1, rate: 100 }],
      grnItems: receipt,
      poItems: order,
    });
    expect(problems.map(problem => problem.code)).toEqual(['THREE_WAY_MATCH_UNMATCHED_LINE']);
    expect(problems[0].message).toContain('Brahmi Leaf');
  });

  test('the tolerance comes from the environment when it is set', () => {
    process.env.THREE_WAY_RATE_TOLERANCE_PCT = '10';
    expect(rateTolerancePct()).toBe(10);
    delete process.env.THREE_WAY_RATE_TOLERANCE_PCT;
    expect(rateTolerancePct()).toBe(2);
  });
});

describe('finalizing a purchase invoice that names its receipt', () => {
  test('posts the invoice when the three documents agree', async () => {
    await asFirm(firm._id, () => createGRN());

    const { draft, finalized } = await draftAndFinalize(invoicePayload());

    expect(draft.status).toBe(201);
    expect(finalized.status).toBe(200);
    expect(finalized.body.isFinalized).toBe(true);
    expect(finalized.body.grnNo).toBe('GRN-0001');
    expect(finalized.body.poNo).toBe('PO-0001');

    const entries = await asFirm(firm._id, () => RawMaterialEntry.find({}).lean());
    expect(entries).toHaveLength(1);
    expect(entries[0].qty).toBe(10);
  });

  test('refuses a bill for more than the gate accepted, and posts nothing', async () => {
    await asFirm(firm._id, () => createGRN({ qtyAccepted: 8 }));

    const { finalized } = await draftAndFinalize(invoicePayload());

    expect(finalized.status).toBe(409);
    expect(finalized.body.code).toBe('THREE_WAY_MATCH_QTY_EXCEEDED');
    expect(finalized.body.error).toContain('GRN-0001');

    const entries = await asFirm(firm._id, () => RawMaterialEntry.find({}).lean());
    expect(entries).toHaveLength(0);

    const invoice = await asFirm(firm._id, () => Invoice.findOne({ type: 'purchase' }).lean());
    expect(invoice.isFinalized).toBe(false);
  });

  test('refuses a rate above the order by more than the tolerance', async () => {
    await asFirm(firm._id, () => createGRN());

    const { finalized } = await draftAndFinalize(invoicePayload({ items: invoiceItems({ rate: 220 }) }));

    expect(finalized.status).toBe(409);
    expect(finalized.body.code).toBe('THREE_WAY_MATCH_RATE_EXCEEDED');
    expect(finalized.body.details[0].message).toContain('220');
  });

  test('counts what an earlier invoice already billed against the same receipt', async () => {
    await asFirm(firm._id, () => createGRN({ qtyAccepted: 10 }));

    const first = await draftAndFinalize(invoicePayload({ invoiceNo: 'SUP-1' }));
    expect(first.finalized.status).toBe(200);

    const second = await draftAndFinalize(invoicePayload({
      invoiceNo: 'SUP-2',
      amount: 472,
      items: invoiceItems({ qty: 2, boxes: 2 }),
    }));

    expect(second.finalized.status).toBe(409);
    expect(second.finalized.body.code).toBe('THREE_WAY_MATCH_QTY_EXCEEDED');
    expect(second.finalized.body.error).toContain('already invoiced');
  });

  test('refuses a receipt the gate has not verified yet', async () => {
    await asFirm(firm._id, () => createGRN({ status: 'pending_verification' }));

    const { finalized } = await draftAndFinalize(invoicePayload());

    expect(finalized.status).toBe(409);
    expect(finalized.body.code).toBe('GRN_NOT_VERIFIED');
    expect(finalized.body.error).toContain('pending verification');
  });

  test('refuses a receipt from a different supplier', async () => {
    const grn = await asFirm(firm._id, () => createGRN());
    const otherVendor = await asFirm(firm._id, () => Vendor.create({ name: 'Other Supplier', company: 'Other Supplier', regularBalance: 0, cashBalance: 0 }));
    await asFirm(firm._id, () => GoodsReceivedNote.updateOne({ _id: grn._id }, { $set: { vendorId: otherVendor._id, vendorName: 'Other Supplier' } }));

    const { finalized } = await draftAndFinalize(invoicePayload());

    expect(finalized.status).toBe(409);
    expect(finalized.body.code).toBe('GRN_VENDOR_MISMATCH');
  });

  test('refuses a receipt that does not exist instead of silently passing', async () => {
    const { finalized } = await draftAndFinalize(invoicePayload({ grnNo: 'GRN-MISSING' }));

    expect(finalized.status).toBe(404);
    expect(finalized.body.code).toBe('GRN_NOT_FOUND');
  });

  test('leaves a bill that names no receipt alone', async () => {
    const { finalized } = await draftAndFinalize(invoicePayload({ grnNo: '' }));

    expect(finalized.status).toBe(200);
    expect(finalized.body.isFinalized).toBe(true);
  });
});

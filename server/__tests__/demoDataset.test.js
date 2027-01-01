/**
 * P-21: the demo dataset is the first thing a reviewer meets, so it has to be right.
 *
 * It is seeded twice with the same date and must produce the same money, it must survive the
 * app's own arithmetic (the invoice totals come from the service the routes use), and the
 * reset must remove exactly what the seed created.
 */
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { seedDemo, resetDemo, isSeeded } = require('../services/demoDataset');
const { calculateInvoiceTotals } = require('../services/invoiceService');
const Product = require('../models/Product');
const Customer = require('../models/Customer');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const InventoryEntry = require('../models/InventoryEntry');
const Warehouse = require('../models/Warehouse');
const Vendor = require('../models/Vendor');
const RawMaterial = require('../models/RawMaterial');
const ManufacturingUnit = require('../models/ManufacturingUnit');
const Firm = require('../models/Firm');

let mongoServer;
const NOW = new Date('2026-12-10T10:00:00.000Z');

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([
    Product.deleteMany({}),
    Customer.deleteMany({}),
    Invoice.deleteMany({}),
    Payment.deleteMany({}),
    InventoryEntry.deleteMany({}),
    Warehouse.deleteMany({}),
    Vendor.deleteMany({}),
    RawMaterial.deleteMany({}),
    ManufacturingUnit.deleteMany({}),
    Firm.deleteMany({}),
  ]);
});

describe('the seed', () => {
  test('builds a firm, twelve products with batches, eight chemists and six months of sales', async () => {
    const summary = await seedDemo({ now: NOW });

    expect(summary.skipped).toBe(false);
    expect(summary.products).toBe(12);
    expect(summary.batches).toBe(24);
    expect(summary.customers).toBe(8);
    expect(summary.vendors).toBe(2);
    expect(summary.rawMaterials).toBe(4);
    expect(summary.manufacturingUnits).toBe(1);
    expect(summary.months).toBe(6);
    expect(summary.invoices).toBeGreaterThanOrEqual(48);
    expect(summary.payments).toBeGreaterThan(0);

    expect(await Firm.countDocuments({})).toBe(1);
    expect(await Product.countDocuments({ sku: /^DEMO-/ })).toBe(12);
    expect(await InventoryEntry.countDocuments({ batchNo: /^DEMO-B/ })).toBe(24);
    expect(await Customer.countDocuments({ email: /@demo\.example$/ })).toBe(8);
    expect(await Vendor.countDocuments({ email: /@demo\.example$/ })).toBe(2);
    expect(await RawMaterial.countDocuments({ sku: /^DEMO-RM-/ })).toBe(4);
  });

  test('the buying masters are a form the purchase screens can fill', async () => {
    await seedDemo({ now: NOW });

    // A purchase invoice line needs a material with a unit and a category; the picker and the
    // unit column read both. A vendor needs a name and a state, or the invoice cannot decide
    // the place of supply.
    const materials = await RawMaterial.find({ sku: /^DEMO-RM-/ }).lean();
    expect(materials.length).toBe(4);
    for (const material of materials) {
      expect(material.name).toBeTruthy();
      expect(material.unit).toBeTruthy();
      expect(material.category).toBeTruthy();
    }
    expect(materials.some(material => material.materialType === 'packaging')).toBe(true);

    // The purchase-invoice form's only destination is a manufacturing unit, so the dataset has
    // to carry one — with the production-house warehouse the unit setup service would pair it
    // with, or the factory screens have a unit that can hold no stock.
    const unit = await ManufacturingUnit.findOne({ code: 'DEMO-MFG' }).lean();
    expect(unit).toBeTruthy();
    expect(await Warehouse.countDocuments({ manufacturingUnitId: unit._id, type: 'manufacturing' })).toBe(1);

    const vendors = await Vendor.find({ email: /@demo\.example$/ }).lean();
    expect(vendors.length).toBe(2);
    for (const vendor of vendors) {
      expect(vendor.name).toBeTruthy();
      expect(vendor.state).toBe('Maharashtra');
      expect(vendor.gstin).toMatch(/^27/);
    }
  });

  test('the invoices add up the way the app adds them up', async () => {
    await seedDemo({ now: NOW });
    const invoices = await Invoice.find({ invoiceNo: /^DEMO-/ }).lean();
    expect(invoices.length).toBeGreaterThan(0);

    for (const invoice of invoices.slice(0, 12)) {
      const isIntraState = invoice.igst === 0;
      const totals = calculateInvoiceTotals(invoice.items, isIntraState);
      expect(totals.nettTotal).toBe(invoice.amount);
      expect(totals.baseAmount).toBeCloseTo(invoice.baseAmount, 2);
      expect(Number(invoice.amountPaid)).toBeLessThanOrEqual(invoice.amount);
    }
  });

  test('the money is believable for a small AYUSH manufacturer', async () => {
    const summary = await seedDemo({ now: NOW });
    const average = summary.invoicedTotal / summary.invoices;
    expect(average).toBeGreaterThan(5000);
    expect(average).toBeLessThan(100000);
  });

  test('a paid invoice agrees with its receipts, and an open one has none', async () => {
    await seedDemo({ now: NOW });
    const invoices = await Invoice.find({ invoiceNo: /^DEMO-/ }).lean();

    for (const invoice of invoices) {
      const receipts = await Payment.find({ 'allocations.invoiceId': invoice._id }).lean();
      const received = receipts.reduce(
        (sum, payment) =>
          sum +
          payment.allocations
            .filter(allocation => String(allocation.invoiceId) === String(invoice._id))
            .reduce((inner, allocation) => inner + allocation.amountApplied, 0),
        0
      );
      expect(received).toBeCloseTo(invoice.amountPaid, 2);
      if (invoice.status === 'unpaid') expect(receipts.length).toBe(0);
      if (invoice.status === 'paid') expect(invoice.amountPaid).toBe(invoice.amount);
    }
  });

  test('every date is in the past, and every batch expires in the future', async () => {
    await seedDemo({ now: NOW });
    const latest = await Invoice.findOne({}).sort({ date: -1 }).lean();
    expect(latest.date.getTime()).toBeLessThanOrEqual(NOW.getTime());

    const batches = await InventoryEntry.find({}).lean();
    for (const batch of batches) {
      expect(batch.expiryDate.getTime()).toBeGreaterThan(NOW.getTime());
      expect(batch.mfgDate.getTime()).toBeLessThan(NOW.getTime());
    }
  });

  test('a dataset seeded on the first of the month still fills that month', async () => {
    // The dashboard and the sales list open on the current month. Seed dates were 30-day steps
    // back from `now`, so a seed run on the 1st left the month it was seeded in nearly empty and
    // the end-to-end gate failed on the calendar instead of on the code.
    const firstOfMonth = new Date('2027-01-01T02:30:00.000Z');
    await resetDemo();
    await seedDemo({ now: firstOfMonth });

    const inMonth = await Invoice.countDocuments({
      type: 'sale', date: { $gte: new Date('2027-01-01T00:00:00.000Z') },
    });
    expect(inMonth).toBeGreaterThan(5);

    const future = await Invoice.countDocuments({ date: { $gt: firstOfMonth } });
    expect(future).toBe(0);

    const receipts = await Payment.countDocuments({
      status: { $ne: 'reversed' },
      date: { $gte: new Date('2027-01-01T00:00:00.000Z') },
    });
    expect(receipts).toBeGreaterThan(0);
  });

  test('two runs with the same date produce the same money', async () => {
    const first = await seedDemo({ now: NOW });
    await resetDemo();
    const second = await seedDemo({ now: NOW });
    expect(second.invoicedTotal).toBe(first.invoicedTotal);
    expect(second.invoices).toBe(first.invoices);
  });

  test('a second run is refused until --force, so a demo cannot quietly double', async () => {
    await seedDemo({ now: NOW });
    const again = await seedDemo({ now: NOW });
    expect(again.skipped).toBe(true);
    expect(await Invoice.countDocuments({})).toBeGreaterThan(0);

    const forced = await seedDemo({ now: NOW, force: true });
    expect(forced.skipped).toBe(false);
  });
});

describe('the reset', () => {
  test('removes what the seed created and leaves a real customer alone', async () => {
    await seedDemo({ now: NOW });
    const realCustomer = await Customer.create({ name: 'Ravi Traders', email: 'ravi@real-shop.example', phone: '9000000000' });

    expect(await isSeeded()).toBe(true);
    const removed = await resetDemo();

    expect(removed.products).toBe(12);
    expect(removed.customers).toBe(8);
    expect(removed.vendors).toBe(2);
    expect(removed.rawMaterials).toBe(4);
    expect(removed.manufacturingUnits).toBe(1);
    expect(removed.invoices).toBeGreaterThan(0);
    // The demo warehouse and the manufacturing unit's production house.
    expect(removed.warehouses).toBe(2);
    expect(await isSeeded()).toBe(false);
    expect(await Invoice.countDocuments({})).toBe(0);
    expect(await Customer.findById(realCustomer._id)).toBeTruthy();
    expect(await Firm.countDocuments({})).toBe(1);
  });
});

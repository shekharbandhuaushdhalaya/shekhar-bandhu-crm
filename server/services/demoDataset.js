/**
 * A dataset worth opening the app for.
 *
 * The app is hard to judge from an empty database: the dashboard has one data point, the
 * stock table has one row and the trend is flat. This builds a plausible six months for one
 * firm — twelve AYUSH products with batches, eight chemists, the invoices they bought and
 * the money they paid — deterministically, so two runs with the same date produce the same
 * numbers.
 *
 * It also builds the buying masters. The purchase screens read vendors and the material
 * master, so a dataset with neither leaves "Purchase → receive goods" a form that cannot be
 * filled and the purchase-invoice picker with nothing to pick.
 *
 * Everything it creates is marked, so `resetDemo` removes exactly this and nothing else.
 */

const Firm = require('../models/Firm');
const Warehouse = require('../models/Warehouse');
const Product = require('../models/Product');
const InventoryEntry = require('../models/InventoryEntry');
const { adjustPartyBalance } = require('./paymentPostingService');
const Customer = require('../models/Customer');
const Vendor = require('../models/Vendor');
const RawMaterial = require('../models/RawMaterial');
const ManufacturingUnit = require('../models/ManufacturingUnit');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const { calculateInvoiceTotals } = require('./invoiceService');
const { invoicePaymentStatus } = require('./paymentPostingService');
const { runWithTenant } = require('../utils/tenantContext');

const MARKS = {
  skuPrefix: 'DEMO-',
  invoicePrefix: 'DEMO-',
  batchPrefix: 'DEMO-B',
  emailDomain: 'demo.example',
  warehouseName: 'Demo Warehouse',
  materialPrefix: 'DEMO-RM-',
  unitName: 'Demo Manufacturing Unit',
  unitCode: 'DEMO-MFG',
};

const PRODUCTS = [
  { name: 'Ashwagandha Churna 100g', mrp: 180, packing: 20, gstRate: 12, category: 'Churna' },
  { name: 'Brahmi Ghrita 50g', mrp: 320, packing: 12, gstRate: 12, category: 'Ghrita' },
  { name: 'Triphala Churna 100g', mrp: 140, packing: 20, gstRate: 12, category: 'Churna' },
  { name: 'Shatavari Kalpa 200g', mrp: 260, packing: 12, gstRate: 12, category: 'Kalpa' },
  { name: 'Chyawanprash 500g', mrp: 420, packing: 6, gstRate: 12, category: 'Avaleha' },
  { name: 'Mahanarayan Oil 100ml', mrp: 210, packing: 24, gstRate: 12, category: 'Taila' },
  { name: 'Kumkumadi Tailam 10ml', mrp: 650, packing: 24, gstRate: 12, category: 'Taila' },
  { name: 'Sutshekhar Ras 30 tabs', mrp: 190, packing: 20, gstRate: 12, category: 'Vati' },
  { name: 'Yograj Guggulu 60 tabs', mrp: 230, packing: 20, gstRate: 12, category: 'Guggulu' },
  { name: 'Sitopaladi Churna 50g', mrp: 120, packing: 24, gstRate: 12, category: 'Churna' },
  { name: 'Lavan Bhaskar Churna 50g', mrp: 130, packing: 24, gstRate: 12, category: 'Churna' },
  { name: 'Arjunarishta 450ml', mrp: 175, packing: 12, gstRate: 12, category: 'Aristha' },
];

const CUSTOMERS = [
  { name: 'Ravi Traders', city: 'Pune', gstin: '27AAECR1234F1Z5' },
  { name: 'Meera Medicals', city: 'Pune', gstin: '27AAECM5678K1Z2' },
  { name: 'Sahyadri Pharma', city: 'Nashik', gstin: '27AABCS9012L1Z9' },
  { name: 'Kirti Ayurved Bhandar', city: 'Kolhapur', gstin: '27AADCK3456M1Z4' },
  { name: 'Bharat Aushadhi Kendra', city: 'Pune', gstin: '27AAFCB7890N1Z7' },
  { name: 'Ganesh Medical Store', city: 'Satara', gstin: '27AAGCG2345P1Z1' },
  { name: 'Sunrise Chemist', city: 'Mumbai', gstin: '29AAHCS6789Q1Z6' },
  { name: 'Deccan Health Mart', city: 'Solapur', gstin: '27AAICD1234R1Z3' },
];

const VENDORS = [
  { name: 'Sahyadri Herb Suppliers', city: 'Pune', gstin: '27AAJCS1122A1Z1', category: 'Raw Material' },
  { name: 'Konkan Packaging Works', city: 'Ratnagiri', gstin: '27AAKCK3344B1Z9', category: 'Packaging Material' },
];

const RAW_MATERIALS = [
  {
    name: 'Ashwagandha Root', sku: 'DEMO-RM-001', unit: 'kg', category: 'Dry Herb',
    botanicalName: 'Withania somnifera', partUsed: 'Root', minReorder: 25,
  },
  {
    name: 'Brahmi Panchang', sku: 'DEMO-RM-002', unit: 'kg', category: 'Fresh Herb',
    botanicalName: 'Bacopa monnieri', partUsed: 'Whole plant', minReorder: 10,
  },
  {
    name: 'Cow Ghee', sku: 'DEMO-RM-003', unit: 'kg', category: 'Animal Source',
    botanicalName: '', partUsed: '', minReorder: 20,
  },
  {
    name: 'Amber Glass Bottle 100ml', sku: 'DEMO-RM-004', unit: 'unit', category: 'Packaging',
    botanicalName: '', partUsed: '', minReorder: 200,
    materialType: 'packaging', packagingType: 'bottle',
  },
];

const FIRM_STATE = 'Maharashtra';

function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (rng, min, max) => min + Math.floor(rng() * (max - min + 1));
const pick = (rng, list) => list[between(rng, 0, list.length - 1)];

function round(value) {
  return Number(Number(value).toFixed(2));
}

async function isSeeded() {
  return Boolean(await Product.findOne({ sku: { $regex: `^${MARKS.skuPrefix}` } }).lean());
}

async function resolveFirm() {
  const existing = await Firm.findOne({}).sort({ createdAt: 1 });
  if (existing) return { firm: existing, created: false };
  const firm = await Firm.create({
    name: 'Shekhar Bandhu Aushadhalaya',
    legalName: 'Shekhar Bandhu Aushadhalaya',
    gstin: '27AAKCS4321H1Z8',
    email: 'owner@demo.example',
    phone: '02023456789',
    address: '12 Laxmi Road',
    city: 'Pune',
    state: FIRM_STATE,
    stateCode: '27',
    pincode: '411002',
  });
  return { firm, created: true };
}

async function resolveWarehouse(firmId) {
  const existing = await Warehouse.findOne({ name: MARKS.warehouseName });
  if (existing) return existing;
  return Warehouse.create({
    name: MARKS.warehouseName,
    city: 'Pune',
    state: FIRM_STATE,
    isDefault: true,
    type: 'main',
    firmId,
  });
}

async function seedDemo({ now = new Date(), months = 6, force = false, log = () => {} } = {}) {
  if (await isSeeded()) {
    if (!force) {
      return { skipped: true, reason: 'demo data is already present; pass --force to replace it, or --reset to remove it' };
    }
    await resetDemo();
  }

  const { firm, created: firmCreated } = await resolveFirm();
  log(firmCreated ? `Created firm ${firm.name}` : `Using existing firm ${firm.name}`);

  return runWithTenant({ firmId: String(firm._id) }, async () => {
    const rng = mulberry32(20261210);
    const warehouse = await resolveWarehouse(firm._id);

    const products = await Product.insertMany(
      PRODUCTS.map((product, index) => ({
        name: product.name,
        sku: `${MARKS.skuPrefix}${String(index + 1).padStart(3, '0')}`,
        price: Math.round(product.mrp * 0.72),
        mrp: product.mrp,
        category: product.category,
        hsnCode: '30049011',
        gstRate: product.gstRate,
        stockLevel: 0,
        // `minReorder` is in pieces (see docs/STOCK_LEVEL_AUDIT.md), so it is stated in packing
        // sizes: ten boxes is the reorder point, and the first product keeps a hundred, which is
        // above its stock and gives the dashboard's low-stock panel a real row.
        minReorder: product.packing * (index === 0 ? 100 : 10),
        size: product.name.match(/\d+\s?(g|ml|tabs)$/)?.[0] || '',
        firmId: firm._id,
      }))
    );
    log(`Created ${products.length} products`);

    const vendors = await Vendor.insertMany(
      VENDORS.map(vendor => ({
        name: vendor.name,
        company: vendor.name,
        registeredName: vendor.name,
        email: `vendor${VENDORS.indexOf(vendor) + 1}@${MARKS.emailDomain}`,
        phone: `98230${String(20000 + VENDORS.indexOf(vendor) * 311).slice(0, 5)}`,
        gstin: vendor.gstin,
        state: FIRM_STATE,
        addressCity: vendor.city,
        productCategory: vendor.category,
        paymentTerms: 'Net 30',
        firmId: firm._id,
      }))
    );
    log(`Created ${vendors.length} vendors`);

    const materials = await RawMaterial.insertMany(
      RAW_MATERIALS.map(material => ({
        ...material,
        materialType: material.materialType || 'raw_material',
        specification: '',
        firmId: firm._id,
      }))
    );
    log(`Created ${materials.length} raw materials`);

    // The purchase-invoice form asks for a destination manufacturing unit and offers nothing
    // else, so a firm without one cannot record a bill at all. `manufacturingUnitSetupService`
    // writes the pair inside a transaction; a seed has to run on a standalone mongod too, where
    // that transaction cannot start, so it writes the same two documents directly.
    const unit = await ManufacturingUnit.create({
      name: MARKS.unitName,
      code: MARKS.unitCode,
      city: 'Pune',
      state: FIRM_STATE,
      pincode: '411002',
      firmId: firm._id,
    });
    await Warehouse.create({
      name: `${unit.name} Production House`,
      type: 'manufacturing',
      manufacturingUnitId: unit._id,
      city: unit.city,
      state: unit.state,
      pincode: unit.pincode,
      firmId: firm._id,
    });
    log(`Created manufacturing unit ${unit.name}`);

    const batches = [];
    for (const product of products) {
      for (let variant = 0; variant < 2; variant += 1) {
        batches.push({
          warehouseId: warehouse._id,
          warehouseName: warehouse.name,
          productId: product._id,
          productType: 'finished_good',
          hsnCode: product.hsnCode,
          qtyBoxes: variant === 0 ? between(rng, 40, 90) : between(rng, 10, 35),
          packing: PRODUCTS[products.indexOf(product)].packing,
          batchNo: `${MARKS.batchPrefix}${String(batches.length + 1).padStart(3, '0')}`,
          mfgDate: new Date(now.getTime() - (variant === 0 ? 180 : 60) * 86400000),
          expiryDate: new Date(now.getTime() + (variant === 0 ? 540 : 660) * 86400000),
          // The older lot is sellable so the demo can prepare and finalize a challan; the newer
          // one is still in QC, which is what the factory and incoming-QC screens are for.
          qcStatus: variant === 0 ? 'approved' : 'under_test',
          purchaseRate: Math.round(product.price * 0.62),
          purchaseRateBasis: 'per_box',
          firmId: firm._id,
        });
      }
    }
    const entries = await InventoryEntry.insertMany(batches);
    log(`Created ${entries.length} batches`);

    // `Product.stockLevel` is a cache in pieces — the unit every writer subtracts, including the
    // challan dispatcher's non-negative guard. Seeded at 0 it disagreed with the lots, so the
    // first dispatch of a product holding 45 boxes answered PRODUCT_STOCK_CONFLICT.
    const stockByProduct = new Map();
    for (const batch of batches) {
      if (batch.qcStatus !== 'approved') continue;
      const key = String(batch.productId);
      stockByProduct.set(key, (stockByProduct.get(key) || 0) + batch.qtyBoxes * (batch.packing || 1));
    }
    await Product.bulkWrite(
      [...stockByProduct].map(([id, stockLevel]) => ({
        updateOne: { filter: { _id: id }, update: { $set: { stockLevel } } },
      }))
    );

    const customers = await Customer.insertMany(
      CUSTOMERS.map((customer, index) => ({
        name: customer.name,
        company: customer.name,
        email: `chemist${index + 1}@${MARKS.emailDomain}`,
        phone: `98220${String(10000 + index * 137).slice(0, 5)}`,
        gstin: customer.gstin,
        state: customer.city === 'Mumbai' ? 'Maharashtra' : FIRM_STATE,
        placeOfSupply: customer.city === 'Mumbai' ? 'Maharashtra' : FIRM_STATE,
        paymentTerms: index % 3 === 0 ? 'Net 15' : 'Net 30',
        billingAddress: { street: 'Main Road', city: customer.city, pin: '411001', state: FIRM_STATE },
        firmId: firm._id,
      }))
    );
    log(`Created ${customers.length} customers`);

    const invoices = [];
    const payments = [];
    let invoiceCounter = 0;

    for (let monthBack = months - 1; monthBack >= 0; monthBack -= 1) {
      const count = between(rng, 8, 11);
      for (let n = 0; n < count; n += 1) {
        invoiceCounter += 1;
        const customer = customers[invoiceCounter % customers.length];
        // Calendar months, not 30-day steps: a dataset seeded on the 1st must still fill the
        // month it is seeded in, because the dashboard and the sales list open on this month.
        const monthStart = new Date(now.getFullYear(), now.getMonth() - monthBack, 1);
        const lastDay = monthBack === 0
          ? now.getDate()
          : new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
        const candidate = new Date(monthStart.getFullYear(), monthStart.getMonth(), between(rng, 1, lastDay), between(rng, 9, 18), between(rng, 0, 59));
        // A dataset seeded before 09:00 must not date an invoice into the rest of today: the
        // dashboard reads this month up to `now`, and a future invoice would leave it empty.
        const date = candidate > now ? new Date(now.getTime() - 60000) : candidate;
        const itemCount = between(rng, 1, 4);
        const chosen = new Set();
        const items = [];
        while (chosen.size < itemCount) chosen.add(pick(rng, products));

        for (const product of chosen) {
          const meta = PRODUCTS[products.indexOf(product)];
          const boxes = between(rng, 1, 6);
          const batch = entries.find(entry => String(entry.productId) === String(product._id));
          items.push({
            productId: product._id,
            itemType: 'product',
            name: product.name,
            unit: 'box',
            mrp: product.mrp,
            qty: boxes,
            boxes,
            packing: meta.packing,
            rate: product.price,
            hsnCode: product.hsnCode,
            gstRate: product.gstRate,
            batchNo: batch ? batch.batchNo : '',
            mfgDate: batch ? batch.mfgDate : null,
            expiryDate: batch ? batch.expiryDate : null,
          });
        }

        const isIntraState = customer.state === FIRM_STATE;
        const totals = calculateInvoiceTotals(items, isIntraState);
        const amount = totals.nettTotal;

        // One in five stays unpaid so the receivables screens have something to chase.
        const pattern = invoiceCounter % 5;
        const amountPaid = pattern === 0 ? 0 : pattern === 1 ? round(amount * 0.45) : amount;

        const invoice = {
          invoiceNo: `${MARKS.invoicePrefix}${String(invoiceCounter).padStart(4, '0')}`,
          firmDetails: {
            name: firm.name,
            address: `${firm.address}, ${firm.city}`,
            email: firm.email,
            phone: firm.phone,
            gstin: firm.gstin,
          },
          customerId: customer._id,
          customerName: customer.name,
          partyAddress: customer.billingAddress
            ? `${customer.billingAddress.street}, ${customer.billingAddress.city}`
            : '',
          date,
          dueDate: new Date(date.getTime() + (customer.paymentTerms === 'Net 15' ? 15 : 30) * 86400000),
          status: invoicePaymentStatus(amountPaid, amount),
          amountPaid,
          amount,
          baseAmount: totals.baseAmount,
          cgst: totals.cgst,
          sgst: totals.sgst,
          igst: totals.igst,
          roundOff: totals.roundOff,
          totalMrp: items.reduce((sum, item) => sum + item.mrp * item.qty * item.packing, 0),
          gstRate: 12,
          stateOfSupply: customer.state,
          gstin: customer.gstin,
          mode: 'regular',
          type: 'sale',
          saleType: 'b2b',
          isFinalized: true,
          items: totals.items,
          firmId: firm._id,
        };
        invoices.push(invoice);

        if (amountPaid > 0) {
          const paidOn = new Date(Math.min(now.getTime(), date.getTime() + between(rng, 3, 20) * 86400000));
          payments.push({
            invoiceNo: invoice.invoiceNo,
            invoiceIndex: invoices.length - 1,
            type: 'receive',
            partyType: 'Customer',
            partyId: customer._id,
            partyName: customer.name,
            amount: amountPaid,
            date: paidOn,
            mode: pattern === 2 ? 'cash' : 'regular',
            paymentMethod: pattern === 2 ? 'Cash' : 'UPI',
            firmId: firm._id,
          });
        }
      }
    }

    const savedInvoices = await Invoice.insertMany(invoices);
    log(`Created ${savedInvoices.length} invoices across ${months} months`);

    const savedPayments = await Payment.insertMany(
      payments.map(payment => ({
        allocations: [
          {
            invoiceId: savedInvoices[payment.invoiceIndex]._id,
            invoiceNo: payment.invoiceNo,
            amountAllocated: payment.amount,
            amountApplied: payment.amount,
            allocatedAt: payment.date,
          },
        ],
        unallocatedAmount: 0,
        type: payment.type,
        partyType: payment.partyType,
        partyId: payment.partyId,
        partyName: payment.partyName,
        amount: payment.amount,
        date: payment.date,
        mode: payment.mode,
        paymentMethod: payment.paymentMethod,
        status: 'active',
        firmId: payment.firmId,
      }))
    );
    log(`Created ${savedPayments.length} receipts`);

    // The seed writes documents directly, so it applies the balances those documents imply
    // with the same function the posting services use. Without this the invoices are paid in
    // the list and zero in the dashboard, and the party screens show no outstanding at all.
    const customersById = new Map(customers.map(customer => [String(customer._id), customer]));
    for (const invoice of savedInvoices) {
      const customer = customersById.get(String(invoice.customerId));
      if (customer) {
        adjustPartyBalance(customer, { partyType: 'Customer', type: 'sale', mode: invoice.mode, amount: invoice.amount });
      }
    }
    for (const payment of savedPayments) {
      const customer = customersById.get(String(payment.partyId));
      if (customer) {
        adjustPartyBalance(customer, { partyType: 'Customer', type: 'receive', mode: payment.mode, amount: payment.amount });
      }
    }
    await Customer.bulkWrite(
      customers.map(customer => ({
        updateOne: {
          filter: { _id: customer._id },
          update: { $set: { regularBalance: customer.regularBalance || 0, cashBalance: customer.cashBalance || 0 } },
        },
      }))
    );

    return {
      skipped: false,
      firmId: String(firm._id),
      warehouseId: String(warehouse._id),
      products: products.length,
      batches: entries.length,
      customers: customers.length,
      vendors: vendors.length,
      rawMaterials: materials.length,
      manufacturingUnits: 1,
      invoices: savedInvoices.length,
      payments: savedPayments.length,
      months,
      invoicedTotal: round(savedInvoices.reduce((sum, invoice) => sum + invoice.amount, 0)),
    };
  });
}

/**
 * Removes what `seedDemo` created, matched by its marks, so a real customer who happens to be
 * called "Ravi Traders" is not swept up with the demo one.
 */
async function resetDemo() {
  // Every deletion matches on a mark, so nothing has to be read first: no ids to collect and
  // no read whose size is set by the data.
  const removed = {};
  removed.payments = (await Payment.deleteMany({ 'allocations.invoiceNo': { $regex: `^${MARKS.invoicePrefix}` } })).deletedCount || 0;
  removed.invoices = (await Invoice.deleteMany({ invoiceNo: { $regex: `^${MARKS.invoicePrefix}` } })).deletedCount || 0;
  removed.inventoryEntries = (await InventoryEntry.deleteMany({ batchNo: { $regex: `^${MARKS.batchPrefix}` } })).deletedCount || 0;
  removed.customers = (await Customer.deleteMany({ email: { $regex: `@${MARKS.emailDomain}$` } })).deletedCount || 0;
  removed.vendors = (await Vendor.deleteMany({ email: { $regex: `@${MARKS.emailDomain}$` } })).deletedCount || 0;
  removed.rawMaterials = (await RawMaterial.deleteMany({ sku: { $regex: `^${MARKS.materialPrefix}` } })).deletedCount || 0;
  removed.products = (await Product.deleteMany({ sku: { $regex: `^${MARKS.skuPrefix}` } })).deletedCount || 0;
  removed.warehouses = (await Warehouse.deleteMany({ name: { $in: [MARKS.warehouseName, `${MARKS.unitName} Production House`] } })).deletedCount || 0;
  removed.manufacturingUnits = (await ManufacturingUnit.deleteMany({ code: MARKS.unitCode })).deletedCount || 0;
  return removed;
}

module.exports = { seedDemo, resetDemo, isSeeded, MARKS, PRODUCTS, CUSTOMERS, VENDORS, RAW_MATERIALS };

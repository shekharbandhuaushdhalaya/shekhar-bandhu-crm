#!/usr/bin/env node
/**
 * Seeds a local database with one year of a mid-size distributor, for the load test.
 *
 * The seed writes tens of thousands of records, so it only ever runs against a local
 * database: localhost, 127.0.0.1, ::1, or an in-memory server this script starts itself.
 * That is a guard, not a suggestion — there is no flag that turns it off.
 *
 *   node scripts/seed-load.js --memory --hold
 *   node scripts/seed-load.js --uri mongodb://127.0.0.1:27017/loadtest
 *
 * It prints one JSON object on stdout: the URI, the sign-in credentials, the MR id the
 * visit scenario needs, and the row counts. With --hold and --memory the process stays
 * alive so the server can be pointed at the same in-memory database.
 */
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

// One year of a mid-size distributor: 400 chemists, 800 SKUs, 12,000 sale invoices and
// 6,000 field visits. Change them on the command line; the defaults are what
// docs/LOAD_TEST.md records as the dataset.
const DEFAULTS = Object.freeze({
  customers: 400,
  items: 800,
  invoices: 12000,
  visits: 6000,
  days: 365,
});

const DEFAULT_URI = 'mongodb://127.0.0.1:27017/loadtest';
const DEFAULT_EMAIL = 'loadtest@example.test';
const DEFAULT_PASSWORD = 'LoadTest-Password-1';
const DEFAULT_FIRM = 'Load Test Aushadhalaya';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

const COUNT_FLAGS = {
  '--customers': 'customers',
  '--items': 'items',
  '--invoices': 'invoices',
  '--visits': 'visits',
  '--days': 'days',
};

function parseMongoUri(uri) {
  const match = /^(mongodb(?:\+srv)?):\/\/(?:([^@/?#]*)@)?(\[[^\]]+\]|[^/:?#]+)(?::(\d+))?(?:\/([^?#]*))?/.exec(
    String(uri ?? '').trim()
  );
  if (!match) return null;
  return {
    scheme: match[1],
    credentials: match[2] || '',
    host: match[3].replace(/^\[|\]$/g, '').toLowerCase(),
    port: match[4] || '',
    database: match[5] || '',
  };
}

function assertLocalUri(uri) {
  const parsed = parseMongoUri(uri);
  if (!parsed) {
    // The URI is not echoed: a malformed one can still carry a password.
    throw new Error('refusing to seed: not a mongodb:// or mongodb+srv:// URI. Nothing was connected.');
  }
  if (!LOCAL_HOSTS.has(parsed.host)) {
    throw new Error(
      `refusing to seed ${parsed.host}: this seed writes ${DEFAULTS.invoices} invoices and ${DEFAULTS.visits} visits. ` +
        'Only localhost, 127.0.0.1, ::1 or --memory are allowed. Nothing was connected.'
    );
  }
  return parsed;
}

function parseArgs(argv) {
  const options = {
    uri: DEFAULT_URI,
    memory: false,
    replset: false,
    hold: false,
    email: DEFAULT_EMAIL,
    password: DEFAULT_PASSWORD,
    firmName: DEFAULT_FIRM,
    counts: { ...DEFAULTS },
  };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag === '--memory') {
      options.memory = true;
      continue;
    }
    if (flag === '--replset') {
      options.replset = true;
      continue;
    }
    if (flag === '--hold') {
      options.hold = true;
      continue;
    }
    if (flag === '--uri' || flag === '--email' || flag === '--password' || flag === '--firm') {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) throw new Error(`${flag} needs a value`);
      index += 1;
      if (flag === '--uri') options.uri = value;
      else if (flag === '--email') options.email = value;
      else if (flag === '--password') options.password = value;
      else options.firmName = value;
      continue;
    }
    if (COUNT_FLAGS[flag]) {
      const value = argv[index + 1];
      index += 1;
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed < 0) throw new Error(`${flag} needs a whole number, got ${value}`);
      options.counts[COUNT_FLAGS[flag]] = parsed;
      continue;
    }
    throw new Error(`unknown argument ${flag}`);
  }
  if (options.memory && argv.includes('--uri')) throw new Error('--memory and --uri are alternatives, not both');
  return options;
}

function dayWithin(daysAgo, now) {
  return new Date(now - Math.floor(Math.random() * daysAgo) * 24 * 60 * 60 * 1000);
}

async function seed({ uri, counts, email, password, firmName }) {
  const Firm = require('../models/Firm');
  const RolePermission = require('../models/RolePermission');
  const User = require('../models/User');
  const UserFirm = require('../models/UserFirm');
  const Customer = require('../models/Customer');
  const Product = require('../models/Product');
  const Invoice = require('../models/Invoice');
  const MrVisit = require('../models/MrVisit');
  const MedicalRepresentative = require('../models/MedicalRepresentative');
  const { runWithTenant } = require('../utils/tenantContext');

  await mongoose.connect(uri);
  // The guard above is the only thing standing between this line and a real database, so
  // it runs before the connection, not after it.
  await mongoose.connection.dropDatabase();

  const now = Date.now();
  const firm = await Firm.create({ name: firmName });
  // `owner` is not one of the built-in roles, so the User validator needs the row to exist
  // before the account can be created — and `authorize` reads it firm-scoped, so the row
  // carries the firm id or the wildcard never resolves.
  await RolePermission.create({ firmId: firm._id, role: 'owner', permissions: ['*'], label: 'Owner', isCustom: false });
  const user = await User.create({
    name: 'Load Test Owner',
    email,
    password: await bcrypt.hash(password, 10),
    role: 'owner',
    canAccessCash: true,
    mustChangePassword: false,
  });
  await UserFirm.create({ userId: user._id, firmId: firm._id, role: 'owner', isDefault: true, active: true });

  const result = await runWithTenant({ firmId: String(firm._id) }, async () => {
    const mr = await MedicalRepresentative.create({
      name: 'Load Test MR',
      phone: '9000000001',
      email: 'mr.loadtest@example.test',
      designation: 'Field Representative',
    });

    const customers = Array.from({ length: counts.customers }, (_, index) => ({
      firmId: firm._id,
      name: `Load Chemist ${String(index + 1).padStart(4, '0')}`,
      company: `Load Chemist ${index + 1}`,
      contactPerson: `Contact ${index + 1}`,
      phone: `9${String(100000000 + index).slice(0, 9)}`,
      city: 'Load City',
      state: 'Load State',
      customerType: 'gst',
      partySubType: 'retailer',
      customerSegment: 'b2b',
      createdAt: dayWithin(counts.days, now),
    }));
    const insertedCustomers = counts.customers ? await Customer.insertMany(customers) : [];

    const products = Array.from({ length: counts.items }, (_, index) => ({
      firmId: firm._id,
      name: `Load Product ${String(index + 1).padStart(4, '0')}`,
      sku: `LOAD-${String(index + 1).padStart(5, '0')}`,
      category: 'Load Category',
      unit: 'bottle',
      mrp: 100 + (index % 50),
      hsnCode: '30049099',
      createdAt: dayWithin(counts.days, now),
    }));
    const insertedProducts = counts.items ? await Product.insertMany(products) : [];

    const invoices = Array.from({ length: counts.invoices }, (_, index) => {
      const customer = insertedCustomers.length ? insertedCustomers[index % insertedCustomers.length] : null;
      const product = insertedProducts.length ? insertedProducts[index % insertedProducts.length] : null;
      const qty = 1 + (index % 10);
      const rate = 100 + (index % 50);
      return {
        firmId: firm._id,
        invoiceNo: `LOAD-SALE-${String(index + 1).padStart(7, '0')}`,
        type: 'sale',
        mode: 'regular',
        status: index % 3 === 0 ? 'paid' : 'unpaid',
        customerId: customer?._id || null,
        customerName: customer?.name || 'Load Walk-in',
        date: dayWithin(counts.days, now),
        amount: qty * rate,
        items: product
          ? [{ productId: product._id, name: product.name, qty, boxes: 0, packing: 1, rate }]
          : [],
      };
    });
    const insertedInvoices = counts.invoices ? await Invoice.insertMany(invoices) : [];

    const visits = Array.from({ length: counts.visits }, (_, index) => ({
      firmId: firm._id,
      mrId: mr._id,
      date: dayWithin(counts.days, now),
      doctorName: `Load Doctor ${String(index + 1).padStart(4, '0')}`,
      clinicName: 'Load Clinic',
      city: 'Load City',
      purpose: 'promotion',
      visitType: 'doctor',
      outcome: 'interested',
      notes: 'seeded for the load test',
    }));
    const insertedVisits = counts.visits ? await MrVisit.insertMany(visits) : [];

    return {
      firmId: String(firm._id),
      userId: String(user._id),
      mrId: String(mr._id),
      customers: insertedCustomers.length,
      items: insertedProducts.length,
      invoices: insertedInvoices.length,
      visits: insertedVisits.length,
    };
  });

  return { ...result, email, password, firmName };
}

async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  let memoryServer = null;
  let uri = options.uri;
  if (options.memory) {
    // The MR visit route opens a transaction, and a standalone mongod has none: a replica
    // set of one is the smallest local database that can run every measured flow.
    if (options.replset) {
      const { MongoMemoryReplSet } = require('mongodb-memory-server');
      memoryServer = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    } else {
      const { MongoMemoryServer } = require('mongodb-memory-server');
      memoryServer = await MongoMemoryServer.create();
    }
    uri = memoryServer.getUri('loadtest');
  }
  assertLocalUri(uri);

  const summary = await seed({ ...options, uri });
  process.stdout.write(`${JSON.stringify({ mongoUri: uri, ...summary }, null, 2)}\n`);

  if (options.hold && memoryServer) {
    process.stderr.write('holding the in-memory database open; press Ctrl+C to stop\n');
    await new Promise(() => {});
  }
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
  return summary;
}

if (require.main === module) {
  main().catch((err) => {
    process.stderr.write(`${err.message}\n`);
    process.exit(1);
  });
}

module.exports = { DEFAULTS, DEFAULT_URI, DEFAULT_EMAIL, DEFAULT_PASSWORD, LOCAL_HOSTS, parseMongoUri, assertLocalUri, parseArgs, seed, main };

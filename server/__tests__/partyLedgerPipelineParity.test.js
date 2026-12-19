const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const CreditNote = require('../models/CreditNote');
const { buildPartyLedger } = require('../services/partyLedgerService');
const { loadPartyLedger } = require('../services/partyLedgerPipeline');
const { runWithTenant } = require('../utils/tenantContext');

// Two implementations of the same statement: the pure JS specification and the
// aggregation that replaced the three unbounded reads. This test is what makes
// the duplication safe - it seeds a real database, runs both over the same
// documents, and fails on any difference in rows, order, balances or totals.
jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const otherFirmId = new mongoose.Types.ObjectId();
const customerId = new mongoose.Types.ObjectId();
const vendorId = new mongoose.Types.ObjectId();
const asFirm = fn => runWithTenant({ firmId }, fn);

const invoice = (overrides = {}) => ({
  invoiceNo: 'INV-1', type: 'sale', customerId, customerName: 'Acharya Pharmacy', date: new Date('2026-01-10T00:00:00.000Z'),
  amount: 1000, isFinalized: true, status: 'finalized', mode: 'regular',
  ...overrides,
});
const payment = (overrides = {}) => ({
  invoiceId: new mongoose.Types.ObjectId(), type: 'receive', partyType: 'Customer', partyId: customerId,
  partyName: 'Acharya Pharmacy',
  amount: 400, status: 'active', mode: 'regular', referenceNo: 'UTR-1',
  date: new Date('2026-01-20T00:00:00.000Z'),
  ...overrides,
});
const note = (overrides = {}) => ({
  noteNo: 'CN-1', type: 'credit_note', partyType: 'Customer', partyId: customerId, partyName: 'Acharya Pharmacy',
  totalAmount: 100, status: 'finalized', date: new Date('2026-01-25T00:00:00.000Z'),
  ...overrides,
});

// The three queries the route ran before the pipeline: they define the document
// set both implementations must agree on.
async function legacyLedger({ partyType, partyId, from = null, to = null, page = 1, limit = 50, includeCash = true }) {
  const id = new mongoose.Types.ObjectId(String(partyId));
  const invoiceFilter = partyType === 'Customer' ? { customerId: id, type: 'sale' } : { vendorId: id, type: 'purchase' };
  const paymentFilter = { partyType, partyId: id, status: { $ne: 'reversed' } };
  if (!includeCash) paymentFilter.mode = { $ne: 'cash' };
  const [invoices, payments, notes] = await Promise.all([
    Invoice.find({ ...invoiceFilter, isFinalized: true }).select('_id invoiceNo type date amount nettTotal mode status isFinalized').lean(),
    Payment.find(paymentFilter).select('_id type amount mode date status referenceNo').lean(),
    CreditNote.find({ partyType, partyId: id, status: 'finalized' }).select('_id type noteNo date totalAmount invoiceId status').lean(),
  ]);
  return buildPartyLedger({ partyType, partyId: id, invoices, payments, notes, from, to, page, limit, includeCash });
}

const compare = async options => {
  const expected = await asFirm(() => legacyLedger(options));
  const actual = await asFirm(() => loadPartyLedger(options));
  expect(actual).toEqual(expected);
  return actual;
};

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([Invoice.deleteMany({}), Payment.deleteMany({}), CreditNote.deleteMany({})]);
});

async function seedCustomer() {
  const cashInvoice = await asFirm(() => Invoice.create(invoice({ invoiceNo: 'INV-CASH', amount: 500, mode: 'cash', date: new Date('2026-02-05T00:00:00.000Z') })));
  await asFirm(() => Invoice.create(invoice({ invoiceNo: 'INV-CANCELLED', amount: 700, status: 'cancelled', date: new Date('2026-03-01T00:00:00.000Z') })));
  await asFirm(() => Invoice.create(invoice({ invoiceNo: 'INV-DRAFT', amount: 300, isFinalized: false, date: new Date('2026-04-01T00:00:00.000Z') })));
  await asFirm(() => Invoice.create(invoice({ invoiceNo: 'INV-PURCHASE', type: 'purchase', vendorId, amount: 250, date: new Date('2026-05-01T00:00:00.000Z') })));
  const regular = await asFirm(() => Invoice.create(invoice()));

  await asFirm(() => Payment.create(payment()));
  await asFirm(() => Payment.create(payment({ type: 'make', amount: 50, referenceNo: '', date: new Date('2026-03-10T00:00:00.000Z') })));
  await asFirm(() => Payment.create(payment({ amount: 100, mode: 'cash', date: new Date('2026-02-10T00:00:00.000Z') })));
  await asFirm(() => Payment.create(payment({ amount: 999, status: 'reversed', date: new Date('2026-04-10T00:00:00.000Z') })));

  await asFirm(() => CreditNote.create(note({ invoiceId: regular._id })));
  await asFirm(() => CreditNote.create(note({ noteNo: 'CN-CASH', totalAmount: 30, invoiceId: cashInvoice._id, date: new Date('2026-02-15T00:00:00.000Z') })));
  await asFirm(() => CreditNote.create(note({ noteNo: 'CN-DRAFT', totalAmount: 20, status: 'draft', date: new Date('2026-03-15T00:00:00.000Z') })));
  await asFirm(() => CreditNote.create(note({ noteNo: 'CN-ORPHAN', totalAmount: 10, invoiceId: new mongoose.Types.ObjectId(), date: new Date('2026-06-01T00:00:00.000Z') })));
}

describe('party ledger pipeline parity', () => {
  beforeEach(seedCustomer);

  test('customer statement with cash included matches the JS specification', async () => {
    const ledger = await compare({ partyType: 'Customer', partyId: customerId });
    expect(ledger.total).toBe(8);
    expect(ledger.closingBalance).toBe(910);
  });

  test('cash exclusion matches', async () => {
    const ledger = await compare({ partyType: 'Customer', partyId: customerId, includeCash: false });
    expect(ledger.total).toBe(5);
    expect(ledger.closingBalance).toBe(540);
  });

  test('a from date matches, including the opening balance', async () => {
    const ledger = await compare({ partyType: 'Customer', partyId: customerId, from: new Date('2026-02-01T00:00:00.000Z') });
    expect(ledger.openingBalance).toBe(500);
    expect(ledger.total).toBe(5);
  });

  test('a to date matches', async () => {
    const ledger = await compare({ partyType: 'Customer', partyId: customerId, to: new Date('2026-01-31T00:00:00.000Z') });
    expect(ledger.total).toBe(3);
    expect(ledger.closingBalance).toBe(500);
  });

  test('every page of a 3-per-page walk matches', async () => {
    for (const page of [1, 2, 3, 4]) {
      const ledger = await compare({ partyType: 'Customer', partyId: customerId, page, limit: 3 });
      expect(ledger.page).toBe(page);
    }
  });

  test('a vendor statement matches, debit notes included', async () => {
    // The Invoice schema has no nettTotal field, so a vendor line always falls
    // back to amount; the service's `nettTotal ?? amount` covers older rows only.
    await asFirm(() => Invoice.create(invoice({ invoiceNo: 'PUR-1', type: 'purchase', vendorId, customerId: undefined, amount: 840 })));
    await asFirm(() => Payment.create(payment({ type: 'make', partyType: 'Vendor', partyId: vendorId, amount: 340 })));
    await asFirm(() => CreditNote.create(note({ noteNo: 'DN-1', type: 'debit_note', partyType: 'Vendor', partyId: vendorId, totalAmount: 100, invoiceId: new mongoose.Types.ObjectId() })));
    const ledger = await compare({ partyType: 'Vendor', partyId: vendorId });
    expect(ledger.total).toBe(4);
    expect(ledger.closingBalance).toBe(850);
  });

  test('another firm\'s rows never enter the statement', async () => {
    await runWithTenant({ firmId: otherFirmId }, () => Invoice.create(invoice({ invoiceNo: 'OTHER-FIRM', amount: 5000 })));
    await runWithTenant({ firmId: otherFirmId }, () => Payment.create(payment({ amount: 5000 })));
    await runWithTenant({ firmId: otherFirmId }, () => CreditNote.create(note({ noteNo: 'OTHER-CN', totalAmount: 5000 })));
    const ledger = await compare({ partyType: 'Customer', partyId: customerId });
    expect(ledger.total).toBe(8);
    expect(ledger.entries.some(entry => entry.documentNo === 'OTHER-FIRM')).toBe(false);
  });

  test('an empty statement is a zero statement, not a crash', async () => {
    await Promise.all([Invoice.deleteMany({}), Payment.deleteMany({}), CreditNote.deleteMany({})]);
    const ledger = await compare({ partyType: 'Customer', partyId: customerId });
    expect(ledger).toMatchObject({ total: 0, openingBalance: 0, closingBalance: 0, totalPages: 0, entries: [] });
  });
});

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-tds-posting-jwt-secret-123456789';

const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const { runWithTenant } = require('../utils/tenantContext');

const Firm = require('../models/Firm');
const Vendor = require('../models/Vendor');
const Invoice = require('../models/Invoice');
const JournalEntry = require('../models/JournalEntry');
const LedgerAccount = require('../models/LedgerAccount');

const { createPaymentAndAllocate, reversePayment } = require('../services/paymentPostingService');

const MAKER_ID = '507f1f77bcf86cd799439011';
const CHECKER_ID = '507f1f77bcf86cd799439012';

let replSet;
let firm;
let vendor;
let invoice;

const asFirm = work => runWithTenant({ firmId: String(firm._id), userId: MAKER_ID }, work);

function pay(extra = {}) {
  return asFirm(() => createPaymentAndAllocate({
    paymentData: {
      type: 'make',
      partyType: 'Vendor',
      partyId: String(vendor._id),
      partyName: 'Shed Repairs',
      amount: 900,
      mode: 'regular',
      paymentMethod: 'Bank Transfer',
      date: new Date('2026-01-15'),
      createdByUserId: MAKER_ID,
      createdByName: 'Finance Maker',
      ...extra,
    },
    allocations: [{ invoiceId: String(invoice._id), amountApplied: 1000 }],
  }));
}

async function ledgerLines() {
  return asFirm(async () => {
    // Reversed originals stay in the books alongside their reversal, as an auditor expects.
    const entries = await JournalEntry.find({}).lean();
    return entries.flatMap(entry => (entry.lines || []).map(line => ({
      code: line.accountCode,
      // A reversal entry carries the opposite sign, so a reversed payment nets to zero here.
      debit: Number(line.debitMinor || 0) / 100,
      credit: Number(line.creditMinor || 0) / 100,
      sourceType: entry.sourceType,
    })));
  });
}

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(replSet.getUri());
}, 90000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

beforeEach(async () => {
  await mongoose.connection.dropDatabase();
  await LedgerAccount.syncIndexes();
  await JournalEntry.syncIndexes();
  firm = await Firm.create({ name: 'Shekhar Bandhu', active: true });
  await asFirm(async () => {
    vendor = await Vendor.create({ name: 'Shed Repairs', company: 'Shed Repairs', pan: 'AAACS1234A', tdsSection: '194C', regularBalance: 1000 });
    invoice = await Invoice.create({
      type: 'purchase',
      invoiceNo: 'P-1',
      supplierName: 'Shed Repairs',
      vendorId: vendor._id,
      amount: 1000,
      amountPaid: 0,
      dueDate: new Date('2026-01-20'),
      date: new Date('2026-01-10'),
      mode: 'regular',
      isFinalized: true,
      status: 'unpaid',
    });
  });
});

describe('a vendor payment that withholds TDS', () => {
  test('settles the bill in full while only the net leaves the bank', async () => {
    const { payment } = await pay({ tdsAmount: 100, tdsSection: '194C', tdsRate: 0.02, tdsPan: 'AAACS1234A' });

    expect(payment.amount).toBe(900);
    expect(payment.tdsAmount).toBe(100);
    expect(payment.settledAmount).toBe(1000);
    expect(payment.status).toBe('active');

    const settledInvoice = await asFirm(() => Invoice.findById(invoice._id).lean());
    expect(settledInvoice.amountPaid).toBe(1000);
    expect(settledInvoice.status).toBe('paid');

    const settledVendor = await asFirm(() => Vendor.findById(vendor._id).lean());
    expect(settledVendor.regularBalance).toBe(0);
  });

  test('the ledger clears the vendor, pays the bank the net and parks the rest in TDS payable', async () => {
    await pay({ tdsAmount: 100, tdsSection: '194C', tdsRate: 0.02, tdsPan: 'AAACS1234A' });

    const lines = await ledgerLines();
    const accounts = await asFirm(() => LedgerAccount.find({ systemKey: { $in: ['creditors', 'bank', 'tds_payable'] } }).lean());
    const code = key => accounts.find(account => account.systemKey === key).code;
    const byKey = key => lines.filter(line => line.code === code(key));
    expect(byKey('creditors').reduce((sum, line) => sum + line.debit, 0)).toBe(1000);
    expect(byKey('bank').reduce((sum, line) => sum + line.credit, 0)).toBe(900);
    expect(byKey('tds_payable').reduce((sum, line) => sum + line.credit, 0)).toBe(100);

    const debit = lines.reduce((sum, line) => sum + line.debit, 0);
    const credit = lines.reduce((sum, line) => sum + line.credit, 0);
    expect(Math.round(debit * 100)).toBe(Math.round(credit * 100));
  });

  test('a payment with no TDS writes no TDS line at all', async () => {
    await pay({ amount: 1000 });

    const lines = await ledgerLines();
    const accounts = await asFirm(() => LedgerAccount.find({ systemKey: { $in: ['bank', 'tds_payable'] } }).lean());
    const code = key => accounts.find(account => account.systemKey === key)?.code;
    expect(lines.filter(line => line.code === code('tds_payable')).reduce((sum, line) => sum + line.credit, 0)).toBe(0);
    expect(lines.filter(line => line.code === code('bank')).reduce((sum, line) => sum + line.credit, 0)).toBe(1000);
  });

  test('TDS cannot be withheld from a receipt', async () => {
    await expect(pay({ type: 'receive', tdsAmount: 100 })).rejects.toMatchObject({ code: 'TDS_ONLY_ON_VENDOR_PAYMENT' });
  });

  test('a negative deduction is refused', async () => {
    await expect(pay({ tdsAmount: -10 })).rejects.toMatchObject({ code: 'INVALID_TDS_AMOUNT' });
  });

  test('more than the settlement cannot be allocated', async () => {
    await expect(pay({ amount: 800, tdsAmount: 100 })).rejects.toMatchObject({ code: 'ALLOCATION_EXCEEDS_PAYMENT' });
  });

  test('reversing a withheld payment puts the vendor balance and the TDS payable back', async () => {
    const { payment } = await pay({ tdsAmount: 100, tdsSection: '194C', tdsRate: 0.02, tdsPan: 'AAACS1234A' });

    await asFirm(() => reversePayment(String(payment._id), { id: CHECKER_ID, name: 'Finance Head' }, 'Vendor disputed the withhold'));

    const restored = await asFirm(() => Vendor.findById(vendor._id).lean());
    expect(restored.regularBalance).toBe(1000);
    const reopened = await asFirm(() => Invoice.findById(invoice._id).lean());
    expect(reopened.amountPaid).toBe(0);

    const accounts = await asFirm(() => LedgerAccount.find({ systemKey: { $in: ['creditors', 'bank', 'tds_payable'] } }).lean());
    const code = key => accounts.find(account => account.systemKey === key).code;
    const net = key => lines.filter(line => line.code === code(key)).reduce((sum, line) => sum + line.credit - line.debit, 0);
    const lines = await ledgerLines();
    expect(net('tds_payable')).toBe(0);
    expect(net('creditors')).toBe(0);
    expect(net('bank')).toBe(0);
  });
});

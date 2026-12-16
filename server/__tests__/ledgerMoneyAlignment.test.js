const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const LedgerAccount = require('../models/LedgerAccount');
const JournalEntry = require('../models/JournalEntry');
const LedgerPeriod = require('../models/LedgerPeriod');
const ledger = require('../services/ledgerService');
const posting = require('../services/documentPostingService');
const { ACCOUNTS } = require('../migrations/chartOfAccounts');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);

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
    LedgerAccount.deleteMany({}),
    JournalEntry.deleteMany({}),
    LedgerPeriod.deleteMany({}),
  ]);
  await asFirm(() => LedgerAccount.insertMany(ACCOUNTS.map(account => ({ ...account }))));
});

const debitOf = (entry, code) => entry.lines.find(line => line.accountCode === code)?.debitMinor || 0;
const creditOf = (entry, code) => entry.lines.find(line => line.accountCode === code)?.creditMinor || 0;

describe('toMinor', () => {
  test('rounds half up on the rupees that were written, not on the binary approximation', () => {
    // 1.005 * 100 is 100.49999999999999 in binary and used to round down to 100 paise.
    expect(ledger.toMinor(1.005)).toBe(101);
    expect(ledger.toMinor(0.615)).toBe(62);
    expect(ledger.toMinor(2.675)).toBe(268);
  });

  test('leaves amounts that are already whole paise alone', () => {
    expect(ledger.toMinor(1234.56)).toBe(123456);
    expect(ledger.toMinor(0.1)).toBe(10);
    expect(ledger.toMinor(0)).toBe(0);
  });

  test('still rejects a non-number', () => {
    expect(() => ledger.toMinor('abc')).toThrow(expect.objectContaining({ code: 'AMOUNT_INVALID' }));
  });
});

describe('document totals equal journal totals to the paisa', () => {
  test('a sale invoice posts the gross, the net and the GST split exactly', async () => {
    const invoice = {
      _id: new mongoose.Types.ObjectId(), invoiceNo: 'INV-1', date: '2026-04-01',
      amount: 118000, cgst: 9000, sgst: 9000, igst: 0, tcsAmount: 0,
    };
    const { entry, roundingMinor } = await asFirm(() => posting.postSaleInvoice({ invoice }));
    expect(roundingMinor).toBe(0);
    expect(debitOf(entry, '1110')).toBe(ledger.toMinor(118000));
    expect(creditOf(entry, '4010')).toBe(ledger.toMinor(100000));
    expect(creditOf(entry, '2021')).toBe(ledger.toMinor(9000));
    expect(creditOf(entry, '2022')).toBe(ledger.toMinor(9000));
    expect(entry.totalMinor).toBe(ledger.toMinor(118000));
  });

  test('a three-decimal amount keeps its paisa through the whole entry', async () => {
    const invoice = {
      _id: new mongoose.Types.ObjectId(), invoiceNo: 'INV-2', date: '2026-04-01',
      amount: 1.005, cgst: 0, sgst: 0, igst: 0, tcsAmount: 0,
    };
    const { entry } = await asFirm(() => posting.postSaleInvoice({ invoice }));
    expect(entry.totalMinor).toBe(101);
    expect(debitOf(entry, '1110')).toBe(101);
    expect(creditOf(entry, '4010')).toBe(101);
  });

  test('a purchase invoice credits the vendor exactly what the document says', async () => {
    const invoice = {
      _id: new mongoose.Types.ObjectId(), invoiceNo: 'PINV-1', date: '2026-04-01',
      amount: 2360, cgst: 180, sgst: 180, igst: 0,
      items: [{ itemType: 'finished', qty: 20, rate: 100 }],
    };
    const { entry, roundingMinor } = await asFirm(() => posting.postPurchaseInvoice({ invoice }));
    expect(roundingMinor).toBe(0);
    expect(creditOf(entry, '2010')).toBe(ledger.toMinor(2360));
    expect(debitOf(entry, '1230')).toBe(ledger.toMinor(2000));
  });

  test('a receipt and a payment move exactly the amount given', async () => {
    const receipt = await asFirm(() => posting.postPayment({
      payment: { _id: new mongoose.Types.ObjectId(), type: 'receive', amount: 5000.55, mode: 'bank', partyName: 'A' },
    }));
    expect(debitOf(receipt.entry, '1020')).toBe(ledger.toMinor(5000.55));

    const payment = await asFirm(() => posting.postPayment({
      payment: { _id: new mongoose.Types.ObjectId(), type: 'pay', amount: 1200.25, mode: 'cash', partyName: 'B' },
    }));
    expect(creditOf(payment.entry, '1010')).toBe(ledger.toMinor(1200.25));
  });

  test('every entry the posting service writes balances', async () => {
    const entries = await asFirm(async () => {
      await posting.postSaleInvoice({
        invoice: { _id: new mongoose.Types.ObjectId(), invoiceNo: 'I', date: '2026-04-01', amount: 999.99, cgst: 76.27, sgst: 76.27 },
      });
      await posting.postPurchaseInvoice({
        invoice: { _id: new mongoose.Types.ObjectId(), invoiceNo: 'P', date: '2026-04-01', amount: 777.77, cgst: 59.31, sgst: 59.31, items: [{ itemType: 'packaging', qty: 3, rate: 219.7166666 }] },
      });
      return JournalEntry.find({}).lean();
    });
    expect(entries.length).toBe(2);
    for (const entry of entries) {
      const debit = entry.lines.reduce((sum, line) => sum + line.debitMinor, 0);
      const credit = entry.lines.reduce((sum, line) => sum + line.creditMinor, 0);
      expect(debit).toBe(credit);
    }
  });
});

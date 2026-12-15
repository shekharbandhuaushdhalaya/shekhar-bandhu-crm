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

const invoice = (overrides = {}) => ({
  _id: new mongoose.Types.ObjectId(),
  invoiceNo: 'INV-100',
  date: '2026-04-01',
  amount: 118000,
  cgst: 9000,
  sgst: 9000,
  igst: 0,
  tcsAmount: 0,
  mode: 'regular',
  ...overrides,
});

const lines = (entry) => entry.lines.map(line => [line.accountCode, line.debitMinor, line.creditMinor]);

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

describe('sale invoice', () => {
  test('posts debtors, sales and the GST split in paise', async () => {
    const { entry } = await asFirm(() => posting.postSaleInvoice({ invoice: invoice() }));
    expect(lines(entry)).toEqual([
      ['1110', 11800000, 0],
      ['4010', 0, 10000000],
      ['2021', 0, 900000],
      ['2022', 0, 900000],
    ]);
    expect(entry.totalMinor).toBe(11800000);
  });

  test('keeps TCS payable separate from output tax', async () => {
    const { entry } = await asFirm(() => posting.postSaleInvoice({ invoice: invoice({ amount: 118500, tcsAmount: 500 }) }));
    const tcs = entry.lines.find(line => line.accountCode === '2070');
    expect(tcs.creditMinor).toBe(50000);
    expect(entry.lines.find(line => line.accountCode === '1110').debitMinor).toBe(11850000);
  });

  test('a document whose parts do not add up still balances, and sales takes the difference', async () => {
    const { entry, roundingMinor } = await asFirm(() => posting.postSaleInvoice({
      invoice: invoice({ amount: 118000, cgst: 9000, sgst: 9000, igst: 4000 }),
    }));
    expect(roundingMinor).toBe(0);
    expect(entry.lines.find(line => line.accountCode === '4010').creditMinor).toBe(11800000 - 2200000);
    const tb = await asFirm(() => ledger.trialBalance({}));
    expect(tb.balanced).toBe(true);
  });

  test('a retried post returns the same entry instead of a second one', async () => {
    const doc = invoice();
    const first = await asFirm(() => posting.postSaleInvoice({ invoice: doc }));
    const second = await asFirm(() => posting.postSaleInvoice({ invoice: doc }));
    expect(second.replayed).toBe(true);
    expect(second.entry._id.toString()).toBe(first.entry._id.toString());
    expect(await asFirm(() => JournalEntry.countDocuments({}))).toBe(1);
  });

  test('the statements read straight off the posted invoice', async () => {
    await asFirm(() => posting.postSaleInvoice({ invoice: invoice() }));
    const pnl = await asFirm(() => ledger.profitAndLoss({}));
    const sheet = await asFirm(() => ledger.balanceSheet({}));
    expect(pnl.incomeMinor).toBe(10000000);
    expect(sheet.liabilities.find(row => row.code === '2020').amountMinor).toBe(1800000);
    expect(sheet.balanced).toBe(true);
  });

  test('a closed period refuses to accept the invoice journal', async () => {
    await asFirm(() => LedgerPeriod.create({ lockedThrough: new Date('2026-03-31T23:59:59Z') }));
    await expect(asFirm(() => posting.postSaleInvoice({ invoice: invoice({ date: '2026-03-20' }) })))
      .rejects.toMatchObject({ code: 'PERIOD_LOCKED' });
    expect(await asFirm(() => JournalEntry.countDocuments({}))).toBe(0);
  });
});

describe('purchase invoice', () => {
  test('splits the taxable value across stock by item type', async () => {
    const { entry } = await asFirm(() => posting.postPurchaseInvoice({
      invoice: invoice({
        invoiceNo: 'PUR-1',
        amount: 118000,
        cgst: 9000,
        sgst: 9000,
        items: [
          { itemType: 'product', qty: 60, rate: 1000 },
          { itemType: 'raw_material', qty: 40, rate: 1000 },
        ],
      }),
    }));
    const stock = entry.lines.filter(line => ['1210', '1220', '1230', '5010'].includes(line.accountCode));
    expect(stock.map(line => line.accountCode)).toEqual(['1230', '1210']);
    expect(stock.reduce((sum, line) => sum + line.debitMinor, 0)).toBe(10000000);
    expect(entry.lines.find(line => line.accountCode === '2010').creditMinor).toBe(11800000);
  });

  test('input tax lands on the reclaimable accounts, not on stock', async () => {
    const { entry } = await asFirm(() => posting.postPurchaseInvoice({ invoice: invoice({ amount: 118000 }) }));
    expect(lines(entry)).toEqual([
      ['1230', 10000000, 0],
      ['1301', 900000, 0],
      ['1302', 900000, 0],
      ['2010', 0, 11800000],
    ]);
  });
});

describe('payments', () => {
  const payment = (overrides = {}) => ({
    _id: new mongoose.Types.ObjectId(),
    type: 'receive',
    partyType: 'Customer',
    partyName: 'Vaidya Traders',
    amount: 118000,
    mode: 'regular',
    paymentMethod: 'UPI',
    date: '2026-04-05',
    ...overrides,
  });

  test('a receipt clears the debtor through the bank', async () => {
    const { entry } = await asFirm(() => posting.postPayment({ payment: payment() }));
    expect(lines(entry)).toEqual([['1020', 11800000, 0], ['1110', 0, 11800000]]);
  });

  test('a cash receipt goes to cash in hand', async () => {
    const { entry } = await asFirm(() => posting.postPayment({ payment: payment({ mode: 'cash' }) }));
    expect(lines(entry)).toEqual([['1010', 11800000, 0], ['1110', 0, 11800000]]);
  });

  test('a vendor payment debits creditors', async () => {
    const { entry } = await asFirm(() => posting.postPayment({
      payment: payment({ type: 'make', partyType: 'Vendor', paymentMethod: 'Bank Transfer' }),
    }));
    expect(lines(entry)).toEqual([['2010', 11800000, 0], ['1020', 0, 11800000]]);
  });

  test('a gateway settlement sits in clearing until the bank pays out', async () => {
    const { entry } = await asFirm(() => posting.postPayment({ payment: payment({ partyType: 'Clearing' }) }));
    expect(lines(entry)).toEqual([['1020', 11800000, 0], ['1320', 0, 11800000]]);
  });
});

describe('sales return', () => {
  test('a credit note reverses revenue and output tax', async () => {
    const { entry } = await asFirm(() => posting.postSalesReturn({
      salesReturn: { _id: new mongoose.Types.ObjectId(), returnNo: 'SR-1', postedAt: '2026-04-10' },
      totals: { baseAmount: 10000, cgst: 900, sgst: 900, igst: 0, totalAmount: 11800 },
    }));
    expect(lines(entry)).toEqual([
      ['4020', 1000000, 0],
      ['2021', 90000, 0],
      ['2022', 90000, 0],
      ['1110', 0, 1180000],
    ]);
  });

  test('a return without money attached posts nothing', async () => {
    const result = await asFirm(() => posting.postSalesReturn({
      salesReturn: { _id: new mongoose.Types.ObjectId(), returnNo: 'SR-2' },
      totals: { totalAmount: 0 },
    }));
    expect(result).toBeNull();
  });
});

describe('reversal', () => {
  test('reversing a document posts the mirror and keeps the original', async () => {
    const doc = invoice();
    const { entry } = await asFirm(() => posting.postSaleInvoice({ invoice: doc }));
    const reversal = await asFirm(() => posting.reverseDocument({
      sourceType: 'invoice', sourceId: doc._id, reason: 'Wrong customer',
    }));
    expect(reversal.lines.find(line => line.accountCode === '1110').creditMinor).toBe(11800000);

    const original = await asFirm(() => JournalEntry.findById(entry._id).lean());
    expect(original.status).toBe('reversed');

    const pnl = await asFirm(() => ledger.profitAndLoss({}));
    expect(pnl.incomeMinor).toBe(0);
  });

  test('a document with no journal is not an error to reverse', async () => {
    const result = await asFirm(() => posting.reverseDocument({
      sourceType: 'invoice', sourceId: new mongoose.Types.ObjectId(), reason: 'legacy',
    }));
    expect(result).toBeNull();
  });

  test('reversing twice does nothing the second time', async () => {
    const doc = invoice();
    await asFirm(() => posting.postSaleInvoice({ invoice: doc }));
    await asFirm(() => posting.reverseDocument({ sourceType: 'invoice', sourceId: doc._id, reason: 'once' }));
    const second = await asFirm(() => posting.reverseDocument({ sourceType: 'invoice', sourceId: doc._id, reason: 'twice' }));
    expect(second).toBeNull();
  });
});

describe('self healing chart', () => {
  test('a firm with no chart gets one on first post', async () => {
    await asFirm(() => LedgerAccount.deleteMany({}));
    const { entry } = await asFirm(() => posting.postSaleInvoice({ invoice: invoice() }));
    expect(entry.totalMinor).toBe(11800000);
    expect(await asFirm(() => LedgerAccount.countDocuments({}))).toBe(ACCOUNTS.length);
  });

  test('a renamed account code still receives the posting', async () => {
    await asFirm(() => LedgerAccount.updateOne({ systemKey: 'debtors' }, { $set: { code: '1199' } }));
    const { entry } = await asFirm(() => posting.postSaleInvoice({ invoice: invoice() }));
    expect(entry.lines[0].accountCode).toBe('1199');
  });
});

describe('general expense', () => {
  const expense = (overrides = {}) => ({
    _id: new mongoose.Types.ObjectId(),
    expenseNo: 'EXP/26-27/00001',
    title: 'March rent',
    category: 'rent',
    amount: 25000,
    date: '2026-04-05',
    paymentMode: 'bank_transfer',
    vendorName: 'Sharma Properties',
    ...overrides,
  });

  test('debits the category account and credits the bank', async () => {
    const { entry } = await asFirm(() => posting.postGeneralExpense({ expense: expense() }));
    expect(lines(entry)).toEqual([
      ['5320', 2500000, 0],
      ['1020', 0, 2500000],
    ]);
    expect(entry.sourceType).toBe('expense');
  });

  test('cash expenses leave the till, not the bank', async () => {
    const { entry } = await asFirm(() => posting.postGeneralExpense({ expense: expense({ paymentMode: 'cash' }) }));
    expect(entry.lines[1].accountCode).toBe('1010');
  });

  test('an unknown category lands on miscellaneous rather than blocking the post', async () => {
    const { entry } = await asFirm(() => posting.postGeneralExpense({ expense: expense({ category: 'subscriptions' }) }));
    expect(entry.lines[0].accountCode).toBe('5400');
  });

  test('a zero expense posts nothing', async () => {
    expect(await asFirm(() => posting.postGeneralExpense({ expense: expense({ amount: 0 }) }))).toBeNull();
  });
});

describe('credit and debit notes', () => {
  const note = (overrides = {}) => ({
    _id: new mongoose.Types.ObjectId(),
    noteNo: 'CN-000001',
    type: 'credit_note',
    partyType: 'Customer',
    date: '2026-04-06',
    baseAmount: 10000,
    cgst: 900,
    sgst: 900,
    totalAmount: 11800,
    ...overrides,
  });

  test('a customer credit note takes revenue, output tax and the debtor back down', async () => {
    const { entry } = await asFirm(() => posting.postNote({ note: note() }));
    expect(lines(entry)).toEqual([
      ['4020', 1000000, 0],
      ['2021', 90000, 0],
      ['2022', 90000, 0],
      ['1110', 0, 1180000],
    ]);
    expect(entry.sourceType).toBe('credit_note');
  });

  test('a customer debit note puts the charge back on the customer', async () => {
    const { entry } = await asFirm(() => posting.postNote({ note: note({ type: 'debit_note', noteNo: 'DN-000001' }) }));
    expect(lines(entry)).toEqual([
      ['1110', 1180000, 0],
      ['4010', 0, 1000000],
      ['2021', 0, 90000],
      ['2022', 0, 90000],
    ]);
    expect(entry.sourceType).toBe('debit_note');
  });

  test('a vendor debit note clears the creditor and gives back the input credit', async () => {
    const { entry } = await asFirm(() => posting.postNote({
      note: note({ type: 'debit_note', partyType: 'Vendor', noteNo: 'DN-000002' }),
    }));
    expect(lines(entry)).toEqual([
      ['2010', 1180000, 0],
      ['5030', 0, 1000000],
      ['1301', 0, 90000],
      ['1302', 0, 90000],
    ]);
  });

  test('a note without a taxable value falls back to the gross less tax', async () => {
    const { entry } = await asFirm(() => posting.postNote({ note: note({ baseAmount: undefined }) }));
    expect(entry.lines[0].debitMinor).toBe(1000000);
  });

  test('posting the same note twice replays instead of doubling it', async () => {
    const doc = note();
    await asFirm(() => posting.postNote({ note: doc }));
    const second = await asFirm(() => posting.postNote({ note: doc }));
    expect(second.replayed).toBe(true);
    expect(await asFirm(() => JournalEntry.countDocuments({ sourceType: 'credit_note' }))).toBe(1);
  });
});

describe('field expense claim', () => {
  const claim = (overrides = {}) => ({
    _id: new mongoose.Types.ObjectId(),
    date: '2026-04-07',
    category: 'travel',
    amount: 1200,
    description: 'Mumbai territory visits',
    ...overrides,
  });

  test('debits field expenses and credits the bank', async () => {
    const { entry } = await asFirm(() => posting.postMrExpense({ expense: claim() }));
    expect(lines(entry)).toEqual([
      ['5230', 120000, 0],
      ['1020', 0, 120000],
    ]);
    expect(entry.sourceType).toBe('mr_expense');
  });

  test('reversing the claim takes it back off the books', async () => {
    const doc = claim();
    await asFirm(() => posting.postMrExpense({ expense: doc }));
    await asFirm(() => posting.reverseDocument({ sourceType: 'mr_expense', sourceId: doc._id, reason: 'claim withdrawn' }));

    const live = await asFirm(() => JournalEntry.find({ sourceType: 'mr_expense', status: 'posted' }).lean());
    expect(live).toHaveLength(0);
  });
});

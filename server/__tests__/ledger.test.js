const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const LedgerAccount = require('../models/LedgerAccount');
const JournalEntry = require('../models/JournalEntry');
const LedgerPeriod = require('../models/LedgerPeriod');
const ledger = require('../services/ledgerService');
const { ACCOUNTS } = require('../migrations/chartOfAccounts');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  // Production builds these at boot; without them the concurrency tests race on nothing.
  await Promise.all([JournalEntry.createIndexes(), LedgerPeriod.createIndexes(), LedgerAccount.createIndexes()]);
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

const sale = (amountMinor, date = '2026-04-01') => ({
  date,
  narration: 'Invoice INV-1',
  sourceType: 'invoice',
  sourceId: 'inv-1',
  lines: [
    { accountCode: '1110', debitMinor: amountMinor },
    { accountCode: '4010', creditMinor: amountMinor },
  ],
});

describe('posting', () => {
  test('a balanced entry posts and is readable back', async () => {
    const { entry, replayed } = await asFirm(() => ledger.postJournal(sale(118000)));
    expect(replayed).toBe(false);
    expect(entry.entryNo).toBe('JV-2026-00001');
    expect(entry.totalMinor).toBe(118000);
    expect(entry.hash).toHaveLength(64);
    const stored = await asFirm(() => JournalEntry.findById(entry._id).lean());
    expect(stored.lines[0].accountName).toBe('Sundry debtors');
  });

  test('an unbalanced entry is refused with both totals', async () => {
    await expect(asFirm(() => ledger.postJournal({
      date: '2026-04-01',
      lines: [
        { accountCode: '1110', debitMinor: 100000 },
        { accountCode: '4010', creditMinor: 99999 },
      ],
    }))).rejects.toMatchObject({ code: 'JOURNAL_UNBALANCED', status: 422, details: { debitMinor: 100000, creditMinor: 99999 } });
  });

  test('the same source document cannot post twice', async () => {
    const first = await asFirm(() => ledger.postJournal(sale(50000)));
    const second = await asFirm(() => ledger.postJournal(sale(50000)));
    expect(second.replayed).toBe(true);
    expect(second.entry._id.toString()).toBe(first.entry._id.toString());
    expect(await asFirm(() => JournalEntry.countDocuments({}))).toBe(1);
  });

  test('a line cannot be both a debit and a credit, nor empty', async () => {
    await expect(asFirm(() => ledger.postJournal({
      date: '2026-04-01',
      lines: [{ accountCode: '1110', debitMinor: 10, creditMinor: 10 }, { accountCode: '4010', creditMinor: 10 }],
    }))).rejects.toMatchObject({ code: 'LINE_TWO_SIDED' });
    await expect(asFirm(() => ledger.postJournal({
      date: '2026-04-01',
      lines: [{ accountCode: '1110' }, { accountCode: '4010' }],
    }))).rejects.toMatchObject({ code: 'LINE_EMPTY' });
  });

  test('an unknown account is named in the error', async () => {
    await expect(asFirm(() => ledger.postJournal({
      date: '2026-04-01',
      lines: [{ accountCode: '9999', debitMinor: 100 }, { accountCode: '4010', creditMinor: 100 }],
    }))).rejects.toMatchObject({ code: 'ACCOUNT_UNKNOWN' });
  });

  test('nothing may be posted to a group account', async () => {
    await expect(asFirm(() => ledger.postJournal({
      date: '2026-04-01',
      lines: [{ accountCode: '4000', debitMinor: 100 }, { accountCode: '4010', creditMinor: 100 }],
    }))).rejects.toMatchObject({ code: 'ACCOUNT_IS_GROUP' });
  });

  test('a closed period refuses new postings, including back-dated ones', async () => {
    await asFirm(() => LedgerPeriod.create({ lockedThrough: new Date('2026-03-31T23:59:59Z') }));
    await expect(asFirm(() => ledger.postJournal(sale(1000, '2026-03-15'))))
      .rejects.toMatchObject({ code: 'PERIOD_LOCKED', status: 409 });
    const { entry } = await asFirm(() => ledger.postJournal(sale(1000, '2026-04-01')));
    expect(entry.status).toBe('posted');
  });
});

describe('reversal', () => {
  test('a reversal mirrors the entry and leaves the original intact', async () => {
    const { entry } = await asFirm(() => ledger.postJournal(sale(118000)));
    const reversal = await asFirm(() => ledger.reverseJournal(entry._id, { reason: 'Wrong customer' }));

    expect(reversal.lines.map(line => [line.accountCode, line.debitMinor, line.creditMinor]))
      .toEqual([['1110', 0, 118000], ['4010', 118000, 0]]);

    const original = await asFirm(() => JournalEntry.findById(entry._id).lean());
    expect(original.status).toBe('reversed');
    expect(original.voidReason).toBe('Wrong customer');
    expect(original.lines[0].debitMinor).toBe(118000);

    const tb = await asFirm(() => ledger.trialBalance({}));
    expect(tb.balanced).toBe(true);
    expect(tb.rows.every(row => row.debitMinor === 0 && row.creditMinor === 0)).toBe(true);
  });

  test('an entry cannot be reversed twice', async () => {
    const { entry } = await asFirm(() => ledger.postJournal(sale(100)));
    await asFirm(() => ledger.reverseJournal(entry._id, { reason: 'first' }));
    await expect(asFirm(() => ledger.reverseJournal(entry._id, { reason: 'second' })))
      .rejects.toMatchObject({ code: 'ENTRY_REVERSED', status: 409 });
  });

  test('a reversed entry no longer counts in the statements', async () => {
    const { entry } = await asFirm(() => ledger.postJournal(sale(118000)));
    await asFirm(() => ledger.reverseJournal(entry._id, { reason: 'test' }));
    const pnl = await asFirm(() => ledger.profitAndLoss({}));
    expect(pnl.incomeMinor).toBe(0);
    expect(pnl.netProfitMinor).toBe(0);
  });
});

describe('statements', () => {
  const seedTradingYear = async () => {
    await asFirm(() => ledger.postJournal({
      date: '2026-04-05', narration: 'Credit sale', sourceType: 'invoice', sourceId: 'inv-2',
      lines: [
        { accountCode: '1110', debitMinor: 236000 },
        { accountCode: '4010', creditMinor: 200000 },
        { accountCode: '2021', creditMinor: 18000 },
        { accountCode: '2022', creditMinor: 18000 },
      ],
    }));
    await asFirm(() => ledger.postJournal({
      date: '2026-04-10', narration: 'Purchase on credit', sourceType: 'purchase', sourceId: 'po-1',
      lines: [
        { accountCode: '1210', debitMinor: 100000 },
        { accountCode: '1301', debitMinor: 12000 },
        { accountCode: '1302', debitMinor: 6000 },
        { accountCode: '2010', creditMinor: 118000 },
      ],
    }));
    await asFirm(() => ledger.postJournal({
      date: '2026-04-12', narration: 'Freight paid', sourceType: 'payment', sourceId: 'pay-1',
      lines: [
        { accountCode: '5210', debitMinor: 5000 },
        { accountCode: '1020', creditMinor: 5000 },
      ],
    }));
  };

  test('the trial balance ties to the paise', async () => {
    await seedTradingYear();
    const tb = await asFirm(() => ledger.trialBalance({}));
    expect(tb.balanced).toBe(true);
    expect(tb.totalDebitMinor).toBe(tb.totalCreditMinor);
    const debtors = tb.rows.find(row => row.code === '1110');
    expect(debtors.debitMinor).toBe(236000);
  });

  test('the profit and loss statement separates income from expense', async () => {
    await seedTradingYear();
    const pnl = await asFirm(() => ledger.profitAndLoss({}));
    expect(pnl.incomeMinor).toBe(200000);
    expect(pnl.expenseMinor).toBe(5000);
    expect(pnl.netProfitMinor).toBe(195000);
  });

  test('the balance sheet balances and carries the profit as retained earnings', async () => {
    await seedTradingYear();
    const sheet = await asFirm(() => ledger.balanceSheet({}));
    expect(sheet.balanced).toBe(true);
    expect(sheet.retainedEarningsMinor).toBe(195000);
    expect(sheet.assetsMinor).toBe(236000 + 100000 + 18000 - 5000);
    expect(sheet.liabilitiesMinor).toBe(118000 + 36000);
    expect(sheet.equityMinor).toBe(195000);
  });

  test('a date window only counts entries inside it', async () => {
    await seedTradingYear();
    const early = await asFirm(() => ledger.profitAndLoss({ from: '2026-04-01', to: '2026-04-06' }));
    expect(early.incomeMinor).toBe(200000);
    expect(early.expenseMinor).toBe(0);
  });

  test('amounts survive the round trip through minor units', async () => {
    await asFirm(() => ledger.postJournal({
      date: '2026-04-20',
      lines: [
        { accountCode: '1010', debitMinor: ledger.toMinor(1234.56) },
        { accountCode: '4030', creditMinor: ledger.toMinor(1234.56) },
      ],
    }));
    const pnl = await asFirm(() => ledger.profitAndLoss({}));
    expect(pnl.incomeMinor).toBe(123456);
    expect(ledger.fromMinor(pnl.incomeMinor)).toBe(1234.56);
  });

  test('a thousand small entries still balance', async () => {
    const lines = Array.from({ length: 1000 }, (_, index) => ([
      { accountCode: '1010', debitMinor: 1999 + index },
      { accountCode: '4010', creditMinor: 1999 + index },
    ])).flat();
    for (let index = 0; index < 1000; index += 1) {
      await asFirm(() => ledger.postJournal({
        date: '2026-05-01',
        sourceType: 'stress',
        sourceId: `stress-${index}`,
        lines: [
          { accountCode: '1010', debitMinor: 1999 },
          { accountCode: '4010', creditMinor: 1999 },
        ],
      }));
    }
    expect(lines).toHaveLength(2000);
    const tb = await asFirm(() => ledger.trialBalance({}));
    expect(tb.balanced).toBe(true);
    expect(tb.totalDebitMinor).toBe(1000 * 1999);
  });
});

describe('immutability', () => {
  test('editing a posted entry is refused at the model layer', async () => {
    const { entry } = await asFirm(() => ledger.postJournal(sale(1000)));
    const stored = await asFirm(() => JournalEntry.findById(entry._id));
    stored.narration = 'rewritten history';
    await expect(stored.save()).rejects.toThrow(/immutable/);
  });
});

describe('concurrency', () => {
  test('two posts racing for the same serial both land with distinct entry numbers', async () => {
    const lines = [{ accountCode: '1010', debitMinor: 500 }, { accountCode: '4010', creditMinor: 500 }];
    const posted = await asFirm(() => Promise.all(
      Array.from({ length: 6 }, (_, i) => ledger.postJournal({ date: '2026-04-01', narration: `Race ${i}`, lines })),
    ));
    const numbers = posted.map(result => result.entry.entryNo);
    expect(new Set(numbers).size).toBe(6);
    const stored = await asFirm(() => JournalEntry.countDocuments({}));
    expect(stored).toBe(6);
  });

  test('a firm has exactly one period row however many locks are written', async () => {
    await asFirm(() => Promise.all([
      ledger.lockPeriod({ through: '2026-01-31' }),
      ledger.lockPeriod({ through: '2026-02-28' }),
    ]));
    const rows = await asFirm(() => LedgerPeriod.countDocuments({}));
    expect(rows).toBe(1);
  });
});

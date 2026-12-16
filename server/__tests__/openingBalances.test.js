const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const LedgerAccount = require('../models/LedgerAccount');
const JournalEntry = require('../models/JournalEntry');
const LedgerPeriod = require('../models/LedgerPeriod');
const ledger = require('../services/ledgerService');
const opening = require('../services/openingBalanceService');
const { ACCOUNTS } = require('../migrations/chartOfAccounts');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([JournalEntry.createIndexes(), LedgerAccount.createIndexes(), LedgerPeriod.createIndexes()]);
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

const balanceSheet = () => [
  { accountCode: '1020', debitMinor: 500000 },
  { accountCode: '1230', debitMinor: 300000 },
  { accountCode: '1110', debitMinor: 200000 },
  { accountCode: '2010', creditMinor: 400000 },
];

describe('opening balances', () => {
  test('an opening that does not tie parks the difference on opening balance equity', async () => {
    const result = await asFirm(() => opening.setOpeningBalances({ asOf: '2026-04-01', lines: balanceSheet() }));

    expect(result.balanced).toBe(false);
    expect(result.equityMinor).toBe(600000);
    const equityLine = result.entry.lines.find(line => line.accountCode === '3200');
    expect(equityLine.creditMinor).toBe(600000);
    expect(result.entry.totalMinor).toBe(1000000);
  });

  test('an opening that ties needs no equity line', async () => {
    const result = await asFirm(() => opening.setOpeningBalances({
      asOf: '2026-04-01',
      lines: [...balanceSheet(), { accountCode: '3000', creditMinor: 600000 }],
    }));

    expect(result.balanced).toBe(true);
    expect(result.equityMinor).toBe(0);
    expect(result.entry.lines.some(line => line.accountCode === '3200')).toBe(false);
  });

  test('the opening reads back with its lines and totals', async () => {
    await asFirm(() => opening.setOpeningBalances({ asOf: '2026-04-01', lines: balanceSheet() }));
    const current = await asFirm(() => opening.listOpeningLines());

    expect(current.asOf.toISOString().slice(0, 10)).toBe('2026-04-01');
    expect(current.totalDebitMinor).toBe(1000000);
    expect(current.totalCreditMinor).toBe(1000000);
    expect(current.lines).toHaveLength(5);
  });

  test('a second opening is refused unless it replaces the first', async () => {
    await asFirm(() => opening.setOpeningBalances({ asOf: '2026-04-01', lines: balanceSheet() }));

    await expect(asFirm(() => opening.setOpeningBalances({ asOf: '2026-04-01', lines: balanceSheet() })))
      .rejects.toMatchObject({ code: 'OPENING_EXISTS', status: 409 });
  });

  test('replacing reverses the old opening so only one stands', async () => {
    await asFirm(() => opening.setOpeningBalances({ asOf: '2026-04-01', lines: balanceSheet() }));
    await asFirm(() => opening.setOpeningBalances({
      asOf: '2026-04-01',
      replace: true,
      lines: [{ accountCode: '1020', debitMinor: 100000 }, { accountCode: '3000', creditMinor: 100000 }],
    }));

    const live = await asFirm(() => JournalEntry.find({ sourceType: 'opening', status: 'posted' }).lean());
    expect(live).toHaveLength(1);
    expect(live[0].totalMinor).toBe(100000);
    const reversed = await asFirm(() => JournalEntry.countDocuments({ status: 'reversed' }));
    expect(reversed).toBe(1);
  });

  test('opening balances cannot be dated after the books have activity', async () => {
    await asFirm(() => ledger.postJournal({
      date: '2026-04-10',
      narration: 'Sale',
      lines: [
        { accountCode: '1110', debitMinor: 118000 },
        { accountCode: '4010', creditMinor: 118000 },
      ],
    }));

    await expect(asFirm(() => opening.setOpeningBalances({ asOf: '2026-04-15', lines: balanceSheet() })))
      .rejects.toMatchObject({ code: 'OPENING_AFTER_ACTIVITY', status: 409 });
  });

  test('a group account or an unknown code is refused with the codes named', async () => {
    await expect(asFirm(() => opening.setOpeningBalances({
      asOf: '2026-04-01',
      lines: [{ accountCode: '1200', debitMinor: 100000 }],
    }))).rejects.toMatchObject({ code: 'ACCOUNT_GROUP' });

    await expect(asFirm(() => opening.setOpeningBalances({
      asOf: '2026-04-01',
      lines: [{ accountCode: '9999', debitMinor: 100000 }],
    }))).rejects.toMatchObject({ code: 'ACCOUNT_UNKNOWN' });
  });

  test('a line carrying both a debit and a credit is refused', async () => {
    await expect(asFirm(() => opening.setOpeningBalances({
      asOf: '2026-04-01',
      lines: [{ accountCode: '1020', debitMinor: 100, creditMinor: 100 }],
    }))).rejects.toMatchObject({ code: 'OPENING_LINE_ONE_SIDE' });
  });

  test('an opening with no balances is refused rather than posting an empty entry', async () => {
    await expect(asFirm(() => opening.setOpeningBalances({ asOf: '2026-04-01', lines: [] })))
      .rejects.toMatchObject({ code: 'OPENING_EMPTY' });
  });

  test('the opening lands in the trial balance', async () => {
    await asFirm(() => opening.setOpeningBalances({ asOf: '2026-04-01', lines: balanceSheet() }));
    const trial = await asFirm(() => ledger.trialBalance({ from: '2026-04-01', to: '2026-04-30' }));
    expect(trial.totalDebitMinor).toBe(trial.totalCreditMinor);
    expect(trial.rows.find(row => row.code === '1020').debitMinor).toBe(500000);
  });
});

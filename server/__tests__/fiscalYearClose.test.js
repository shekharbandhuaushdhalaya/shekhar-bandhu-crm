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

const FY_END = '2026-03-31T23:59:59.000Z';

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

/** One year of trading: a sale, a cost, an expense. */
const trade = () => asFirm(async () => {
  await ledger.postJournal({
    date: '2025-06-01',
    narration: 'Sale',
    lines: [
      { accountCode: '1110', debitMinor: 1180000 },
      { accountCode: '4010', creditMinor: 1000000 },
      { accountCode: '2021', creditMinor: 90000 },
      { accountCode: '2022', creditMinor: 90000 },
    ],
  });
  await ledger.postJournal({
    date: '2025-06-02',
    narration: 'Materials',
    lines: [
      { accountCode: '5010', debitMinor: 400000 },
      { accountCode: '2010', creditMinor: 400000 },
    ],
  });
  await ledger.postJournal({
    date: '2025-06-03',
    narration: 'Rent',
    lines: [
      { accountCode: '5320', debitMinor: 100000 },
      { accountCode: '1020', creditMinor: 100000 },
    ],
  });
});

describe('closing a fiscal year', () => {
  test('moves the year result into retained earnings and zeroes the P&L', async () => {
    await trade();
    const result = await asFirm(() => ledger.closeFiscalYear({ through: FY_END, label: 'FY2025-26' }));

    expect(result.netProfitMinor).toBe(500000);

    const pnl = await asFirm(() => ledger.profitAndLoss({}));
    expect(pnl.incomeMinor).toBe(0);
    expect(pnl.expenseMinor).toBe(0);
    expect(pnl.netProfitMinor).toBe(0);

    const sheet = await asFirm(() => ledger.balanceSheet({}));
    expect(sheet.retainedEarningsMinor).toBe(0);
    expect(sheet.equity.find(row => row.code === '3100').amountMinor).toBe(500000);
    expect(sheet.balanced).toBe(true);
  });

  test('locks the year it closed', async () => {
    await trade();
    await asFirm(() => ledger.closeFiscalYear({ through: FY_END, label: 'FY2025-26' }));
    await expect(asFirm(() => ledger.postJournal({
      date: '2026-03-01',
      narration: 'Late bill',
      lines: [
        { accountCode: '5320', debitMinor: 1000 },
        { accountCode: '1020', creditMinor: 1000 },
      ],
    }))).rejects.toMatchObject({ code: 'PERIOD_LOCKED' });
  });

  test('a second close of the same year is refused, not double counted', async () => {
    await trade();
    await asFirm(() => ledger.closeFiscalYear({ through: FY_END, label: 'FY2025-26' }));
    await expect(asFirm(() => ledger.closeFiscalYear({ through: FY_END, label: 'FY2025-26' })))
      .rejects.toMatchObject({ code: 'YEAR_ALREADY_CLOSED' });
    const sheet = await asFirm(() => ledger.balanceSheet({}));
    expect(sheet.equity.find(row => row.code === '3100').amountMinor).toBe(500000);
  });

  test('a loss lands on the debit side of retained earnings', async () => {
    await asFirm(async () => {
      await ledger.postJournal({
        date: '2025-07-01',
        narration: 'Rent only',
        lines: [
          { accountCode: '5320', debitMinor: 250000 },
          { accountCode: '1020', creditMinor: 250000 },
        ],
      });
    });
    const result = await asFirm(() => ledger.closeFiscalYear({ through: FY_END, label: 'FY2025-26' }));
    expect(result.netProfitMinor).toBe(-250000);

    const sheet = await asFirm(() => ledger.balanceSheet({}));
    expect(sheet.equity.find(row => row.code === '3100').amountMinor).toBe(-250000);
    expect(sheet.balanced).toBe(true);
  });

  test('next year starts from zero and the old profit stays put', async () => {
    await trade();
    await asFirm(() => ledger.closeFiscalYear({ through: FY_END, label: 'FY2025-26' }));
    await asFirm(() => ledger.postJournal({
      date: '2026-05-01',
      narration: 'Next year sale',
      lines: [
        { accountCode: '1110', debitMinor: 236000 },
        { accountCode: '4010', creditMinor: 200000 },
        { accountCode: '2021', creditMinor: 18000 },
        { accountCode: '2022', creditMinor: 18000 },
      ],
    }));

    const pnl = await asFirm(() => ledger.profitAndLoss({}));
    expect(pnl.incomeMinor).toBe(200000);

    const sheet = await asFirm(() => ledger.balanceSheet({}));
    expect(sheet.equity.find(row => row.code === '3100').amountMinor).toBe(500000);
    expect(sheet.retainedEarningsMinor).toBe(200000);
    expect(sheet.balanced).toBe(true);
  });

  test('a year with no activity still locks without inventing an entry', async () => {
    const result = await asFirm(() => ledger.closeFiscalYear({ through: FY_END, label: 'FY2025-26' }));
    expect(result.entry).toBeNull();
    expect(result.netProfitMinor).toBe(0);
    expect(await asFirm(() => JournalEntry.countDocuments({}))).toBe(0);
    const period = await asFirm(() => LedgerPeriod.findOne().lean());
    expect(period.lockedThrough).toBeInstanceOf(Date);
  });
});

describe('reopening a fiscal year', () => {
  test('reverses the closing entry and restores the previous lock', async () => {
    await trade();
    await asFirm(() => LedgerPeriod.create({ lockedThrough: new Date('2025-12-31T00:00:00Z') }));
    await asFirm(() => ledger.closeFiscalYear({ through: FY_END, label: 'FY2025-26' }));

    const reopened = await asFirm(() => ledger.reopenFiscalYear({
      label: 'FY2025-26', reason: 'Freight bill arrived after the close',
    }));

    expect(reopened.lockedThrough.toISOString().slice(0, 10)).toBe('2025-12-31');
    const pnl = await asFirm(() => ledger.profitAndLoss({}));
    expect(pnl.netProfitMinor).toBe(500000);
    const sheet = await asFirm(() => ledger.balanceSheet({}));
    expect(sheet.balanced).toBe(true);
  });

  test('a year that was never closed cannot be reopened', async () => {
    await expect(asFirm(() => ledger.reopenFiscalYear({ label: 'FY2099-00', reason: 'testing the guard' })))
      .rejects.toMatchObject({ code: 'YEAR_NOT_CLOSED' });
  });

  test('a reopened year can be closed again with a corrected result', async () => {
    await trade();
    await asFirm(() => ledger.closeFiscalYear({ through: FY_END, label: 'FY2025-26' }));
    await asFirm(() => ledger.reopenFiscalYear({ label: 'FY2025-26', reason: 'Missed a credit note' }));
    await asFirm(() => ledger.postJournal({
      date: '2026-02-01',
      narration: 'Credit note',
      lines: [
        { accountCode: '4020', debitMinor: 100000 },
        { accountCode: '1110', creditMinor: 100000 },
      ],
    }));
    const second = await asFirm(() => ledger.closeFiscalYear({ through: FY_END, label: 'FY2025-26' }));
    expect(second.netProfitMinor).toBe(400000);
    const sheet = await asFirm(() => ledger.balanceSheet({}));
    expect(sheet.equity.find(row => row.code === '3100').amountMinor).toBe(400000);
  });
});

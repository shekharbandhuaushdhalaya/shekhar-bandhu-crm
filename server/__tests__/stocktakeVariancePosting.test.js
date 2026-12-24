const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const LedgerAccount = require('../models/LedgerAccount');
const JournalEntry = require('../models/JournalEntry');
const LedgerPeriod = require('../models/LedgerPeriod');
const { ACCOUNTS } = require('../migrations/chartOfAccounts');
const { runWithTenant } = require('../utils/tenantContext');
const variance = require('../services/stocktakeVarianceService');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);

const stocktake = (overrides = {}) => ({
  _id: new mongoose.Types.ObjectId(),
  stocktakeNo: 'STK/25-26/00007',
  warehouseName: 'Main Warehouse',
  completedAt: new Date('2026-05-10T10:00:00Z'),
  ...overrides,
});

const line = (overrides = {}) => ({
  name: 'Dolo 650',
  batchNo: 'B-01',
  qty: -2,
  packing: 1,
  purchaseRate: 50,
  purchaseRateBasis: 'per_box',
  ...overrides,
});

const lines = (entry) => entry.lines.map(item => [item.accountCode, item.debitMinor, item.creditMinor]);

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

describe('flag off', () => {
  test('writes no journal and still values the variance', async () => {
    const result = await asFirm(() => variance.postStocktakeVariance({
      stocktake: stocktake(),
      lines: [line()],
      enabled: false,
    }));
    expect(result.posted).toBe(false);
    expect(result.reason).toBe('FLAG_OFF');
    expect(result.projection.shortfallMinor).toBe(10000);
    expect(await asFirm(() => JournalEntry.countDocuments({}))).toBe(0);
  });

  test('the environment flag is the default when no override is passed', async () => {
    const previous = process.env.LEDGER_STOCKTAKE_POSTING_ENABLED;
    delete process.env.LEDGER_STOCKTAKE_POSTING_ENABLED;
    try {
      const result = await asFirm(() => variance.postStocktakeVariance({ stocktake: stocktake(), lines: [line()] }));
      expect(result.posted).toBe(false);
      expect(result.reason).toBe('FLAG_OFF');
    } finally {
      if (previous === undefined) delete process.env.LEDGER_STOCKTAKE_POSTING_ENABLED;
      else process.env.LEDGER_STOCKTAKE_POSTING_ENABLED = previous;
    }
  });
});

describe('flag on', () => {
  test('a shortage is written off against stock in exact paise', async () => {
    const result = await asFirm(() => variance.postStocktakeVariance({
      stocktake: stocktake(),
      lines: [line({ qty: -2, purchaseRate: 50 })],
      enabled: true,
    }));
    expect(result.posted).toBe(true);
    expect(lines(result.entry)).toEqual([
      ['5050', 10000, 0],
      ['1230', 0, 10000],
    ]);
    expect(result.entry.totalMinor).toBe(10000);
  });

  test('a surplus puts value back into stock and credits the same account', async () => {
    const result = await asFirm(() => variance.postStocktakeVariance({
      stocktake: stocktake(),
      lines: [line({ qty: 3, purchaseRate: 20 })],
      enabled: true,
    }));
    expect(lines(result.entry)).toEqual([
      ['1230', 6000, 0],
      ['5050', 0, 6000],
    ]);
  });

  test('a count with both directions posts each side of it', async () => {
    const result = await asFirm(() => variance.postStocktakeVariance({
      stocktake: stocktake(),
      lines: [line({ qty: -2, purchaseRate: 50 }), line({ name: 'Ashwagandha', qty: 1, purchaseRate: 30 })],
      enabled: true,
    }));
    expect(lines(result.entry)).toEqual([
      ['5050', 10000, 0],
      ['1230', 0, 10000],
      ['1230', 3000, 0],
      ['5050', 0, 3000],
    ]);
    expect(result.entry.totalMinor).toBe(13000);
  });

  test('a per-piece rate is multiplied by the packing size', async () => {
    const result = await asFirm(() => variance.postStocktakeVariance({
      stocktake: stocktake(),
      lines: [line({ qty: -2, purchaseRate: 5, purchaseRateBasis: 'per_piece', packing: 10 })],
      enabled: true,
    }));
    expect(lines(result.entry)).toEqual([
      ['5050', 10000, 0],
      ['1230', 0, 10000],
    ]);
  });

  test('a lot with no cost basis is reported, never priced at zero', async () => {
    const result = await asFirm(() => variance.postStocktakeVariance({
      stocktake: stocktake(),
      lines: [line({ name: 'Uncosted lot', qty: -4, purchaseRate: 0, purchaseRateBasis: 'unknown' })],
      enabled: true,
    }));
    expect(result.posted).toBe(false);
    expect(result.reason).toBe('NOTHING_TO_POST');
    expect(result.projection.uncosted).toHaveLength(1);
    expect(result.projection.uncosted[0].name).toBe('Uncosted lot');
    expect(await asFirm(() => JournalEntry.countDocuments({}))).toBe(0);
  });

  test('an identical count replays instead of posting twice', async () => {
    const document = stocktake();
    const first = await asFirm(() => variance.postStocktakeVariance({ stocktake: document, lines: [line()], enabled: true }));
    const second = await asFirm(() => variance.postStocktakeVariance({ stocktake: document, lines: [line()], enabled: true }));
    expect(second.replayed).toBe(true);
    expect(second.entry.entryNo).toBe(first.entry.entryNo);
    expect(await asFirm(() => JournalEntry.countDocuments({}))).toBe(1);
  });

  test('lines that did not change are ignored', async () => {
    const result = await asFirm(() => variance.postStocktakeVariance({
      stocktake: stocktake(),
      lines: [line({ qty: 0 }), line({ qty: -1, purchaseRate: 10 })],
      enabled: true,
    }));
    expect(result.entry.lines).toHaveLength(2);
    expect(result.entry.totalMinor).toBe(1000);
  });

  test('the narration names the count, the warehouse and the direction', async () => {
    const result = await asFirm(() => variance.postStocktakeVariance({
      stocktake: stocktake(),
      lines: [line({ qty: -2 }), line({ name: 'Extra', qty: 1, purchaseRate: 30 })],
      enabled: true,
    }));
    expect(result.entry.narration).toBe('Stocktake STK/25-26/00007: Main Warehouse: short 100: surplus 30');
  });
});

describe('the completion route posts in the same transaction', () => {
  test('the handler calls the variance service with the adjusted lots', () => {
    const fs = require('fs');
    const path = require('path');
    const route = fs.readFileSync(path.join(__dirname, '..', 'routes', 'inventory', 'stocktakes.js'), 'utf8');
    expect(route).toContain("require('../../services/stocktakeVarianceService')");
    expect(route).toContain('stocktakeVariance.postStocktakeVariance({');
    expect(route).toContain('session,');
    // The ledger result is surfaced, so a screen can say the count posted or why it did not.
    expect(route).toContain('ledger: ledgerPosting');
  });
});

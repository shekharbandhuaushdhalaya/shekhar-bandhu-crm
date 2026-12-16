const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const LedgerAccount = require('../models/LedgerAccount');
const JournalEntry = require('../models/JournalEntry');
const LedgerPeriod = require('../models/LedgerPeriod');
const ledger = require('../services/ledgerService');
const cogs = require('../services/cogsService');
const { ACCOUNTS } = require('../migrations/chartOfAccounts');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);

const saleChallan = (items, overrides = {}) => ({
  _id: new mongoose.Types.ObjectId(),
  challanNo: 'CH-100',
  challanType: 'sale',
  date: '2026-04-01',
  items,
  ...overrides,
});

const costedLine = (overrides = {}) => ({
  name: 'Paracetamol',
  qty: 10,
  packing: 1,
  purchaseRate: 100,
  purchaseRateBasis: 'per_box',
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

describe('flag off', () => {
  test('writes no journal and returns the projection', async () => {
    const challan = saleChallan([costedLine()]);
    const result = await asFirm(() => cogs.postChallanCogs({ challan, enabled: false }));
    expect(result.posted).toBe(false);
    expect(result.reason).toBe('FLAG_OFF');
    expect(result.costedMinor).toBe(100000);
    expect(await asFirm(() => JournalEntry.countDocuments({}))).toBe(0);
  });

  test('the environment flag is the default when no override is passed', async () => {
    const previous = process.env.LEDGER_COGS_ENABLED;
    delete process.env.LEDGER_COGS_ENABLED;
    try {
      const result = await asFirm(() => cogs.postChallanCogs({ challan: saleChallan([costedLine()]) }));
      expect(result.posted).toBe(false);
      expect(await asFirm(() => JournalEntry.countDocuments({}))).toBe(0);
    } finally {
      if (previous === undefined) delete process.env.LEDGER_COGS_ENABLED;
      else process.env.LEDGER_COGS_ENABLED = previous;
    }
  });
});

describe('flag on', () => {
  test('posts cost of goods sold against finished goods stock in exact paise', async () => {
    const challan = saleChallan([costedLine()]);
    const result = await asFirm(() => cogs.postChallanCogs({ challan, enabled: true }));
    expect(result.posted).toBe(true);
    expect(lines(result.entry)).toEqual([
      ['5040', 100000, 0],
      ['1230', 0, 100000],
    ]);
    expect(result.entry.totalMinor).toBe(100000);
  });

  test('a per-piece rate is multiplied by the packing size', async () => {
    const challan = saleChallan([costedLine({ purchaseRate: 5, purchaseRateBasis: 'per_piece', packing: 10, qty: 2 })]);
    const result = await asFirm(() => cogs.postChallanCogs({ challan, enabled: true }));
    expect(lines(result.entry)).toEqual([
      ['5040', 10000, 0],
      ['1230', 0, 10000],
    ]);
  });

  test('an uncosted line is skipped and reported, never priced at zero', async () => {
    const challan = saleChallan([
      costedLine(),
      costedLine({ name: 'Unknown basis', qty: 5, purchaseRate: 80, purchaseRateBasis: 'unknown' }),
    ]);
    const result = await asFirm(() => cogs.postChallanCogs({ challan, enabled: true }));
    expect(lines(result.entry)).toEqual([
      ['5040', 100000, 0],
      ['1230', 0, 100000],
    ]);
    expect(result.uncosted).toHaveLength(1);
    expect(result.uncosted[0].name).toBe('Unknown basis');
  });

  test('a document with nothing costed writes nothing', async () => {
    const challan = saleChallan([costedLine({ purchaseRate: 0, purchaseRateBasis: 'unknown' })]);
    const result = await asFirm(() => cogs.postChallanCogs({ challan, enabled: true }));
    expect(result.posted).toBe(false);
    expect(result.reason).toBe('NOTHING_TO_POST');
    expect(await asFirm(() => JournalEntry.countDocuments({}))).toBe(0);
  });

  test('a transfer moves no value', async () => {
    const challan = saleChallan([costedLine()], { challanType: 'transfer' });
    const result = await asFirm(() => cogs.postChallanCogs({ challan, enabled: true }));
    expect(result.posted).toBe(false);
    expect(result.reason).toBe('NOT_A_SALE');
  });

  test('a replayed challan does not post twice', async () => {
    const challan = saleChallan([costedLine()]);
    const first = await asFirm(() => cogs.postChallanCogs({ challan, enabled: true }));
    const second = await asFirm(() => cogs.postChallanCogs({ challan, enabled: true }));
    expect(second.replayed).toBe(true);
    expect(second.entry.entryNo).toBe(first.entry.entryNo);
    expect(await asFirm(() => JournalEntry.countDocuments({}))).toBe(1);
  });

  test('a closed period refuses the posting', async () => {
    await asFirm(() => ledger.lockPeriod({ through: '2026-04-10' }));
    await expect(asFirm(() => cogs.postChallanCogs({ challan: saleChallan([costedLine()]), enabled: true })))
      .rejects.toMatchObject({ code: 'PERIOD_LOCKED' });
  });
});

describe('returns', () => {
  test('a posted return puts the cost back into stock', async () => {
    const salesReturn = {
      _id: new mongoose.Types.ObjectId(),
      returnNo: 'SR-1',
      postedAt: '2026-04-05',
      items: [costedLine({ qty: 2 })],
    };
    const result = await asFirm(() => cogs.postSalesReturnCogs({ salesReturn, enabled: true }));
    expect(lines(result.entry)).toEqual([
      ['1230', 20000, 0],
      ['5040', 0, 20000],
    ]);
  });
});

describe('write-offs', () => {
  test('a write-off posts the lot cost to the P&L with its reason', async () => {
    const result = await asFirm(() => cogs.postWriteOff({
      entry: { productName: 'Paracetamol', batchNo: 'B1', packing: 1, purchaseRate: 100, purchaseRateBasis: 'per_box' },
      qty: 4,
      reason: 'Broken bottles',
      sourceId: new mongoose.Types.ObjectId(),
      enabled: true,
    }));
    expect(lines(result.entry)).toEqual([
      ['5050', 40000, 0],
      ['1230', 0, 40000],
    ]);
    expect(result.entry.narration).toContain('Broken bottles');
  });

  test('an uncosted write-off posts nothing and says so', async () => {
    const result = await asFirm(() => cogs.postWriteOff({
      entry: { productName: 'Mystery', packing: 1, purchaseRate: 0, purchaseRateBasis: 'unknown' },
      qty: 4,
      reason: 'Expired',
      sourceId: new mongoose.Types.ObjectId(),
      enabled: true,
    }));
    expect(result.posted).toBe(false);
    expect(result.projection.uncosted).toHaveLength(1);
  });
});

describe('invariants over a mixed sequence', () => {
  const rate = () => Number((Math.random() * 500 + 1).toFixed(3));
  const qty = () => Number((Math.random() * 20 + 1).toFixed(2));
  const basis = () => ['per_box', 'per_piece', 'unknown'][Math.floor(Math.random() * 3)];

  test('every journal balances and inventory relief equals the sum of issued costs', async () => {
    const issued = [];
    for (let index = 0; index < 25; index += 1) {
      const items = Array.from({ length: 1 + Math.floor(Math.random() * 4) }, () => ({
        name: `Item ${index}`,
        qty: qty(),
        packing: 1 + Math.floor(Math.random() * 12),
        purchaseRate: rate(),
        purchaseRateBasis: basis(),
      }));
      for (const item of items) {
        const cost = cogs.lineCostMinor(item);
        if (cost !== null) issued.push(cost);
      }
      await asFirm(() => cogs.postChallanCogs({
        challan: saleChallan(items, { challanNo: `CH-${index}` }),
        enabled: true,
      }));
    }

    const entries = await asFirm(() => JournalEntry.find({ sourceType: 'challan_cogs' }).lean());
    for (const entry of entries) {
      const debit = entry.lines.reduce((sum, line) => sum + line.debitMinor, 0);
      const credit = entry.lines.reduce((sum, line) => sum + line.creditMinor, 0);
      expect(debit).toBe(credit);
      expect(Number.isInteger(debit)).toBe(true);
    }
    const relief = entries
      .flatMap(entry => entry.lines)
      .filter(line => line.accountCode === '1230')
      .reduce((sum, line) => sum + line.creditMinor, 0);
    expect(relief).toBe(issued.reduce((sum, cost) => sum + cost, 0));
  });

  test('the inventory account in the ledger equals what the shadow report projects', async () => {
    const challans = Array.from({ length: 10 }, (unused, index) => saleChallan(
      Array.from({ length: 3 }, () => ({
        name: `Item ${index}`,
        qty: qty(),
        packing: 1 + Math.floor(Math.random() * 6),
        purchaseRate: rate(),
        purchaseRateBasis: basis(),
      })),
      { challanNo: `CH-S-${index}` },
    ));
    for (const challan of challans) {
      await asFirm(() => cogs.postChallanCogs({ challan, enabled: true }));
    }
    const projected = cogs.shadowReport({ challans }).totals.wouldPostMinor;
    const posted = (await asFirm(() => JournalEntry.find({ sourceType: 'challan_cogs' }).lean()))
      .reduce((sum, entry) => sum + entry.totalMinor, 0);
    expect(posted).toBe(projected);
  });
});

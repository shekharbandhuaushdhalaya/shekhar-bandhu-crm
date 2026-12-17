const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const LedgerAccount = require('../models/LedgerAccount');
const JournalEntry = require('../models/JournalEntry');
const LedgerPeriod = require('../models/LedgerPeriod');
const ledger = require('../services/ledgerService');
const documentPosting = require('../services/documentPostingService');
const cogs = require('../services/cogsService');
const production = require('../services/productionPostingService');
const { ACCOUNTS } = require('../migrations/chartOfAccounts');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(120000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);

const oid = () => new mongoose.Types.ObjectId();

/** Balance of an asset account from the posted journals: debits minus credits. */
async function assetBalance(systemKey) {
  const account = await asFirm(() => LedgerAccount.findOne({ systemKey }).lean());
  if (!account) throw new Error(`no account for ${systemKey}`);
  const entries = await asFirm(() => JournalEntry.find({ status: { $in: ['posted', 'reversed'] } }).lean());
  let balance = 0;
  for (const entry of entries) {
    for (const line of entry.lines) {
      if (line.accountCode !== account.code) continue;
      balance += Number(line.debitMinor || 0) - Number(line.creditMinor || 0);
    }
  }
  return balance;
}

async function postPurchase(systemKey, amountMinor, sourceId) {
  const codes = await documentPosting.codesFor([systemKey, 'creditors']);
  return ledger.postJournal({
    date: '2026-04-01',
    narration: `Purchase of ${systemKey}`,
    sourceType: 'invoice',
    sourceId,
    lines: [
      { accountCode: codes.get(systemKey), debitMinor: amountMinor },
      { accountCode: codes.get('creditors'), creditMinor: amountMinor },
    ],
  });
}

const dispensingDoc = (id) => ({ _id: id });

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
  test('a material issue writes no journal and returns the projection', async () => {
    const result = await asFirm(() => production.postMaterialIssue({
      batch: { _id: oid(), batchNo: 'B-1' },
      dispensing: dispensingDoc(oid()),
      lines: [{ rawMaterialId: oid(), qtyConsumed: 10, purchaseRate: 12.5, materialType: 'raw_material' }],
      date: '2026-04-01',
      enabled: false,
    }));
    expect(result.posted).toBe(false);
    expect(result.reason).toBe('FLAG_OFF');
    expect(result.costedMinor).toBe(12500);
    expect(await asFirm(() => JournalEntry.countDocuments({}))).toBe(0);
  });

  test('a receipt writes no journal when the flag is off', async () => {
    const result = await asFirm(() => production.postReceipt({
      batch: { _id: oid(), batchNo: 'B-1', rawMaterialCost: 100 },
      date: '2026-04-01',
      enabled: false,
    }));
    expect(result.posted).toBe(false);
    expect(result.reason).toBe('FLAG_OFF');
    expect(await asFirm(() => JournalEntry.countDocuments({}))).toBe(0);
  });
});

describe('material issue', () => {
  test('raw and packing material credit their own stock accounts', async () => {
    await asFirm(() => postPurchase('stock_raw_material', 100000, oid()));
    await asFirm(() => postPurchase('stock_packing_material', 50000, oid()));

    const dispensingId = oid();
    const result = await asFirm(() => production.postMaterialIssue({
      batch: { _id: oid(), batchNo: 'B-7' },
      dispensing: dispensingDoc(dispensingId),
      lines: [
        { rawMaterialId: oid(), qtyConsumed: 4, purchaseRate: 25, materialType: 'raw_material' },
        { rawMaterialId: oid(), qtyConsumed: 10, purchaseRate: 2, materialType: 'packaging' },
      ],
      date: '2026-04-02',
      enabled: true,
    }));

    expect(result.posted).toBe(true);
    expect(result.costedMinor).toBe(4 * 2500 + 10 * 200);
    expect(await asFirm(() => assetBalance('stock_work_in_progress'))).toBe(12000);
    expect(await asFirm(() => assetBalance('stock_raw_material'))).toBe(100000 - 10000);
    expect(await asFirm(() => assetBalance('stock_packing_material'))).toBe(50000 - 2000);
  });

  test('verifying the same dispensing twice posts one journal', async () => {
    const dispensingId = oid();
    const args = () => ({
      batch: { _id: oid(), batchNo: 'B-8' },
      dispensing: dispensingDoc(dispensingId),
      lines: [{ rawMaterialId: oid(), qtyConsumed: 2, purchaseRate: 50, materialType: 'raw_material' }],
      date: '2026-04-02',
      enabled: true,
    });
    const first = await asFirm(() => production.postMaterialIssue(args()));
    const second = await asFirm(() => production.postMaterialIssue(args()));
    expect(first.posted).toBe(true);
    expect(second.replayed).toBe(true);
    expect(await asFirm(() => JournalEntry.countDocuments({ sourceType: 'production_material_issue' }))).toBe(1);
    expect(await asFirm(() => assetBalance('stock_work_in_progress'))).toBe(10000);
  });

  test('a line with no recorded rate is reported, not guessed', async () => {
    const result = await asFirm(() => production.postMaterialIssue({
      batch: { _id: oid(), batchNo: 'B-9' },
      dispensing: dispensingDoc(oid()),
      lines: [
        { rawMaterialId: oid(), qtyConsumed: 3, purchaseRate: 0, materialType: 'raw_material' },
        { rawMaterialId: oid(), qtyConsumed: 2, purchaseRate: 10, materialType: 'raw_material' },
      ],
      date: '2026-04-02',
      enabled: true,
    }));
    expect(result.costedMinor).toBe(2000);
    expect(result.uncosted).toHaveLength(1);
    expect(result.uncosted[0].qty).toBe(3);
  });
});

describe('batch receipt', () => {
  test('clears work in progress into finished goods at material cost', async () => {
    const batchId = oid();
    await asFirm(() => production.postMaterialIssue({
      batch: { _id: batchId, batchNo: 'B-10' },
      dispensing: dispensingDoc(oid()),
      lines: [{ rawMaterialId: oid(), qtyConsumed: 8, purchaseRate: 30, materialType: 'raw_material' }],
      date: '2026-04-03',
      enabled: true,
    }));
    expect(await asFirm(() => assetBalance('stock_work_in_progress'))).toBe(24000);

    const result = await asFirm(() => production.postReceipt({
      batch: { _id: batchId, batchNo: 'B-10', rawMaterialCost: 240 },
      date: '2026-04-04',
      enabled: true,
    }));

    expect(result.posted).toBe(true);
    expect(await asFirm(() => assetBalance('stock_work_in_progress'))).toBe(0);
    expect(await asFirm(() => assetBalance('stock_finished_goods'))).toBe(24000);
  });

  test('overhead stays out of the ledger and the gap is measurable', async () => {
    const batchId = oid();
    await asFirm(() => production.postReceipt({
      batch: { _id: batchId, batchNo: 'B-11', rawMaterialCost: 1000, overheadCost: 250 },
      date: '2026-04-04',
      enabled: true,
    }));
    // The stock ledger values the lot at material plus overhead; the ledger posts material.
    const stockLedgerValueMinor = Math.round((1000 + 250) * 100);
    const ledgerValueMinor = await asFirm(() => assetBalance('stock_finished_goods'));
    expect(ledgerValueMinor).toBe(100000);
    expect(stockLedgerValueMinor - ledgerValueMinor).toBe(25000);
  });

  test('a locked period rejects the posting', async () => {
    await asFirm(() => ledger.lockPeriod({ through: '2026-04-30', note: 'closed' }));
    await expect(asFirm(() => production.postReceipt({
      batch: { _id: oid(), batchNo: 'B-12', rawMaterialCost: 500 },
      date: '2026-04-15',
      enabled: true,
    }))).rejects.toThrow(/closed/i);
  });
});

describe('cancellation', () => {
  test('reverses each issue journal and leaves work in progress empty', async () => {
    const batchId = oid();
    const first = oid();
    const second = oid();
    for (const [id, qty] of [[first, 2], [second, 3]]) {
      await asFirm(() => production.postMaterialIssue({
        batch: { _id: batchId, batchNo: 'B-13' },
        dispensing: dispensingDoc(id),
        lines: [{ rawMaterialId: oid(), qtyConsumed: qty, purchaseRate: 20, materialType: 'raw_material' }],
        date: '2026-04-05',
        enabled: true,
      }));
    }
    expect(await asFirm(() => assetBalance('stock_work_in_progress'))).toBe(10000);

    const result = await asFirm(() => production.reverseMaterialIssues({
      batch: { _id: batchId, batchNo: 'B-13' },
      dispensingIds: [first, second],
      reason: 'Batch B-13 cancelled',
      enabled: true,
    }));

    expect(result.reversed).toHaveLength(2);
    expect(await asFirm(() => assetBalance('stock_work_in_progress'))).toBe(0);
    const reversals = await asFirm(() => JournalEntry.find({ sourceType: 'reversal' }).lean());
    expect(reversals).toHaveLength(2);
    expect(reversals.every(entry => /cancelled/.test(entry.narration))).toBe(true);
  });
});

/**
 * A randomised sequence of the movements that touch stock, checked against stock that is
 * tracked independently of the services under test. The seed is fixed so a failure is
 * reproducible, and the sequence is long enough to hit every branch more than once.
 */
describe('property: stock accounts follow the stock ledger', () => {
  test('random purchases, issues, receipts, sales, returns and write-offs stay consistent', async () => {
    let seed = 20260401;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const pick = (list) => list[Math.floor(random() * list.length)];

    // Independently tracked stock: lots of { qty, rateMinor } per class.
    const stock = { raw: [], packing: [], finished: [] };
    const valueOf = (lots) => lots.reduce((sum, lot) => sum + lot.qty * lot.rateMinor, 0);
    const takeFrom = (lots, qty) => {
      // Lots are consumed oldest first; each lot keeps its own rate.
      let remaining = qty;
      while (remaining > 0) {
        const lot = lots.find(entry => entry.qty > 0);
        if (!lot) throw new Error('test tried to issue more than was on hand');
        const taken = Math.min(lot.qty, remaining);
        lot.qty -= taken;
        remaining -= taken;
      }
    };

    const rates = [1000, 1250, 2345, 40, 999]; // paise per unit, integers so no rounding drift
    // Quantities are random. The order is shuffled within three phases — buy, make,
    // then sell — so a sale always has stock to take and every movement really runs.
    const shuffle = (list) => {
      for (let index = list.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(random() * (index + 1));
        [list[index], list[swap]] = [list[swap], list[index]];
      }
      return list;
    };
    const repeat = (action, times) => Array.from({ length: times }, () => action);
    const schedule = [
      ...shuffle([...repeat('purchase_raw', 5), ...repeat('purchase_packing', 5)]),
      ...shuffle(repeat('issue', 5)),
      ...shuffle([...repeat('sale', 5), ...repeat('return', 5), ...repeat('writeoff', 5)]),
    ];

    for (let step = 0; step < schedule.length; step += 1) {
      const action = schedule[step];

      if (action === 'purchase_raw' || action === 'purchase_packing') {
        const cls = action === 'purchase_raw' ? 'raw' : 'packing';
        const qty = 1 + Math.floor(random() * 20);
        const rateMinor = pick(rates);
        stock[cls].push({ qty, rateMinor });
        await asFirm(() => postPurchase(
          cls === 'raw' ? 'stock_raw_material' : 'stock_packing_material',
          qty * rateMinor,
          oid(),
        ));
      }

      if (action === 'issue') {
        const cls = pick(['raw', 'packing']);
        const lot = stock[cls].find(entry => entry.qty > 0);
        if (!lot) continue;
        const qty = 1 + Math.floor(random() * Math.min(5, lot.qty));
        const rateMinor = lot.rateMinor;
        const batchId = oid();
        takeFrom(stock[cls], qty);
        await asFirm(() => production.postMaterialIssue({
          batch: { _id: batchId, batchNo: `B-${step}` },
          dispensing: dispensingDoc(oid()),
          lines: [{
            rawMaterialId: oid(),
            qtyConsumed: qty,
            purchaseRate: rateMinor / 100,
            materialType: cls === 'packing' ? 'packaging' : 'raw_material',
          }],
          date: '2026-04-10',
          enabled: true,
        }));
        // A batch receives exactly what it was issued, so track the WIP lot.
        stock.finished.push({ qty, rateMinor });
        await asFirm(() => production.postReceipt({
          batch: { _id: batchId, batchNo: `B-${step}`, rawMaterialCost: (qty * rateMinor) / 100 },
          date: '2026-04-11',
          enabled: true,
        }));
      }

      if (action === 'sale' || action === 'writeoff' || action === 'return') {
        const lot = stock.finished.find(entry => entry.qty > 0);
        if (!lot) continue;
        const qty = 1 + Math.floor(random() * Math.min(4, lot.qty));
        const rateMinor = lot.rateMinor;
        if (action === 'sale') {
          takeFrom(stock.finished, qty);
          await asFirm(() => cogs.postChallanCogs({
            challan: {
              _id: oid(), challanNo: `CH-${step}`, challanType: 'sale', date: '2026-04-12',
              items: [{ name: 'Item', qty, packing: 1, purchaseRate: rateMinor / 100, purchaseRateBasis: 'per_box' }],
            },
            enabled: true,
          }));
        }
        if (action === 'return') {
          // A return puts back exactly what a sale took, so add the lot first.
          stock.finished.push({ qty, rateMinor });
          await asFirm(() => cogs.postSalesReturnCogs({
            salesReturn: {
              _id: oid(), returnNo: `SR-${step}`, date: '2026-04-12',
              items: [{ name: 'Item', qty, packing: 1, purchaseRate: rateMinor / 100, purchaseRateBasis: 'per_box' }],
            },
            enabled: true,
          }));
        }
        if (action === 'writeoff') {
          takeFrom(stock.finished, qty);
          await asFirm(() => cogs.postWriteOff({
            entry: { productName: 'Item', batchNo: `B-${step}`, packing: 1, purchaseRate: rateMinor / 100, purchaseRateBasis: 'per_box' },
            qty,
            reason: 'Damaged in store',
            date: '2026-04-12',
            sourceId: oid(),
            enabled: true,
          }));
        }
      }

      const rawBalance = await asFirm(() => assetBalance('stock_raw_material'));
      const packingBalance = await asFirm(() => assetBalance('stock_packing_material'));
      const finishedBalance = await asFirm(() => assetBalance('stock_finished_goods'));
      const wipBalance = await asFirm(() => assetBalance('stock_work_in_progress'));

      expect(rawBalance).toBe(valueOf(stock.raw));
      expect(packingBalance).toBe(valueOf(stock.packing));
      expect(finishedBalance).toBe(valueOf(stock.finished));
      // Every batch is received in the same step it is issued, so WIP is always empty.
      expect(wipBalance).toBe(0);
      for (const balance of [rawBalance, packingBalance, finishedBalance, wipBalance]) {
        expect(balance).toBeGreaterThanOrEqual(0);
      }
    }

    // A sequence that never reached a branch would pass the equality checks by doing
    // nothing, so prove every kind of posting actually happened.
    const counts = await asFirm(async () => {
      const rows = await JournalEntry.aggregate([{ $group: { _id: '$sourceType', count: { $sum: 1 } } }]);
      return Object.fromEntries(rows.map(row => [row._id, row.count]));
    });
    for (const sourceType of ['production_material_issue', 'production_receipt', 'challan_cogs', 'sales_return_cogs', 'write_off_cogs']) {
      expect(counts[sourceType] || 0).toBeGreaterThan(0);
    }
  });
});

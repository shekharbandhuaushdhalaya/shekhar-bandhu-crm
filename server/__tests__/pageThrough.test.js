/**
 * Paging is only safe if it keeps the tenant filter, never skips a row and never returns
 * one twice. The first property is the one worth a real database: the tenant filter is
 * added by a query hook, and a page query is built by cloning and extending a query —
 * an easy way to lose the hook.
 */
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { eachPage } = require('../utils/pageThrough');
const { runWithTenant } = require('../utils/tenantContext');
const Invoice = require('../models/Invoice');

let mongoServer;
const firmA = new mongoose.Types.ObjectId();
const firmB = new mongoose.Types.ObjectId();

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  const rows = [];
  for (let i = 0; i < 7; i += 1) {
    rows.push({ firmId: firmA, type: 'sale', amount: 10 + i, mode: 'regular', isFinalized: true });
  }
  for (let i = 0; i < 4; i += 1) {
    rows.push({ firmId: firmB, type: 'sale', amount: 500 + i, mode: 'regular', isFinalized: true });
  }
  await Invoice.collection.insertMany(rows);
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

const collect = (pageSize, firmId) => runWithTenant({ firmId }, async () => {
  const seen = [];
  const sizes = [];
  await eachPage(Invoice.find({ isFinalized: true }).select('_id amount'), (page) => {
    sizes.push(page.length);
    for (const row of page) seen.push(String(row._id));
  }, { pageSize });
  return { seen, sizes };
});

describe('eachPage', () => {
  it('walks every row of the firm exactly once, in pages', async () => {
    const { seen, sizes } = await collect(3, firmA);

    expect(seen).toHaveLength(7);
    expect(new Set(seen).size).toBe(7);
    expect(sizes).toEqual([3, 3, 1]);
  });

  it('keeps the tenant filter on every page', async () => {
    const { seen } = await collect(3, firmA);

    const rows = await Invoice.collection.find({ _id: { $in: seen.map(id => new mongoose.Types.ObjectId(id)) } }).toArray();
    expect(rows.every(row => String(row.firmId) === String(firmA))).toBe(true);
  });

  it('stops on an empty collection without calling back', async () => {
    const calls = [];
    await runWithTenant({ firmId: new mongoose.Types.ObjectId() }, async () => {
      await eachPage(Invoice.find({}), page => calls.push(page), { pageSize: 5 });
    });

    expect(calls).toEqual([]);
  });

  it('refuses a page size that cannot advance', async () => {
    await expect(eachPage(Invoice.find({}), () => {}, { pageSize: 0 })).rejects.toThrow('pageSize');
  });
});

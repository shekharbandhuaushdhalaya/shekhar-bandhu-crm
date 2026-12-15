const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));

const LedgerAccount = require('../models/LedgerAccount');
const JournalEntry = require('../models/JournalEntry');
const LedgerPeriod = require('../models/LedgerPeriod');
const accountingRoutes = require('../routes/accounting/index');
const { ACCOUNTS } = require('../migrations/chartOfAccounts');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
let app;
const firmId = new mongoose.Types.ObjectId();
const actor = { id: new mongoose.Types.ObjectId().toString(), role: 'admin' };
const asFirm = (fn) => runWithTenant({ firmId }, fn);

const post = (lines, extra = {}) => ({ date: '2026-04-01', narration: 'Test entry', lines, ...extra });

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.user = actor; next(); });
  app.use('/api/accounting', accountingRoutes);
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

test('the chart of accounts is listed in code order', async () => {
  const res = await request(app).get('/api/accounting/accounts?active=true');
  expect(res.status).toBe(200);
  expect(res.body.accounts[0].code).toBe('1000');
  expect(res.body.accounts.some(account => account.systemKey === 'debtors')).toBe(true);
});

test('a manual journal posts and then appears in the ledger', async () => {
  const created = await request(app).post('/api/accounting/journal-entries')
    .send(post([{ accountCode: '1010', debitMinor: 50000 }, { accountCode: '4030', creditMinor: 50000 }], { reference: 'MAN-1' }));
  expect(created.status).toBe(201);
  expect(created.body.entryNo).toMatch(/^JV-2026-/);

  const listed = await request(app).get('/api/accounting/journal-entries?accountCode=1010');
  expect(listed.status).toBe(200);
  expect(listed.body.entries).toHaveLength(1);
  expect(listed.body.entries[0].totalMinor).toBe(50000);
});

test('the same reference does not post twice', async () => {
  const body = post([{ accountCode: '1010', debitMinor: 100 }, { accountCode: '4030', creditMinor: 100 }], { reference: 'MAN-2' });
  const first = await request(app).post('/api/accounting/journal-entries').send(body);
  const second = await request(app).post('/api/accounting/journal-entries').send(body);
  expect(first.status).toBe(201);
  expect(second.status).toBe(200);
  expect(second.body._id).toBe(first.body._id);
});

test('an unbalanced journal is a 422 with the totals', async () => {
  const res = await request(app).post('/api/accounting/journal-entries')
    .send(post([{ accountCode: '1010', debitMinor: 100 }, { accountCode: '4030', creditMinor: 90 }]));
  expect(res.status).toBe(422);
  expect(res.body.code).toBe('JOURNAL_UNBALANCED');
  expect(res.body.debitMinor).toBe(100);
  expect(res.body.creditMinor).toBe(90);
});

test('the three statements answer and agree with each other', async () => {
  await request(app).post('/api/accounting/journal-entries')
    .send(post([{ accountCode: '1110', debitMinor: 118000 }, { accountCode: '4010', creditMinor: 118000 }]));

  const tb = await request(app).get('/api/accounting/trial-balance');
  const pnl = await request(app).get('/api/accounting/profit-and-loss');
  const sheet = await request(app).get('/api/accounting/balance-sheet');

  expect(tb.status).toBe(200);
  expect(tb.body.balanced).toBe(true);
  expect(pnl.body.netProfitMinor).toBe(118000);
  expect(sheet.body.balanced).toBe(true);
  expect(sheet.body.retainedEarningsMinor).toBe(118000);
});

test('an interim lock stops postings without closing the year', async () => {
  const locked = await request(app).post('/api/accounting/period/lock').send({ through: '2026-01-31', note: 'January signed' });
  expect(locked.status).toBe(200);
  expect(locked.body.lockedThrough).toBeTruthy();

  const period = await request(app).get('/api/accounting/period');
  expect(period.body.closes).toEqual([]);
});

test('a fiscal year close posts the closing entry and can be reopened', async () => {
  await request(app).post('/api/accounting/journal-entries')
    .send(post([
      { accountCode: '1110', debitMinor: 118000 },
      { accountCode: '4010', creditMinor: 100000 },
      { accountCode: '2021', creditMinor: 9000 },
      { accountCode: '2022', creditMinor: 9000 },
    ], { reference: 'CLOSE-1', date: '2025-06-01' }));

  const closed = await request(app).post('/api/accounting/period/close')
    .send({ through: '2026-03-31', label: 'FY2025-26' });
  expect(closed.status).toBe(201);
  expect(closed.body.netProfitMinor).toBe(100000);

  const period = await request(app).get('/api/accounting/period');
  expect(period.body.closes).toHaveLength(1);
  expect(period.body.closes[0].label).toBe('FY2025-26');

  const pnl = await request(app).get('/api/accounting/profit-and-loss');
  expect(pnl.body.netProfitMinor).toBe(0);

  const reopened = await request(app).post('/api/accounting/period/reopen')
    .send({ label: 'FY2025-26', reason: 'Freight bill arrived late' });
  expect(reopened.status).toBe(200);
  expect(reopened.body.reversal).toBeTruthy();

  const afterReopen = await request(app).get('/api/accounting/profit-and-loss');
  expect(afterReopen.body.netProfitMinor).toBe(100000);
});

test('reopening a year that is not closed answers 404', async () => {
  const res = await request(app).post('/api/accounting/period/reopen')
    .send({ label: 'FY2099-00', reason: 'nothing to reopen here' });
  expect(res.status).toBe(404);
  expect(res.body.code).toBe('YEAR_NOT_CLOSED');
});

test('the GST summary splits output and input tax by component', async () => {
  await request(app).post('/api/accounting/journal-entries')
    .send(post([
      { accountCode: '1110', debitMinor: 118000 },
      { accountCode: '4010', creditMinor: 100000 },
      { accountCode: '2021', creditMinor: 9000 },
      { accountCode: '2022', creditMinor: 9000 },
    ], { reference: 'GST-1' }));
  await request(app).post('/api/accounting/journal-entries')
    .send(post([
      { accountCode: '1230', debitMinor: 50000 },
      { accountCode: '1303', debitMinor: 9000 },
      { accountCode: '2010', creditMinor: 59000 },
    ], { reference: 'GST-2' }));

  const res = await request(app).get('/api/accounting/gst-summary');
  expect(res.status).toBe(200);
  expect(res.body.output).toMatchObject({ cgstMinor: 9000, sgstMinor: 9000, igstMinor: 0, totalMinor: 18000 });
  expect(res.body.input).toMatchObject({ igstMinor: 9000, totalMinor: 9000 });
  expect(res.body.netPayableMinor).toBe(9000);
});

test('a journal can be reversed through the API', async () => {
  const created = await request(app).post('/api/accounting/journal-entries')
    .send(post([{ accountCode: '1110', debitMinor: 1000 }, { accountCode: '4010', creditMinor: 1000 }], { reference: 'MAN-3' }));
  const reversed = await request(app).post(`/api/accounting/journal-entries/${created.body._id}/reverse`)
    .send({ reason: 'wrong account' });
  expect(reversed.status).toBe(201);
  expect(reversed.body.lines[0].creditMinor).toBe(1000);

  const pnl = await request(app).get('/api/accounting/profit-and-loss');
  expect(pnl.body.netProfitMinor).toBe(0);

  const twice = await request(app).post(`/api/accounting/journal-entries/${created.body._id}/reverse`).send({ reason: 'again' });
  expect(twice.status).toBe(409);
  expect(twice.body.code).toBe('ENTRY_REVERSED');
});

test('closing the period blocks back-dated postings', async () => {
  const closed = await request(app).post('/api/accounting/period/close').send({ through: '2026-03-31', label: 'FY2025-26' });
  expect(closed.status).toBe(201);

  const period = await request(app).get('/api/accounting/period');
  expect(period.body.lockedThrough).toContain('2026-03-31');

  const blocked = await request(app).post('/api/accounting/journal-entries')
    .send(post([{ accountCode: '1010', debitMinor: 10 }, { accountCode: '4030', creditMinor: 10 }], { date: '2026-03-01' }));
  expect(blocked.status).toBe(409);
  expect(blocked.body.code).toBe('PERIOD_LOCKED');

  const bad = await request(app).post('/api/accounting/period/close').send({});
  expect(bad.status).toBe(400);
});

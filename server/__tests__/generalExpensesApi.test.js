const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const GeneralExpense = require('../models/GeneralExpense');
const JournalEntry = require('../models/JournalEntry');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/idempotency', () => (req, res, next) => next());
// A standalone mongod cannot run transactions; the route only needs a session-shaped object.
jest.mock('../utils/withTransaction', () => ({ withTransaction: jest.fn(work => work(null)) }));

const expenseRoutes = require('../routes/finance/generalExpenses');

let mongoServer;
let app;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  app = express();
  app.use(express.json());
  app.use('/api/general-expenses', expenseRoutes);
}, 30000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await GeneralExpense.deleteMany({});
  await GeneralExpense.create([
    { expenseNo: 'EXP/25-26/00001', title: 'Courier charges', category: 'logistics', amount: 500, date: new Date('2026-01-10') },
    { expenseNo: 'EXP/25-26/00002', title: 'Office rent', category: 'rent', amount: 25000, date: new Date('2026-01-05') },
    { expenseNo: 'EXP/25-26/00003', title: 'Courier supplies', category: 'logistics', amount: 1500, date: new Date('2026-02-01') },
  ]);
});

describe('GET /api/general-expenses', () => {
  it('returns every expense newest first with a category summary and total', async () => {
    const res = await request(app).get('/api/general-expenses');

    expect(res.status).toBe(200);
    expect(res.body.expenses.map(expense => expense.expenseNo)).toEqual([
      'EXP/25-26/00003',
      'EXP/25-26/00001',
      'EXP/25-26/00002',
    ]);
    expect(res.body.totalAmount).toBe(27000);
    expect(res.body.categorySummary).toEqual({ logistics: 2000, rent: 25000 });
  });

  it('filters by category without counting other categories in the summary', async () => {
    const res = await request(app).get('/api/general-expenses').query({ category: 'rent' });

    expect(res.status).toBe(200);
    expect(res.body.expenses).toHaveLength(1);
    expect(res.body.totalAmount).toBe(25000);
    expect(res.body.categorySummary).toEqual({ rent: 25000 });
  });

  it('treats the search text as a literal, not a regular expression', async () => {
    const res = await request(app).get('/api/general-expenses').query({ search: 'courier' });

    expect(res.status).toBe(200);
    expect(res.body.expenses).toHaveLength(2);
  });

  it('does not let a regex metacharacter in the search text widen the match', async () => {
    const res = await request(app).get('/api/general-expenses').query({ search: '.*' });

    expect(res.status).toBe(200);
    expect(res.body.expenses).toHaveLength(0);
  });

  it('applies the date window inclusively', async () => {
    const res = await request(app)
      .get('/api/general-expenses')
      .query({ dateFrom: '2026-01-01', dateTo: '2026-01-31' });

    expect(res.status).toBe(200);
    expect(res.body.expenses).toHaveLength(2);
  });

  it('accepts the canonical from/to names for the same window', async () => {
    const canonical = await request(app)
      .get('/api/general-expenses')
      .query({ from: '2026-01-01', to: '2026-01-31' });
    const legacy = await request(app)
      .get('/api/general-expenses')
      .query({ dateFrom: '2026-01-01', dateTo: '2026-01-31' });

    expect(canonical.status).toBe(200);
    expect(canonical.body.expenses).toHaveLength(2);
    expect(canonical.body.expenses.map(e => e.expenseNo)).toEqual(legacy.body.expenses.map(e => e.expenseNo));
  });

  it('prefers the canonical name when both spellings arrive', async () => {
    const res = await request(app)
      .get('/api/general-expenses')
      .query({ from: '2026-02-01', to: '2026-02-28', dateFrom: '2026-01-01', dateTo: '2026-01-31' });

    expect(res.status).toBe(200);
    expect(res.body.expenses).toHaveLength(1);
    expect(res.body.expenses[0].expenseNo).toBe('EXP/25-26/00003');
  });

  it('rejects a search string over 100 characters', async () => {
    const res = await request(app).get('/api/general-expenses').query({ search: 'x'.repeat(101) });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/at most 100 characters/);
  });
});

describe('POST /api/general-expenses', () => {
  it('records an expense with a generated document number', async () => {
    const res = await request(app)
      .post('/api/general-expenses')
      .send({ title: 'Tea and snacks', category: 'office_supplies', amount: '350', vendorName: 'Chai Corner' });

    expect(res.status).toBe(201);
    expect(res.body.title).toBe('Tea and snacks');
    expect(res.body.amount).toBe(350);
    expect(res.body.expenseNo).toMatch(/^EXP\/\d{2}-\d{2}\/00001$/);

    const stored = await GeneralExpense.findById(res.body._id).lean();
    expect(stored.amount).toBe(350);
    expect(stored.vendorName).toBe('Chai Corner');
  });

  it('refuses a payload without a title or amount', async () => {
    const missingAmount = await request(app).post('/api/general-expenses').send({ title: 'No amount' });
    expect(missingAmount.status).toBe(400);
    expect(missingAmount.body.error).toMatch(/title and amount are required/);

    const missingTitle = await request(app).post('/api/general-expenses').send({ amount: 10 });
    expect(missingTitle.status).toBe(400);
  });

  it('rejects a category outside the enum at the schema, naming the field', async () => {
    const res = await request(app).post('/api/general-expenses').send({ title: 'Odd', category: 'office', amount: 5 });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(res.body.fields)).toEqual(['category']);
  });

  it('posts the expense to the ledger in the same breath', async () => {
    const res = await request(app)
      .post('/api/general-expenses')
      .send({ title: 'Electricity', category: 'utilities', amount: '1250', paymentMode: 'cash' });

    expect(res.status).toBe(201);
    const entry = await JournalEntry.findOne({ sourceType: 'expense', sourceId: String(res.body._id) }).lean();
    expect(entry).toBeTruthy();
    expect(entry.totalMinor).toBe(125000);
    const debited = entry.lines.find(line => line.debitMinor > 0);
    expect(debited.accountCode).toBe('5330');
    expect(entry.lines.some(line => line.accountCode === '1010' && line.creditMinor === 125000)).toBe(true);
  });

  it('defaults the category and payment mode when they are omitted', async () => {
    const res = await request(app).post('/api/general-expenses').send({ title: 'Misc', amount: 42 });

    expect(res.status).toBe(201);
    expect(res.body.category).toBe('other');
    expect(res.body.paymentMode).toBe('bank_transfer');
  });
});

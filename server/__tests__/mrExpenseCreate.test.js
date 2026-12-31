// The field app submits a claim as { category, amount, description }; the model stores
// description. The route's schema used to name `notes` instead, so validate() stripped the
// description before the handler ever saw it and every claim was saved with an empty note.
const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const MrExpense = require('../models/MrExpense');
const schemas = require('../validation/schemas');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/idempotency', () => (req, res, next) => next());
jest.mock('../middleware/requireMrScope', () => ({
  requireMrParamScope: () => (req, res, next) => next(),
  requireMrOrganizationScope: () => (req, res, next) => next(),
  requireMrRecordScope: () => (req, res, next) => next(),
}));
jest.mock('../services/documentPostingService', () => ({}));
jest.mock('../services/mrExpenseService', () => ({ reverseApprovedMrExpense: jest.fn() }));

const expenseRoutes = require('../routes/crm/medicalReps/expenses');

let mongoServer;
let app;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  app = express();
  app.use((req, res, next) => {
    req.user = { id: new mongoose.Types.ObjectId(), name: 'Test Manager' };
    next();
  });
  app.use(express.json());
  app.use('/api/mr', expenseRoutes);
}, 30000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await MrExpense.deleteMany({});
});

describe('POST /api/mr/:mrId/expenses', () => {
  test('the schema keeps the description the form sends', () => {
    const parsed = schemas.mrExpenseSchema.parse({
      category: 'travel',
      amount: 250,
      description: 'Cab to the Pune clinic',
    });

    expect(parsed.description).toBe('Cab to the Pune clinic');
    expect(parsed).not.toHaveProperty('notes');
  });

  test('the stored claim carries the note', async () => {
    const mrId = new mongoose.Types.ObjectId();

    const res = await request(app)
      .post(`/api/mr/${mrId}/expenses`)
      .send({ category: 'travel', amount: 250, description: 'Cab to the Pune clinic' });

    expect(res.status).toBe(201);
    expect(res.body.description).toBe('Cab to the Pune clinic');

    const stored = await MrExpense.findById(res.body._id).lean();
    expect(stored.description).toBe('Cab to the Pune clinic');
    expect(String(stored.mrId)).toBe(String(mrId));
  });
});

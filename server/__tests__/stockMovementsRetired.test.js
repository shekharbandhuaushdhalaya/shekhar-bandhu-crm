const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const StockMovement = require('../models/StockMovement');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));

const stockMovementRoutes = require('../routes/operations/stockMovements');

let mongoServer;
let app;

const movement = (docNo, overrides = {}) => ({
  docNo,
  direction: 'out',
  type: 'sale',
  partyName: 'Varanasi Ayurveda Stores',
  items: [{ productName: 'Chyawanprash', qty: 2 }],
  ...overrides,
});

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  app = express();
  app.use(express.json());
  app.use('/api/stock-movements', stockMovementRoutes);
}, 30000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await StockMovement.deleteMany({});
  await StockMovement.create([movement('SM-001'), movement('SM-002', { direction: 'in', type: 'purchase' })]);
});

describe('GET /api/stock-movements', () => {
  it('answers with a bare array when unpaged', async () => {
    const res = await request(app).get('/api/stock-movements');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(2);
  });

  it('answers with the items envelope when paged', async () => {
    const res = await request(app).get('/api/stock-movements').query({ page: 1, limit: 1 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 2, page: 1, limit: 1, totalPages: 2 });
    expect(res.body.items).toHaveLength(1);
  });

  it('filters by direction and by a literal search', async () => {
    const byDirection = await request(app).get('/api/stock-movements').query({ direction: 'in' });
    expect(byDirection.body.map(row => row.docNo)).toEqual(['SM-002']);

    const bySearch = await request(app).get('/api/stock-movements').query({ search: 'SM-001' });
    expect(bySearch.body.map(row => row.docNo)).toEqual(['SM-001']);
  });

  it('answers 404 for an identifier that matches nothing', async () => {
    const res = await request(app).get(`/api/stock-movements/${new mongoose.Types.ObjectId()}`);

    expect(res.status).toBe(404);
  });
});

describe('retired write endpoints', () => {
  const writes = [
    ['post', '/api/stock-movements'],
    ['put', '/api/stock-movements/000000000000000000000000'],
    ['patch', '/api/stock-movements/000000000000000000000000/dispatch'],
    ['patch', '/api/stock-movements/000000000000000000000000/receive'],
    ['patch', '/api/stock-movements/000000000000000000000000/cancel'],
    ['delete', '/api/stock-movements/000000000000000000000000'],
    ['post', '/api/stock-movements/000000000000000000000000/convert-to-invoice'],
  ];

  it.each(writes)('%s %s explains which workflow replaced it', async (verb, url) => {
    const res = await request(app)[verb](url).send({});

    expect(res.status).toBe(410);
    expect(res.body.code).toBe('LEGACY_STOCK_MOVEMENT_RETIRED');
    expect(res.body.error).toMatch(/retired/);
  });

  it('does not write anything when a retired endpoint is called', async () => {
    await request(app).post('/api/stock-movements').send(movement('SM-003'));

    expect(await StockMovement.countDocuments()).toBe(2);
  });
});

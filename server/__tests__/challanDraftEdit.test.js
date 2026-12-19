process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-challan-draft-edit-secret-123456';

const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => {
  const authorize = () => (req, res, next) => next();
  return { authorize, authorizeAny: authorize };
});

const Challan = require('../models/Challan');
const Warehouse = require('../models/Warehouse');
const AuditLog = require('../models/AuditLog');

let replSet;
let app;
let source;
let destination;
let other;

const userId = '507f1f77bcf86cd799439011';

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(replSet.getUri());
  app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = { id: req.headers['x-user-id'] || userId, name: 'Store Keeper' };
    next();
  });
  app.use('/api/challans', require('../routes/sales/challans'));
  [source, destination, other] = await Warehouse.create([
    { name: 'Unit 1 Store', city: 'Lucknow', state: 'Uttar Pradesh' },
    { name: 'Unit 2 Store', city: 'Kanpur', state: 'Uttar Pradesh' },
    { name: 'Depot Store', city: 'Noida', state: 'Uttar Pradesh' },
  ]);
}, 90000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

beforeEach(async () => {
  await Challan.deleteMany({});
  await AuditLog.deleteMany({});
});

const transferDraft = (overrides = {}) => Challan.create({
  challanNo: `CH-${Math.random().toString(36).slice(2, 8)}`,
  challanType: 'transfer',
  status: 'draft',
  inventoryPostingStatus: 'not_posted',
  warehouseId: source._id,
  warehouseName: source.name,
  destinationWarehouseId: destination._id,
  destinationWarehouseName: destination.name,
  items: [{ name: 'Chyawanprash 500g', qty: 4, rate: 100 }],
  nettTotal: 400,
  ...overrides,
});

test('a draft transfer keeps the new address and re-derives the destination name', async () => {
  const challan = await transferDraft();

  const res = await request(app)
    .put(`/api/challans/${challan._id}`)
    .set('Idempotency-Key', `edit-${challan._id}`)
    .send({
      partyAddress: 'Plot 7, Industrial Area',
      partyCity: 'Kanpur',
      stateOfSupply: 'Uttar Pradesh',
      gstin: '09ABCDE1234F1Z5',
      warehouseId: String(source._id),
      destinationWarehouseId: String(other._id),
    });

  expect(res.status).toBe(200);
  expect(res.body.partyAddress).toBe('Plot 7, Industrial Area');
  expect(res.body.partyCity).toBe('Kanpur');
  expect(res.body.gstin).toBe('09ABCDE1234F1Z5');
  expect(res.body.destinationWarehouseName).toBe('Depot Store');
  expect(res.body.status).toBe('draft');
  expect(res.body.items).toHaveLength(1);
  expect(res.body.nettTotal).toBe(400);

  const audit = await AuditLog.findOne({ action: 'UPDATE_CHALLAN' });
  expect(audit).not.toBeNull();
  expect(String(audit.details.id)).toBe(String(challan._id));
});

test('a transfer cannot be edited into a same-warehouse move', async () => {
  const challan = await transferDraft();

  const res = await request(app)
    .put(`/api/challans/${challan._id}`)
    .set('Idempotency-Key', `edit-same-${challan._id}`)
    .send({ warehouseId: String(destination._id), destinationWarehouseId: String(destination._id) });

  expect(res.status).toBe(400);
  expect(res.body.code).toBe('SAME_WAREHOUSE_TRANSFER');
  const stored = await Challan.findById(challan._id);
  expect(String(stored.warehouseId)).toBe(String(source._id));
});

test('a posted challan is not editable', async () => {
  const challan = await transferDraft({ status: 'finalized', inventoryPostingStatus: 'posted' });

  const res = await request(app)
    .put(`/api/challans/${challan._id}`)
    .set('Idempotency-Key', `edit-posted-${challan._id}`)
    .send({ partyCity: 'Rewritten' });

  expect(res.status).toBe(409);
  expect(res.body.code).toBe('CHALLAN_NOT_EDITABLE');
  expect(await AuditLog.findOne({ action: 'UPDATE_CHALLAN' })).toBeNull();
});

const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const ManufacturingUnit = require('../models/ManufacturingUnit');
const BatchProduction = require('../models/BatchProduction');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/idempotency', () => (req, res, next) => next());

const unitRoutes = require('../routes/manufacturing/manufacturingUnits');

let mongoServer;
let app;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  app = express();
  app.use(express.json());
  app.use('/api/manufacturing-units', unitRoutes);
}, 30000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await ManufacturingUnit.deleteMany({});
  await BatchProduction.deleteMany({});
});

describe('GET /api/manufacturing-units', () => {
  it('lists units alphabetically', async () => {
    await ManufacturingUnit.create([
      { name: 'Varanasi Unit', code: 'MFG-VNS' },
      { name: 'Assam Unit', code: 'MFG-ASM' },
    ]);

    const res = await request(app).get('/api/manufacturing-units');

    expect(res.status).toBe(200);
    expect(res.body.map(unit => unit.code)).toEqual(['MFG-ASM', 'MFG-VNS']);
  });
});

describe('POST /api/manufacturing-units', () => {
  it('rejects a second unit with the same name or code before opening a transaction', async () => {
    await ManufacturingUnit.create({ name: 'Varanasi Unit', code: 'MFG-VNS' });

    const sameName = await request(app)
      .post('/api/manufacturing-units')
      .send({ name: 'Varanasi Unit', code: 'MFG-OTHER' });
    expect(sameName.status).toBe(400);
    expect(sameName.body.error).toMatch(/already exists/);

    const sameCode = await request(app)
      .post('/api/manufacturing-units')
      .send({ name: 'Another Unit', code: 'mfg-vns' });
    expect(sameCode.status).toBe(400);
  });

  it('requires a name and a code', async () => {
    const res = await request(app).post('/api/manufacturing-units').send({ name: 'No code' });

    expect(res.status).toBe(400);
  });
});

describe('PUT /api/manufacturing-units/:id', () => {
  it('uppercases the code and returns the stored unit', async () => {
    const unit = await ManufacturingUnit.create({ name: 'Varanasi Unit', code: 'MFG-VNS' });

    const res = await request(app)
      .put(`/api/manufacturing-units/${unit._id}`)
      .send({ code: 'mfg-vns-2', city: ' Varanasi ' });

    expect(res.status).toBe(200);
    expect(res.body.code).toBe('MFG-VNS-2');
    expect(res.body.city).toBe('Varanasi');
  });

  it('rejects a malformed identifier before querying', async () => {
    const res = await request(app).put('/api/manufacturing-units/not-an-object-id').send({ city: 'X' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Invalid manufacturing unit identifier/);
  });

  it('answers 404 for an identifier that matches nothing', async () => {
    const res = await request(app)
      .put(`/api/manufacturing-units/${new mongoose.Types.ObjectId()}`)
      .send({ city: 'X' });

    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/manufacturing-units/:id', () => {
  it('refuses to delete a unit that still has batch records', async () => {
    const unit = await ManufacturingUnit.create({ name: 'Varanasi Unit', code: 'MFG-VNS' });
    await BatchProduction.create({ batchNo: 'B-1', manufacturingUnitId: unit._id, plannedQty: 10, productId: new mongoose.Types.ObjectId() });

    const res = await request(app).delete(`/api/manufacturing-units/${unit._id}`);

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/batch records/);
    expect(await ManufacturingUnit.countDocuments()).toBe(1);
  });

  it('deletes a unit with no batches', async () => {
    const unit = await ManufacturingUnit.create({ name: 'Varanasi Unit', code: 'MFG-VNS' });

    const res = await request(app).delete(`/api/manufacturing-units/${unit._id}`);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(String(unit._id));
    expect(await ManufacturingUnit.countDocuments()).toBe(0);
  });

  it('answers 404 for an identifier that matches nothing', async () => {
    const res = await request(app).delete(`/api/manufacturing-units/${new mongoose.Types.ObjectId()}`);

    expect(res.status).toBe(404);
  });
});

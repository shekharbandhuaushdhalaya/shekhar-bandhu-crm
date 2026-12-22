const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, _res, next) => next() }));

const Firm = require('../models/Firm');
const Warehouse = require('../models/Warehouse');
const ManufacturingUnit = require('../models/ManufacturingUnit');
const warehousesRouter = require('../routes/inventory/warehouses');
const { resolveManufacturingWarehouse } = require('../services/manufacturingWarehouseService');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
let firmId;
let app;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Warehouse.init();

  app = express();
  app.use(express.json());
  app.use((req, _res, next) => runWithTenant({ firmId }, () => next()));
  app.use('/api/warehouses', warehousesRouter);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([Warehouse.deleteMany({}), ManufacturingUnit.deleteMany({}), Firm.deleteMany({})]);
  const firm = await Firm.create({ name: 'Warehouse Mapping Firm', active: true });
  firmId = firm._id;
});

const unitData = {
  name: 'Varanasi Unit',
  code: 'MFG-VARANASI',
  addressLine1: 'Phase 2 Industrial Area',
  city: 'Varanasi',
  state: 'Uttar Pradesh',
  pincode: '221002',
  contactPerson: 'Operations',
  phone: '9000000000'
};

async function makeUnit(overrides = {}) {
  return runWithTenant({ firmId }, () => ManufacturingUnit.create({ ...unitData, ...overrides }));
}

const warehouseBody = { name: 'Central Depot', addressLine1: 'Main Road', city: 'Varanasi', state: 'Uttar Pradesh', pincode: '221001' };

describe('warehouse to manufacturing unit mapping', () => {
  test('a warehouse can be created as the production house of a unit, and batch launch then resolves it', async () => {
    const unit = await makeUnit();

    const created = await request(app)
      .post('/api/warehouses')
      .send({ ...warehouseBody, name: 'Varanasi Unit Production House', type: 'manufacturing', manufacturingUnitId: String(unit._id) });

    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      name: 'Varanasi Unit Production House',
      type: 'manufacturing',
      manufacturingUnitId: String(unit._id)
    });

    const resolved = await runWithTenant({ firmId }, () => resolveManufacturingWarehouse(String(unit._id)));
    expect(String(resolved._id)).toBe(String(created.body._id));
  });

  test('a manufacturing warehouse without a unit is rejected instead of being stored unmapped', async () => {
    const response = await request(app)
      .post('/api/warehouses')
      .send({ ...warehouseBody, type: 'manufacturing' });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('MANUFACTURING_UNIT_REQUIRED');
    expect(await Warehouse.countDocuments({})).toBe(0);
  });

  test('a unit that does not exist is refused rather than silently accepted', async () => {
    const response = await request(app)
      .post('/api/warehouses')
      .send({ ...warehouseBody, type: 'manufacturing', manufacturingUnitId: String(new mongoose.Types.ObjectId()) });

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('MANUFACTURING_UNIT_NOT_FOUND');
  });

  test('a second production house for the same unit is refused', async () => {
    const unit = await makeUnit();
    const body = { ...warehouseBody, type: 'manufacturing', manufacturingUnitId: String(unit._id) };

    expect((await request(app).post('/api/warehouses').send(body)).status).toBe(201);
    const second = await request(app).post('/api/warehouses').send({ ...body, name: 'Second House' });

    expect(second.status).toBe(409);
    expect(second.body.code).toBe('MANUFACTURING_WAREHOUSE_EXISTS');
    expect(await Warehouse.countDocuments({ type: 'manufacturing' })).toBe(1);
  });

  test('an existing warehouse can be mapped to a unit after the fact', async () => {
    const unit = await makeUnit();
    const created = await request(app).post('/api/warehouses').send(warehouseBody);
    expect(created.body.type).toBe('main');

    const updated = await request(app)
      .put(`/api/warehouses/${created.body._id}`)
      .send({ type: 'manufacturing', manufacturingUnitId: String(unit._id) });

    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({ type: 'manufacturing', manufacturingUnitId: String(unit._id) });
    const resolved = await runWithTenant({ firmId }, () => resolveManufacturingWarehouse(String(unit._id)));
    expect(String(resolved._id)).toBe(String(created.body._id));
  });

  test('a non-manufacturing warehouse cannot carry a unit', async () => {
    const unit = await makeUnit();
    const response = await request(app)
      .post('/api/warehouses')
      .send({ ...warehouseBody, type: 'main', manufacturingUnitId: String(unit._id) });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('WAREHOUSE_UNIT_MAPPING_NOT_ALLOWED');
  });

  test('a firm can hold more than one unmapped warehouse', async () => {
    expect((await request(app).post('/api/warehouses').send(warehouseBody)).status).toBe(201);
    const second = await request(app).post('/api/warehouses').send({ ...warehouseBody, name: 'Second Depot' });

    expect(second.status).toBe(201);
    expect(await Warehouse.countDocuments({ manufacturingUnitId: null })).toBe(2);
  });

  test('renaming an unmapped warehouse leaves its missing mapping alone', async () => {
    const created = await request(app).post('/api/warehouses').send(warehouseBody);
    const renamed = await request(app).put(`/api/warehouses/${created.body._id}`).send({ name: 'Renamed Depot' });

    expect(renamed.status).toBe(200);
    expect(renamed.body).toMatchObject({ name: 'Renamed Depot', type: 'main', manufacturingUnitId: null });
  });
});

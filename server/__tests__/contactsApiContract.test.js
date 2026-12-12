const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Contact = require('../models/Contact');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/idempotency', () => (req, res, next) => next());

const contactRoutes = require('../routes/crm/contacts');

let mongoServer;
let app;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  app = express();
  app.use(express.json());
  app.use('/api/contacts', contactRoutes);
}, 30000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await Contact.deleteMany({});
  await Contact.create([
    { name: 'Varanasi Ayurveda Stores', company: 'Ayurveda Stores', stage: 'lead', dealValue: 1000 },
    { name: 'Kashi Herbals', company: 'Kashi', stage: 'negotiation', dealValue: 4000 },
    { name: 'Sarnath Clinic', company: 'Sarnath', stage: 'won', dealValue: 2500 },
    { name: 'Ramnagar Vaidya', company: 'Ramnagar', stage: 'lost', dealValue: 500 },
  ]);
});

describe('GET /api/contacts', () => {
  it('answers with a bare array when no page is requested', async () => {
    const res = await request(app).get('/api/contacts');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(4);
  });

  it('answers with the data envelope and a pipeline summary when paged', async () => {
    const res = await request(app).get('/api/contacts').query({ page: 1, limit: 2 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 4, page: 1, limit: 2, totalPages: 2 });
    expect(res.body.data).toHaveLength(2);
    expect(res.body.summary.totalLeads).toBe(4);
    // Open pipeline counts lead + negotiation; won and lost are excluded.
    expect(res.body.summary.totalPipeline).toBe(5000);
    expect(res.body.summary.wonTotal).toBe(2500);
    expect(res.body.summary.byStage.lead).toEqual({ count: 1, dealValue: 1000 });
  });

  it('ignores a stage value that is not in the model enum', async () => {
    const res = await request(app).get('/api/contacts').query({ stage: 'not-a-stage' });

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(4);
  });

  it('filters by a real stage', async () => {
    const res = await request(app).get('/api/contacts').query({ stage: 'won' });

    expect(res.status).toBe(200);
    expect(res.body.map(contact => contact.name)).toEqual(['Sarnath Clinic']);
  });

  it('treats the search text as a literal', async () => {
    const literal = await request(app).get('/api/contacts').query({ search: 'kashi' });
    expect(literal.body).toHaveLength(1);

    const metacharacters = await request(app).get('/api/contacts').query({ search: '.*' });
    expect(metacharacters.body).toHaveLength(0);
  });

  it('caps the page size at 100', async () => {
    const res = await request(app).get('/api/contacts').query({ page: 1, limit: 5000 });

    expect(res.status).toBe(200);
    expect(res.body.limit).toBe(100);
  });
});

describe('GET /api/contacts/:id', () => {
  it('answers 404 for an identifier that matches nothing', async () => {
    const res = await request(app).get(`/api/contacts/${new mongoose.Types.ObjectId()}`);

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/Contact not found/);
  });

  it('returns the contact when it exists', async () => {
    const contact = await Contact.findOne({ name: 'Kashi Herbals' }).lean();

    const res = await request(app).get(`/api/contacts/${contact._id}`);

    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Kashi Herbals');
  });
});

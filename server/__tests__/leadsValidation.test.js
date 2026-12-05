const express = require('express');
const request = require('supertest');

jest.mock('../models/Lead');
jest.mock('../middleware/authorize', () => ({ authorize: () => (_req, _res, next) => next() }));
jest.mock('../middleware/idempotency', () => (_req, _res, next) => next());

const Lead = require('../models/Lead');
const router = require('../routes/crm/leads');

describe('Lead API input validation and bounded search', () => {
  let app;
  const leadId = '507f1f77bcf86cd799439011';
  let query;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/leads', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    query = {
      select: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([])
    };
    Lead.find.mockReturnValue(query);
    Lead.countDocuments.mockResolvedValue(0);
    Lead.create.mockImplementation(async value => ({ _id: leadId, ...value }));
  });

  test('escapes user search text before building regular expressions', async () => {
    const response = await request(app).get('/api/leads?search=a.*(b)');
    expect(response.status).toBe(200);
    expect(Lead.find).toHaveBeenCalledWith({
      $or: [
        { title: { $regex: 'a\\.\\*\\(b\\)', $options: 'i' } },
        { customerName: { $regex: 'a\\.\\*\\(b\\)', $options: 'i' } }
      ]
    });
  });

  test('rejects malformed stage and search filters', async () => {
    expect((await request(app).get('/api/leads?stage=unknown')).status).toBe(400);
    expect((await request(app).get('/api/leads?search[$ne]=x')).status).toBe(400);
    expect(Lead.find).not.toHaveBeenCalled();
  });

  test('caps pagination at 100 records and validates page numbers', async () => {
    expect((await request(app).get('/api/leads?page=1&limit=101')).status).toBe(400);
    expect((await request(app).get('/api/leads?page=0&limit=20')).status).toBe(400);
    expect(Lead.find).not.toHaveBeenCalled();

    const response = await request(app).get('/api/leads?limit=100');
    expect(response.status).toBe(200);
    expect(query.skip).toHaveBeenCalledWith(0);
    expect(query.limit).toHaveBeenCalledWith(100);
  });

  test('creates leads from an allowlist and rejects invalid business values', async () => {
    const invalid = await request(app).post('/api/leads').send({
      title: 'New opportunity', customerName: 'Customer', dealValue: -1
    });
    expect(invalid.status).toBe(400);
    expect(Lead.create).not.toHaveBeenCalled();

    const response = await request(app).post('/api/leads').send({
      title: ' New opportunity ',
      customerName: ' Customer ',
      stage: 'qualification',
      dealValue: '1200',
      assignedAgentId: 'attacker-controlled',
      firmId: 'another-firm',
      role: 'admin'
    });
    expect(response.status).toBe(201);
    expect(Lead.create).toHaveBeenCalledWith(expect.objectContaining({
      title: 'New opportunity',
      customerName: 'Customer',
      stage: 'qualification',
      dealValue: 1200,
      winProbability: 40
    }));
    expect(Lead.create.mock.calls[0][0]).not.toHaveProperty('firmId');
    expect(Lead.create.mock.calls[0][0]).not.toHaveProperty('assignedAgentId');
    expect(Lead.create.mock.calls[0][0]).not.toHaveProperty('role');
  });

  test('rejects invalid stage changes before reading a lead', async () => {
    const response = await request(app).patch('/api/leads/' + leadId + '/stage').send({ stage: 'closed' });
    expect(response.status).toBe(400);
    expect(Lead.findById).not.toHaveBeenCalled();
  });

  test('rejects malformed lead identifiers without returning a server error', async () => {
    const response = await request(app).patch('/api/leads/not-an-id/stage').send({ stage: 'won' });
    expect(response.status).toBe(400);
    expect(Lead.findById).not.toHaveBeenCalled();
  });

  test('sets the canonical probability when a lead changes stage', async () => {
    const lead = { _id: leadId, stage: 'lead', winProbability: 20, lostReason: '', save: jest.fn().mockResolvedValue(true) };
    Lead.findById.mockResolvedValue(lead);
    const response = await request(app).patch('/api/leads/' + leadId + '/stage').send({ stage: 'won' });
    expect(response.status).toBe(200);
    expect(lead.stage).toBe('won');
    expect(lead.winProbability).toBe(100);
    expect(lead.save).toHaveBeenCalled();
  });
});

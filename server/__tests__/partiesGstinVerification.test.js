const express = require('express');
const request = require('supertest');

const partiesRoutes = require('../routes/sales/parties');

let app;

beforeAll(() => {
  app = express();
  app.use(express.json());
  app.use('/api/parties', partiesRoutes);
});

describe('POST /api/parties/verify-gstin', () => {
  it('rejects a 15-character value that is not the standard GSTIN shape', async () => {
    const res = await request(app).post('/api/parties/verify-gstin').send({ gstin: '09AAAAA1111A1A1' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Invalid GSTIN format/);
  });

  it('rejects a value of the wrong length at the schema boundary', async () => {
    const res = await request(app).post('/api/parties/verify-gstin').send({ gstin: '09AAAAA1111A1Z' });

    expect(res.status).toBe(400);
  });

  it('rejects a GSTIN whose PAN block contains digits', async () => {
    const res = await request(app).post('/api/parties/verify-gstin').send({ gstin: '09AAA111111A1Z1' });

    expect(res.status).toBe(400);
  });

  it('answers with the state for a well-formed GSTIN and does not claim a lookup happened', async () => {
    const res = await request(app).post('/api/parties/verify-gstin').send({ gstin: '09AAAAA1111A1Z1' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      verified: false,
      formatValid: true,
      source: 'format-only',
      gstin: '09AAAAA1111A1Z1',
      state: 'Uttar Pradesh',
      placeOfSupply: '09-Uttar Pradesh',
    });
  });

  it('uppercases a lowercase GSTIN before validating it', async () => {
    const res = await request(app).post('/api/parties/verify-gstin').send({ gstin: '27abcde1234f1z5' });

    expect(res.status).toBe(200);
    expect(res.body.gstin).toBe('27ABCDE1234F1Z5');
    expect(res.body.state).toBe('Maharashtra');
  });

  it('accepts a padded GSTIN by trimming it before the length check', async () => {
    const res = await request(app).post('/api/parties/verify-gstin').send({ gstin: '  27ABCDE1234F1Z5  ' });

    expect(res.status).toBe(200);
    expect(res.body.gstin).toBe('27ABCDE1234F1Z5');
    expect(res.body.state).toBe('Maharashtra');
  });

  it('leaves state null for an unassigned state code', async () => {
    const res = await request(app).post('/api/parties/verify-gstin').send({ gstin: '99AAAAA1111A1Z1' });

    expect(res.status).toBe(200);
    expect(res.body.state).toBeNull();
    expect(res.body.placeOfSupply).toBe('99');
  });

  it('rejects an empty body through the schema before reaching the handler', async () => {
    const res = await request(app).post('/api/parties/verify-gstin').send({});

    expect(res.status).toBe(400);
  });
});

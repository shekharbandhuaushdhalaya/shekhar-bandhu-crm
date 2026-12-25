const http = require('http');
const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const requestId = require('../middleware/requestId');
const { centralErrorHandler } = require('../src/errorMiddleware');
const { router: clientErrorRoutes } = require('../routes/security/clientErrors');
const Job = require('../models/Job');
const jobQueue = require('../services/jobQueue');

jest.mock('../routes/auth/auth', () => ({
  authenticateToken: (req, res, next) => { req.user = { id: 'u1', name: 'Owner', role: 'owner' }; next(); },
}));
jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/publicTenant', () => ({ publicTenant: (req, res, next) => next() }));
jest.mock('cloudinary', () => ({ v2: { config: jest.fn(), uploader: { upload_stream: jest.fn() } } }));

const systemRoutes = require('../routes/system/system');

jest.setTimeout(60000);

let sink;
let received;
let webhook;

const settle = async (expected) => {
  for (let i = 0; i < 100 && received.length < expected; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

beforeAll(async () => {
  received = [];
  sink = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      received.push(JSON.parse(body));
      res.writeHead(204).end();
    });
  });
  await new Promise((resolve) => sink.listen(0, '127.0.0.1', resolve));
  webhook = `http://127.0.0.1:${sink.address().port}/events`;
  process.env.ERROR_TRACKING_WEBHOOK = webhook;
});

afterAll(async () => {
  delete process.env.ERROR_TRACKING_WEBHOOK;
  await new Promise((resolve) => sink.close(resolve));
});

beforeEach(() => {
  received.length = 0;
  delete process.env.ERROR_TEST_ENDPOINT;
  delete process.env.CLIENT_ERROR_REPORTING;
});

describe('a 5xx reaches the error sink', () => {
  let app;
  beforeAll(() => {
    app = express();
    app.use(requestId);
    app.use(express.json());
    app.get('/boom', (req, res, next) => next(Object.assign(new Error('exploded'), { status: 500 })));
    app.get('/bad-request', (req, res, next) => next(Object.assign(new Error('caller typed it wrong'), { status: 400 })));
    app.use(centralErrorHandler);
  });

  test('a thrown 500 is delivered with the request id', async () => {
    const res = await request(app).get('/boom');
    expect(res.status).toBe(500);
    await settle(1);
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ level: 'error', message: 'exploded', method: 'GET', path: '/boom' });
    expect(received[0].requestId).toBeTruthy();
  });

  test('a 4xx is the caller’s mistake and is not paged to anybody', async () => {
    const res = await request(app).get('/bad-request');
    expect(res.status).toBe(400);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(received).toHaveLength(0);
  });
});

describe('the deliberate error endpoint', () => {
  let app;
  beforeAll(() => {
    app = express();
    app.use(requestId);
    app.use(express.json());
    app.use('/api/system', systemRoutes);
    app.use(centralErrorHandler);
  });

  const confirm = { confirm: 'raise-a-500' };

  test('is invisible unless the flag is exactly true, even with the right body', async () => {
    const res = await request(app).post('/api/system/diagnostics/test-error').send(confirm);
    expect(res.status).toBe(404);
    expect(received).toHaveLength(0);
  });

  test('when switched on, throws through the central handler and lands in the sink', async () => {
    process.env.ERROR_TEST_ENDPOINT = 'true';
    const res = await request(app).post('/api/system/diagnostics/test-error').send(confirm);
    expect(res.status).toBe(500);
    expect(res.body.requestId).toBeTruthy();
    await settle(1);
    expect(received[0].message).toContain('Deliberate error');
  });

  test('when switched on but the body does not ask for it, answers 400 and sends nothing', async () => {
    process.env.ERROR_TEST_ENDPOINT = 'true';
    const res = await request(app).post('/api/system/diagnostics/test-error').send({ confirm: 'raise-a-400' });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('raise-a-500');
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(received).toHaveLength(0);
  });

  test('answers 400 when there is no body at all', async () => {
    process.env.ERROR_TEST_ENDPOINT = 'true';
    const res = await request(app).post('/api/system/diagnostics/test-error');
    expect(res.status).toBe(400);
    expect(received).toHaveLength(0);
  });

  test('any other spelling of the flag leaves it off', async () => {
    process.env.ERROR_TEST_ENDPOINT = '1';
    const res = await request(app).post('/api/system/diagnostics/test-error').send(confirm);
    expect(res.status).toBe(404);
  });

  test('the flag off and a wrong body together still answer 404, not 400', async () => {
    const res = await request(app).post('/api/system/diagnostics/test-error').send({ confirm: 'no' });
    expect(res.status).toBe(404);
    expect(received).toHaveLength(0);
  });
});

describe('crash reports from a screen', () => {
  let app;
  beforeAll(() => {
    app = express();
    app.use(requestId);
    app.use('/api/client-errors', express.json({ limit: '16kb' }), clientErrorRoutes);
  });

  test('accepts a report and forwards it with the screen context', async () => {
    const res = await request(app).post('/api/client-errors').send({
      name: 'TypeError',
      message: 'cannot read property of undefined',
      stack: 'at DoctorList',
      componentStack: 'in DoctorList\nin Tabs',
      screen: '/doctors',
      platform: 'android',
      appVersion: '1.4.2',
    });

    expect(res.status).toBe(204);
    await settle(1);
    expect(received[0]).toMatchObject({
      level: 'error',
      name: 'TypeError',
      message: 'cannot read property of undefined',
      method: 'CLIENT',
      path: '/doctors',
      platform: 'android',
      appVersion: '1.4.2',
    });
    expect(received[0].componentStack).toContain('in DoctorList');
  });

  test('the screen signature becomes the fingerprint, so the same crash groups across sessions', async () => {
    const res = await request(app).post('/api/client-errors').send({
      message: 'boom',
      screen: '/doctors',
      signature: 'TypeError | x is not a function | at DoctorList (bundle.js) | /doctors',
    });

    expect(res.status).toBe(204);
    await settle(1);
    expect(received[0].fingerprint).toBe('TypeError | x is not a function | at DoctorList (bundle.js) | /doctors');
  });

  test('a report without a signature falls back to the server fingerprint', async () => {
    const res = await request(app).post('/api/client-errors').send({ message: 'boom', name: 'Error' });

    expect(res.status).toBe(204);
    await settle(1);
    expect(received[0].fingerprint).toBeTruthy();
    expect(received[0].fingerprint).not.toBe('');
  });

  test('refuses a report with no message, and stores nothing', async () => {
    const res = await request(app).post('/api/client-errors').send({ name: 'Error' });
    expect(res.status).toBe(400);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(received).toHaveLength(0);
  });

  test('refuses a field nobody declared', async () => {
    const res = await request(app).post('/api/client-errors').send({ message: 'boom', password: 'hunter2' });
    expect(res.status).toBe(400);
  });

  test('refuses a body over the 16 kB ceiling', async () => {
    const res = await request(app).post('/api/client-errors').send({ message: 'boom', stack: 'a'.repeat(20000) });
    expect(res.status).toBe(413);
  });

  test('still answers 204 but sends nothing when CLIENT_ERROR_REPORTING is exactly false', async () => {
    process.env.CLIENT_ERROR_REPORTING = 'false';
    const res = await request(app).post('/api/client-errors').send({ message: 'boom', screen: '/doctors' });
    expect(res.status).toBe(204);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(received).toHaveLength(0);
  });

  test('keeps reporting when the value is misspelt', async () => {
    process.env.CLIENT_ERROR_REPORTING = 'FALSE';
    const res = await request(app).post('/api/client-errors').send({ message: 'boom', screen: '/doctors' });
    expect(res.status).toBe(204);
    await settle(1);
    expect(received[0]).toMatchObject({ message: 'boom', path: '/doctors' });
  });

  test('keeps validating the body while reporting is off', async () => {
    process.env.CLIENT_ERROR_REPORTING = 'false';
    const res = await request(app).post('/api/client-errors').send({ message: '' });
    expect(res.status).toBe(400);
    expect(received).toHaveLength(0);
  });
});

describe('the client error reporting flag', () => {
  const { clientErrorReportingEnabled } = require('../utils/featureFlags');

  test('is on unless the value is exactly false', () => {
    expect(clientErrorReportingEnabled({ CLIENT_ERROR_REPORTING: 'true' })).toBe(true);
    expect(clientErrorReportingEnabled({ CLIENT_ERROR_REPORTING: 'false' })).toBe(false);
    expect(clientErrorReportingEnabled({ CLIENT_ERROR_REPORTING: '' })).toBe(true);
    expect(clientErrorReportingEnabled({ CLIENT_ERROR_REPORTING: 'FALSE ' })).toBe(true);
    expect(clientErrorReportingEnabled({ CLIENT_ERROR_REPORTING: 'garbage' })).toBe(true);
    expect(clientErrorReportingEnabled({})).toBe(true);
  });
});

describe('a dead job is reported, a retry is not', () => {
  let mongoServer;
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  });
  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });
  beforeEach(async () => {
    await Job.deleteMany({});
    received.length = 0;
  });

  test('a job with no handler dies on its first attempt and reaches the sink', async () => {
    const job = await Job.create({ type: 'unregistered.job', firmId: new mongoose.Types.ObjectId(), maxAttempts: 1 });

    await jobQueue.processOne();

    const stored = await Job.findById(job._id);
    expect(stored.status).toBe('dead');
    await settle(1);
    expect(received).toHaveLength(1);
    expect(received[0].message).toContain('unregistered.job');
    expect(received[0].requestId).toBe(`job:${job._id}`);
  });

  test('a job that still has attempts left is left to the queue, quietly', async () => {
    const job = await Job.create({ type: 'unregistered.job', firmId: new mongoose.Types.ObjectId(), maxAttempts: 5 });

    await jobQueue.processOne();

    const stored = await Job.findById(job._id);
    expect(stored.status).toBe('queued');
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(received).toHaveLength(0);
  });

  test('a job with no firm is dead on arrival, and reported', async () => {
    const job = await Job.create({ type: 'unregistered.job', firmId: null, maxAttempts: 5 });

    await jobQueue.processOne();

    expect((await Job.findById(job._id)).status).toBe('dead');
    await settle(1);
    expect(received[0].message).toContain('missing firmId');
  });
});

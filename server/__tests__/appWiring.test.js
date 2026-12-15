process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_key_for_unit_tests';

const request = require('supertest');
const { app, setIo, corsOptions } = require('../src/app');

// `server.js` is an entrypoint: nothing imports it, so a broken mount order or a
// lost middleware would only show up in a deployment. These assertions cover the
// wiring that used to live inline in it — order, headers, 404 shape, the emitter.
describe('application wiring', () => {
  test('health answers even with no database connection', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.db).toBe('disconnected');
    expect(res.body.requestId).toBeTruthy();
  });

  test('readiness reports not-ready rather than pretending', async () => {
    const res = await request(app).get('/api/ready');
    expect(res.status).toBe(503);
    expect(res.body.ready).toBe(false);
  });

  test('security headers are applied before any route', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['content-security-policy-report-only']).toBeTruthy();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  test('the unknown-route response is JSON and carries the request id', async () => {
    const res = await request(app).get('/api/definitely-not-a-route');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Not found');
    expect(res.body.requestId).toBeTruthy();
  });

  test('CSP reports are accepted before the 2 MB parser, without a session', async () => {
    const res = await request(app)
      .post('/api/csp-report')
      .set('Content-Type', 'application/csp-report')
      .send({ 'csp-report': { 'violated-directive': 'script-src', 'blocked-uri': 'inline' } });
    expect(res.status).toBe(204);
  });

  test('the request-scoped emitter refuses to broadcast without a tenant', () => {
    const sent = [];
    setIo({ to: room => ({ emit: (event, payload) => sent.push({ room, event, payload }) }) });

    // The emitter middleware sits in the app stack; drive it directly so the test
    // covers the shipped middleware rather than a copy of it.
    const stack = (app.router || app._router).stack;
    const emitterLayer = stack.find(
      layer => typeof layer.handle === 'function' && /req\.io\s*=/.test(layer.handle.toString()),
    );
    expect(emitterLayer).toBeDefined();

    const req = {};
    emitterLayer.handle(req, {}, () => {});

    expect(req.io.emit('invoice:created', { id: 1 })).toBe(false);
    expect(sent).toHaveLength(0);
    expect(req.io.toFirm('firm-1', 'invoice:created', { id: 1 })).toBe(true);
    expect(sent[0]).toEqual({ room: 'firm:firm-1', event: 'invoice:created', payload: { id: 1 } });
    expect(req.io.toUser('user-1', 'notice', { id: 2 })).toBe(true);
    expect(sent[1]).toEqual({ room: 'user:user-1', event: 'notice', payload: { id: 2 } });
  });

  test('authenticated API routes stay closed without a token', async () => {
    for (const path of ['/api/invoices', '/api/customers', '/api/products']) {
      const res = await request(app).get(path);
      expect(res.status).toBe(401);
    }
  });

  test('socket CORS uses the same allow-list as HTTP', () => {
    expect(corsOptions.credentials).toBe(true);
    expect(typeof corsOptions.origin).toBe('function');
  });
});

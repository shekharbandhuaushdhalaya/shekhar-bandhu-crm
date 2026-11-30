const { createHealthHandlers } = require('../utils/healthChecks');
function makeResponse() {
  return { statusCode: null, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}
describe('health and readiness handlers', () => {
  let mongoose;
  let runtime;
  let handlers;
  beforeEach(() => {
    mongoose = { connection: { readyState: 1 } };
    runtime = { uptime: jest.fn(() => 123.5) };
    handlers = createHealthHandlers(mongoose, runtime, { APP_VERSION: 'test-build-42' });
  });
  it('reports process health and build metadata without claiming database readiness', () => {
    mongoose.connection.readyState = 0;
    const res = makeResponse();
    handlers.healthHandler({ requestId: 'req-health' }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ status: 'ok', db: 'disconnected', uptime: 123.5, version: 'test-build-42', requestId: 'req-health' });
  });
  it('returns ready only when MongoDB is connected', () => {
    const res = makeResponse();
    handlers.readinessHandler({ requestId: 'req-ready' }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ready: true, db: 'connected', requestId: 'req-ready' });
  });
  it('returns 503 while MongoDB is disconnected', () => {
    mongoose.connection.readyState = 2;
    const res = makeResponse();
    handlers.readinessHandler({ requestId: 'req-not-ready' }, res);
    expect(res.statusCode).toBe(503);
    expect(res.body).toEqual({ ready: false, db: 'disconnected', requestId: 'req-not-ready' });
  });
  it('uses a safe default version when APP_VERSION is absent', () => {
    handlers = createHealthHandlers(mongoose, runtime, {});
    const res = makeResponse();
    handlers.healthHandler({ requestId: 'req-default-version' }, res);
    expect(res.body.version).toBe('1.0.0');
  });
});

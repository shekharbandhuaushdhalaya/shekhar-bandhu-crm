const { createHealthHandlers } = require('../utils/healthChecks');
function makeResponse() {
  return { statusCode: null, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}
const workload = { lastAutomationRunAt: new Date('2026-12-01T00:00:00Z'), automationAgeMinutes: 42, deadJobs: 1, queuedJobs: 3 };
describe('health and readiness handlers', () => {
  let mongoose;
  let runtime;
  let handlers;
  beforeEach(() => {
    mongoose = { connection: { readyState: 1 } };
    runtime = { uptime: jest.fn(() => 123.5) };
    handlers = createHealthHandlers(mongoose, runtime, { APP_VERSION: 'test-build-42' }, async () => workload);
  });
  it('reports process health and build metadata without claiming database readiness', () => {
    mongoose.connection.readyState = 0;
    const res = makeResponse();
    handlers.healthHandler({ requestId: 'req-health' }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ status: 'ok', db: 'disconnected', uptime: 123.5, version: 'test-build-42', commit: null, requestId: 'req-health' });
  });
  it('names the deployed commit when the platform supplies one', () => {
    handlers = createHealthHandlers(mongoose, runtime, { RENDER_GIT_COMMIT: 'abc1234' }, async () => workload);
    const res = makeResponse();
    handlers.healthHandler({ requestId: 'req-commit' }, res);
    expect(res.body.commit).toBe('abc1234');
  });
  it('returns ready only when MongoDB is connected, and says what the worker has done', async () => {
    const res = makeResponse();
    await handlers.readinessHandler({ requestId: 'req-ready' }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ready: true, db: 'connected', workload, requestId: 'req-ready' });
  });
  it('returns 503 while MongoDB is disconnected', async () => {
    mongoose.connection.readyState = 2;
    const res = makeResponse();
    await handlers.readinessHandler({ requestId: 'req-not-ready' }, res);
    expect(res.statusCode).toBe(503);
    expect(res.body).toEqual({ ready: false, db: 'disconnected', requestId: 'req-not-ready' });
  });
  it('stays ready when the workload query fails, and reports why', async () => {
    handlers = createHealthHandlers(mongoose, runtime, {}, async () => { throw new Error('slow query'); });
    const res = makeResponse();
    await handlers.readinessHandler({ requestId: 'req-slow' }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.ready).toBe(true);
    expect(res.body.workload).toEqual({ error: 'slow query' });
  });
  it('uses a safe default version when APP_VERSION is absent', () => {
    handlers = createHealthHandlers(mongoose, runtime, {}, async () => workload);
    const res = makeResponse();
    handlers.healthHandler({ requestId: 'req-default-version' }, res);
    expect(res.body.version).toBe('1.0.0');
  });
});

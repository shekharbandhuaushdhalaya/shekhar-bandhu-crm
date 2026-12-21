const { createHealthHandlers, buildSchedulerHealth, SCHEDULER_INTERVALS_MS } = require('../utils/healthChecks');
function makeResponse() {
  return { statusCode: null, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}
const workload = { lastAutomationRunAt: new Date('2026-12-01T00:00:00Z'), automationAgeMinutes: 42, deadJobs: 1, queuedJobs: 3 };
const NOW = new Date('2026-12-21T12:00:00Z');
const clock = () => NOW;
const noRuns = async () => ({});
describe('health and readiness handlers', () => {
  let mongoose;
  let runtime;
  let handlers;
  beforeEach(() => {
    mongoose = { connection: { readyState: 1 } };
    runtime = { uptime: jest.fn(() => 123.5) };
    handlers = createHealthHandlers(mongoose, runtime, { APP_VERSION: 'test-build-42' }, async () => workload, noRuns, clock);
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
    expect(res.body).toEqual({
      ready: true,
      db: 'connected',
      workload,
      schedulers: buildSchedulerHealth({ runs: {}, now: NOW }),
      requestId: 'req-ready',
    });
  });
  it('returns 503 while MongoDB is disconnected', async () => {
    mongoose.connection.readyState = 2;
    const res = makeResponse();
    await handlers.readinessHandler({ requestId: 'req-not-ready' }, res);
    expect(res.statusCode).toBe(503);
    expect(res.body).toEqual({ ready: false, db: 'disconnected', requestId: 'req-not-ready' });
  });
  it('stays ready when the workload query fails, and reports why', async () => {
    handlers = createHealthHandlers(mongoose, runtime, {}, async () => { throw new Error('slow query'); }, noRuns, clock);
    const res = makeResponse();
    await handlers.readinessHandler({ requestId: 'req-slow' }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.ready).toBe(true);
    expect(res.body.workload).toEqual({ error: 'slow query' });
    expect(Array.isArray(res.body.schedulers)).toBe(true);
  });
  it('uses a safe default version when APP_VERSION is absent', () => {
    handlers = createHealthHandlers(mongoose, runtime, {}, async () => workload, noRuns, clock);
    const res = makeResponse();
    handlers.healthHandler({ requestId: 'req-default-version' }, res);
    expect(res.body.version).toBe('1.0.0');
  });
});

describe('scheduler freshness in the readiness payload', () => {
  const entry = (schedulers, name) => schedulers.find(item => item.name === name);

  it('names every automation rule type plus the digest and expiry sweeps', () => {
    const names = Object.keys(SCHEDULER_INTERVALS_MS);
    for (const type of ['expiry_watch', 'dunning', 'reorder', 'licence_renewal', 'payment_run']) {
      expect(names).toContain(`automation:${type}`);
    }
    expect(names).toContain('daily-digest');
    expect(names).toContain('expiry-watch');
  });

  it('reports ok when a scheduler ran inside twice its interval', () => {
    const schedulers = buildSchedulerHealth({ runs: { 'expiry-watch': new Date('2026-12-21T09:00:00Z') }, now: NOW });
    expect(entry(schedulers, 'expiry-watch')).toEqual({
      name: 'expiry-watch',
      lastRunAt: new Date('2026-12-21T09:00:00Z'),
      ageSeconds: 3 * 60 * 60,
      status: 'ok',
    });
  });

  it('reports late once the age passes twice the interval', () => {
    const schedulers = buildSchedulerHealth({ runs: { 'expiry-watch': new Date('2026-12-20T23:00:00Z') }, now: NOW });
    expect(entry(schedulers, 'expiry-watch').status).toBe('late');
    expect(entry(schedulers, 'expiry-watch').ageSeconds).toBe(13 * 60 * 60);
  });

  it('reports a scheduler that has never run without inventing a time', () => {
    const schedulers = buildSchedulerHealth({ runs: {}, now: NOW });
    expect(entry(schedulers, 'daily-digest')).toEqual({
      name: 'daily-digest',
      lastRunAt: null,
      ageSeconds: null,
      status: 'ok',
    });
  });

  it('keeps the readiness status at 200 when a scheduler is late', async () => {
    const late = async () => ({ dunning: new Date('2026-12-01T00:00:00Z') });
    const handlers = createHealthHandlers({ connection: { readyState: 1 } }, { uptime: () => 1 }, {}, async () => workload, late, clock);
    const res = makeResponse();
    await handlers.readinessHandler({ requestId: 'req-late' }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.ready).toBe(true);
    expect(res.body.schedulers.filter(item => item.status === 'late').map(item => item.name)).toEqual(['automation:dunning']);
  });

  it('reports a failing scheduler read without changing the status code', async () => {
    const broken = async () => { throw new Error('rule read timed out'); };
    const handlers = createHealthHandlers({ connection: { readyState: 1 } }, { uptime: () => 1 }, {}, async () => workload, broken, clock);
    const res = makeResponse();
    await handlers.readinessHandler({ requestId: 'req-broken' }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.schedulers).toEqual({ error: 'rule read timed out' });
  });
});

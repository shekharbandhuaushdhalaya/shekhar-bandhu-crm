const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const yaml = require('js-yaml');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { buildSchedulerHealth, SCHEDULER_INTERVALS_MS } = require('../utils/healthChecks');
const { recordRun, latestRunPerName, RETENTION_PURGE } = require('../utils/scheduledJobRun');
const ScheduledJobRun = require('../models/ScheduledJobRun');

const blueprint = yaml.load(fs.readFileSync(path.join(__dirname, '..', '..', 'render.yaml'), 'utf8'));
const purgeCron = (blueprint.services || []).find(service => String(service.dockerCommand || '').includes('purge-expired-data'));
const envOf = service => Object.fromEntries((service.envVars || []).map(variable => [variable.key, variable]));

describe('the retention purge has a schedule, and a way to notice it missed one', () => {
  it('the blueprint runs the purge weekly, with deletion allowed explicitly', () => {
    expect(purgeCron).toBeTruthy();
    expect(purgeCron.dockerCommand).toBe('node scripts/purge-expired-data.js --apply');
    expect(purgeCron.schedule.split(/\s+/)).toHaveLength(5);
    expect(envOf(purgeCron).ALLOW_DESTRUCTIVE_DATA_SCRIPT.value).toBe('YES');
    expect(envOf(purgeCron).MONGODB_URI.sync).toBe(false);
    expect(purgeCron.autoDeployTrigger).toBe('off');
  });

  it('the purge is in the readiness probe, so a stopped schedule reads as late', () => {
    expect(SCHEDULER_INTERVALS_MS[RETENTION_PURGE]).toBe(7 * 24 * 60 * 60 * 1000);
    const now = new Date('2026-12-21T00:00:00Z');
    const old = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000);
    const health = buildSchedulerHealth({ runs: { [RETENTION_PURGE]: old }, now });
    const entry = health.find(row => row.name === RETENTION_PURGE);
    expect(entry.status).toBe('late');
    // One missed week is not an alarm: a run that is 10 days old is still inside two intervals.
    const recent = buildSchedulerHealth({ runs: { [RETENTION_PURGE]: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000) }, now });
    expect(recent.find(row => row.name === RETENTION_PURGE).status).toBe('ok');
  });
});

describe('a run leaves a row and no record contents', () => {
  let mongoServer;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  }, 60000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => { await ScheduledJobRun.deleteMany({}); });

  it('keeps counts per collection, and the newest run answers for the job', async () => {
    const first = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await recordRun({ name: RETENTION_PURGE, startedAt: first, summary: { rules: [{ collection: 'emaillogs', matched: 4, changed: 4 }] } });
    await recordRun({ name: RETENTION_PURGE, startedAt: new Date(), summary: { rules: [{ collection: 'emaillogs', matched: 1, changed: 1 }] } });

    const runs = await latestRunPerName();

    expect(Object.keys(runs)).toEqual([RETENTION_PURGE]);
    expect(runs[RETENTION_PURGE].status).toBe('ok');
    expect(runs[RETENTION_PURGE].lastRunAt.getTime()).toBeGreaterThan(first.getTime());
  });

  it('a failed run is recorded as failed rather than looking like a success', async () => {
    await recordRun({ name: RETENTION_PURGE, startedAt: new Date(), status: 'failed', summary: { error: 'connection lost' } });
    const runs = await latestRunPerName();
    expect(runs[RETENTION_PURGE].status).toBe('failed');
  });
});

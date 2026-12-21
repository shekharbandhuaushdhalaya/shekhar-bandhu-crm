const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const DrugLicense = require('../models/DrugLicense');
const Task = require('../models/Task');
const licenceRenewal = require('../services/rules/licenceRenewal');
const automationRules = require('../services/automationRules');
const { runWithTenant } = require('../utils/tenantContext');

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const inFirm = (fn) => runWithTenant({ firmId, userId: new mongoose.Types.ObjectId() }, fn);

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await DrugLicense.deleteMany({});
  await Task.deleteMany({});
});

const NOW = new Date('2026-12-10T06:00:00.000Z');
const daysFromNow = (days) => new Date(NOW.getTime() + days * 24 * 3600 * 1000);

const makeLicence = (overrides = {}) => inFirm(() => DrugLicense.create({
  licenseNo: 'UP-AY-25D-0091',
  title: 'Ayurvedic manufacturing licence',
  issuingAuthority: 'Ayurvedic and Unani Services, Uttar Pradesh',
  issuedDate: new Date('2021-03-01T00:00:00.000Z'),
  expiryDate: daysFromNow(20),
  ...overrides,
}));

const run = (options = {}) => inFirm(() => licenceRenewal.run({ rule: {}, now: NOW, ...options }));

describe('the windows', () => {
  test.each([
    [90, null],
    [61, null],
    [60, 60],
    [45, 60],
    [30, 30],
    [12, 30],
    [7, 7],
    [1, 7],
    [0, 0],
    [-4, 0],
  ])('%i days left falls in window %s', (daysLeft, expected) => {
    expect(licenceRenewal.windowFor(daysLeft, [60, 30, 7])).toBe(expected);
  });

  test('the default windows are 90, 60 and 30 days', () => {
    expect(licenceRenewal.DEFAULTS.windows).toEqual([90, 60, 30]);
  });

  test('a firm can narrow the windows, and they are normalised', () => {
    expect(licenceRenewal.configOf({ config: { windows: [10, 45, 45] } }).windows).toEqual([45, 10]);
  });
});

describe('raising', () => {
  test('one task for a licence inside the widest window, due on the expiry date', async () => {
    const licence = await makeLicence({ expiryDate: daysFromNow(20) });
    const summary = await run();

    expect(summary.raised).toBe(1);
    const task = await Task.findOne({ subjectType: 'drug_licence', subjectId: licence._id });
    expect(task).not.toBeNull();
    expect(task.subjectWindow).toBe(30);
    expect(task.dueDate.toISOString()).toBe(licence.expiryDate.toISOString());
    expect(task.title).toContain('expires in 20 days');
    expect(task.priority).toBe('medium');
    expect(task.completed).toBe(false);
    expect(task.sourceRule).toBe('licence_renewal');
  });

  test('a licence beyond the widest window is left alone', async () => {
    await makeLicence({ expiryDate: daysFromNow(120) });
    const summary = await run();
    expect(summary.raised).toBe(0);
    expect(await Task.countDocuments({})).toBe(0);
  });

  test('a licence inside the urgent days is high priority even in the 30-day window', async () => {
    await makeLicence({ expiryDate: daysFromNow(5) });
    await run();
    const task = await Task.findOne({ subjectType: 'drug_licence' });
    expect(task.subjectWindow).toBe(30);
    expect(task.priority).toBe('high');
  });
});

describe('idempotency', () => {
  test('a second pass raises nothing for the same window', async () => {
    await makeLicence({ expiryDate: daysFromNow(20) });
    await run();
    const second = await run();
    expect(second.raised).toBe(0);
    expect(second.skippedExisting).toBe(1);
    expect(await Task.countDocuments({})).toBe(1);
  });

  test('a completed task in the same window is not raised again', async () => {
    const licence = await makeLicence({ expiryDate: daysFromNow(20) });
    await run();
    await Task.updateOne({ subjectId: licence._id }, { $set: { completed: true, status: 'completed' } });
    const second = await run();
    expect(second.raised).toBe(0);
    expect(await Task.countDocuments({})).toBe(1);
  });

  test('the next window raises its own task even when the earlier one is still open', async () => {
    const licence = await makeLicence({ expiryDate: daysFromNow(55) });
    const first = await run();
    expect(first.raised).toBe(1);

    // Five weeks later the same licence is 20 days out: inside the 30-day window.
    const later = new Date(NOW.getTime() + 35 * 24 * 3600 * 1000);
    const second = await inFirm(() => licenceRenewal.run({ rule: {}, now: later }));

    expect(second.raised).toBe(1);
    expect(await Task.countDocuments({ subjectType: 'drug_licence', subjectId: licence._id })).toBe(2);
    const windows = (await Task.find({ subjectId: licence._id }).lean()).map((task) => task.subjectWindow).sort();
    expect(windows).toEqual([30, 60]);
  });

  test('the overdue reminder is raised once and stays open', async () => {
    await makeLicence({ expiryDate: daysFromNow(-3) });
    const first = await run();
    expect(first.raised).toBe(1);
    const task = await Task.findOne({ subjectType: 'drug_licence' });
    expect(task.title).toContain('expired 3 days ago');
    expect(task.priority).toBe('high');
    expect(task.subjectWindow).toBe(0);
    expect(task.completed).toBe(false);

    const second = await run();
    expect(second.raised).toBe(0);
    expect(await Task.countDocuments({})).toBe(1);
  });

  test('a licence that goes from 7 days to overdue gets one more task, not a stream of them', async () => {
    const licence = await makeLicence({ expiryDate: daysFromNow(3) });
    await run();
    const afterExpiry = new Date(NOW.getTime() + 10 * 24 * 3600 * 1000);
    const second = await inFirm(() => licenceRenewal.run({ rule: {}, now: afterExpiry }));
    const third = await inFirm(() => licenceRenewal.run({ rule: {}, now: afterExpiry }));
    expect(second.raised).toBe(1);
    expect(third.raised).toBe(0);
    expect(await Task.countDocuments({ subjectId: licence._id })).toBe(2);
  });
});

describe('renewing', () => {
  test('closes every open reminder for the licence and says why', async () => {
    const licence = await makeLicence({ expiryDate: daysFromNow(20) });
    await run();
    // A second window is open too, so the close has more than one task to work on.
    await inFirm(() => Task.create({
      title: 'Chase the renewal',
      dueDate: licence.expiryDate,
      subjectType: 'drug_licence',
      subjectId: licence._id,
      subjectWindow: 60,
      sourceRule: 'licence_renewal',
    }));

    const closed = await inFirm(() => licenceRenewal.closeOpenTasks({ licenceId: licence._id }));

    expect(closed).toBe(2);
    const tasks = await Task.find({ subjectId: licence._id });
    expect(tasks.every((task) => task.completed === true && task.status === 'completed')).toBe(true);
    expect(tasks[0].completedAt).toBeInstanceOf(Date);
    expect(tasks[0].desc).toContain('Closed: licence renewed');
  });

  test('leaves a task that was already completed alone', async () => {
    const licence = await makeLicence({ expiryDate: daysFromNow(20) });
    await run();
    const task = await Task.findOne({ subjectId: licence._id });
    task.status = 'completed';
    await task.save();
    const before = (await Task.findById(task._id)).completedAt;

    const closed = await inFirm(() => licenceRenewal.closeOpenTasks({ licenceId: licence._id }));

    expect(closed).toBe(0);
    expect((await Task.findById(task._id)).completedAt).toEqual(before);
  });

  test('a renewed licence raises nothing on the next pass', async () => {
    const licence = await makeLicence({ expiryDate: daysFromNow(20) });
    await run();
    await inFirm(() => licenceRenewal.closeOpenTasks({ licenceId: licence._id }));
    const later = await inFirm(() => licenceRenewal.run({ rule: {}, now: NOW }));
    expect(later.raised).toBe(0);
  });
});

describe('the dry run', () => {
  test('counts what it would raise and writes nothing', async () => {
    await makeLicence({ expiryDate: daysFromNow(20) });
    await makeLicence({ licenseNo: 'UP-AY-25D-0092', expiryDate: daysFromNow(-2) });

    const summary = await run({ dryRun: true });
    expect(summary.dryRun).toBe(true);
    expect(summary.wouldRaise).toBe(2);
    expect(summary.raised).toBe(0);
    expect(await Task.countDocuments({})).toBe(0);
  });

  test('a dry run and a real run agree on the count', async () => {
    await makeLicence({ expiryDate: daysFromNow(58) });
    await makeLicence({ licenseNo: 'UP-AY-25D-0093', expiryDate: daysFromNow(25) });
    await makeLicence({ licenseNo: 'UP-AY-25D-0094', expiryDate: daysFromNow(200) });

    const dry = await run({ dryRun: true });
    const real = await run();
    expect(dry.wouldRaise).toBe(real.raised);
    expect(real.raised).toBe(2);
  });
});

describe('the manual run', () => {
  test('runRule passes dryRun through and does not stamp lastRunAt', async () => {
    await makeLicence({ expiryDate: daysFromNow(20) });
    const summary = await inFirm(() => automationRules.runRule('licence_renewal', { now: NOW, dryRun: true }));
    expect(summary.wouldRaise).toBe(1);
    expect(summary.raised).toBe(0);
    expect(await Task.countDocuments({})).toBe(0);

    const rule = (await inFirm(() => automationRules.listRules())).find((entry) => entry.type === 'licence_renewal');
    expect(rule.lastRunAt || null).toBeNull();
  });
});

describe('the registration', () => {
  test('the rule is known, so the daily pass can run it', () => {
    expect(automationRules.isKnownType('licence_renewal')).toBe(true);
  });

  test('the rule is created disabled: nothing runs until an owner enables it', async () => {
    const rule = (await inFirm(() => automationRules.listRules())).find((entry) => entry.type === 'licence_renewal');
    expect(rule.enabled).toBe(false);
  });
});

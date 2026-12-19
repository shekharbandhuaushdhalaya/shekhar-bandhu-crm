const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const DrugLicense = require('../models/DrugLicense');
const Task = require('../models/Task');
const licenceRenewal = require('../services/rules/licenceRenewal');
const automationRules = require('../services/automationRules');

let mongoServer;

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
const daysFromNow = days => new Date(NOW.getTime() + days * 24 * 3600 * 1000);

const makeLicence = overrides => DrugLicense.create({
  licenseNo: 'UP-AY-25D-0091',
  title: 'Ayurvedic manufacturing licence',
  issuingAuthority: 'Ayurvedic and Unani Services, Uttar Pradesh',
  issuedDate: new Date('2021-03-01T00:00:00.000Z'),
  expiryDate: daysFromNow(20),
  ...overrides,
});

describe('the licence renewal rule', () => {
  test('raises one task for a licence inside the window, due on the expiry date', async () => {
    const licence = await makeLicence({ expiryDate: daysFromNow(20) });
    const summary = await licenceRenewal.run({ rule: { config: { leadDays: 30 } }, now: NOW });

    expect(summary.raised).toBe(1);
    const task = await Task.findOne({ subjectType: 'drug_licence', subjectId: licence._id });
    expect(task).not.toBeNull();
    expect(task.dueDate.toISOString()).toBe(licence.expiryDate.toISOString());
    expect(task.title).toContain('expires in 20 days');
    expect(task.priority).toBe('medium');
    expect(task.completed).toBe(false);
  });

  test('leaves a licence outside the window alone', async () => {
    await makeLicence({ expiryDate: daysFromNow(120) });
    const summary = await licenceRenewal.run({ rule: { config: { leadDays: 30 } }, now: NOW });
    expect(summary.raised).toBe(0);
    expect(await Task.countDocuments({})).toBe(0);
  });

  test('a second pass does not raise the same licence twice', async () => {
    await makeLicence({ expiryDate: daysFromNow(10) });
    await licenceRenewal.run({ rule: { config: { leadDays: 30 } }, now: NOW });
    const second = await licenceRenewal.run({ rule: { config: { leadDays: 30 } }, now: NOW });
    expect(second.raised).toBe(0);
    expect(second.skippedOpen).toBe(1);
    expect(await Task.countDocuments({})).toBe(1);
  });

  test('an expired licence is raised urgently, because the reminder must not vanish at expiry', async () => {
    await makeLicence({ expiryDate: daysFromNow(-3) });
    const summary = await licenceRenewal.run({ rule: { config: { leadDays: 30 } }, now: NOW });
    expect(summary.raised).toBe(1);
    const task = await Task.findOne({ subjectType: 'drug_licence' });
    expect(task.title).toContain('expired 3 days ago');
    expect(task.priority).toBe('high');
  });

  test('a completed task does not stop the next pass raising a fresh one', async () => {
    const licence = await makeLicence({ expiryDate: daysFromNow(15) });
    await licenceRenewal.run({ rule: { config: { leadDays: 30 } }, now: NOW });
    await Task.updateOne({ subjectId: licence._id }, { $set: { completed: true, status: 'completed' } });
    const second = await licenceRenewal.run({ rule: { config: { leadDays: 30 } }, now: NOW });
    expect(second.raised).toBe(1);
    expect(await Task.countDocuments({ subjectType: 'drug_licence' })).toBe(2);
  });

  test('the rule is registered, so the daily pass will run it', () => {
    expect(automationRules.isKnownType('licence_renewal')).toBe(true);
  });
});

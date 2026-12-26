/**
 * P-09: the retention policy is a promise, so it is tested like one.
 *
 * The dry run must change nothing, the apply must touch only what is past its window, and an
 * erasure must remove the person without removing the money.
 */
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { purge, policyTable, cutoffFor, daysFromEnv, DAY_MS } = require('../services/retentionPolicy');
const { erasePersonalData, ERASED } = require('../services/personalDataErasure');
const { requireApplyConsent } = require('../scripts/destructive-script-guard');
const EmailLog = require('../models/EmailLog');
const AuditLog = require('../models/AuditLog');
const Lead = require('../models/Lead');
const Customer = require('../models/Customer');
const Contact = require('../models/Contact');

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
  await Promise.all([
    EmailLog.deleteMany({}),
    AuditLog.deleteMany({}),
    Lead.deleteMany({}),
    Customer.deleteMany({}),
    Contact.deleteMany({}),
  ]);
});

const daysAgo = days => new Date(Date.now() - days * DAY_MS);

describe('the policy describes itself', () => {
  test('every rule names what it holds, why, and what it does', () => {
    const table = policyTable();
    expect(table.length).toBeGreaterThan(0);
    for (const rule of table) {
      expect(rule.collection).toMatch(/\w+/);
      expect(['delete', 'anonymise']).toContain(rule.action);
      expect(Number.isInteger(rule.days)).toBe(true);
      expect(rule.days).toBeGreaterThanOrEqual(0);
      expect(rule.holds.length).toBeGreaterThan(10);
      expect(rule.reason.length).toBeGreaterThan(20);
    }
  });

  test('financial collections are not in the policy at all', () => {
    const collections = policyTable().map(rule => rule.collection.toLowerCase());
    for (const money of ['invoices', 'payments', 'creditnotes', 'ledgerentries']) {
      expect(collections.join(' ')).not.toContain(money);
    }
  });

  test('a window is a whole number of days, and a typo is refused', () => {
    expect(daysFromEnv('RETENTION_NOT_SET_ANYWHERE', 42)).toBe(42);
    process.env.RETENTION_TEST_WINDOW = '30';
    expect(daysFromEnv('RETENTION_TEST_WINDOW', 1)).toBe(30);
    process.env.RETENTION_TEST_WINDOW = 'thirty';
    expect(() => daysFromEnv('RETENTION_TEST_WINDOW', 1)).toThrow(/whole number of days/);
    delete process.env.RETENTION_TEST_WINDOW;
  });

  test('a cutoff sits the window behind now', () => {
    const now = new Date('2026-12-10T00:00:00.000Z');
    expect(cutoffFor(30, now).toISOString()).toBe('2026-11-10T00:00:00.000Z');
    expect(cutoffFor(0, now).toISOString()).toBe(now.toISOString());
  });
});

describe('the purge', () => {
  beforeEach(async () => {
    await EmailLog.create([
      { to: 'old@example.com', subject: 'Invoice', createdAt: daysAgo(200), updatedAt: daysAgo(200) },
      { to: 'new@example.com', subject: 'Invoice', createdAt: daysAgo(10), updatedAt: daysAgo(10) },
    ]);
    await AuditLog.create([
      { action: 'LOGIN_SUCCESS', description: 'signed in', createdAt: daysAgo(400), updatedAt: daysAgo(400) },
      { action: 'LOGIN_SUCCESS', description: 'signed in', createdAt: daysAgo(5), updatedAt: daysAgo(5) },
    ]);
    await Lead.create({
      title: 'Jaipur order',
      customerName: 'Meera Sharma',
      contactPhone: '9876543210',
      contactEmail: 'meera@example.com',
      dealValue: 25000,
      stage: 'won',
    });
    await Lead.updateOne({ customerName: 'Meera Sharma' }, { $set: { updatedAt: daysAgo(800) } }, { timestamps: false });
  });

  test('a dry run reports what it would touch and changes nothing', async () => {
    const before = {
      email: await EmailLog.countDocuments({}),
      audit: await AuditLog.countDocuments({}),
      leadName: (await Lead.findOne({}).lean()).customerName,
    };
    const rows = await purge({ apply: false });
    const email = rows.find(row => row.id === 'emailLog');
    const audit = rows.find(row => row.id === 'auditLog');
    const leads = rows.find(row => row.id === 'closedLeadContact');
    expect(email.matched).toBe(1);
    expect(audit.matched).toBe(1);
    expect(leads.matched).toBe(1);
    expect(email.changed).toBe(0);
    expect(await EmailLog.countDocuments({})).toBe(before.email);
    expect(await AuditLog.countDocuments({})).toBe(before.audit);
    expect((await Lead.findOne({}).lean()).customerName).toBe(before.leadName);
  });

  test('applying past the window removes the expired rows and keeps the rest', async () => {
    const rows = await purge({ apply: true });
    expect(rows.find(row => row.id === 'emailLog').changed).toBe(1);
    expect(rows.find(row => row.id === 'auditLog').changed).toBe(1);
    expect(await EmailLog.countDocuments({ to: 'old@example.com' })).toBe(0);
    expect(await EmailLog.countDocuments({ to: 'new@example.com' })).toBe(1);
    expect(await AuditLog.countDocuments({ description: 'signed in' })).toBe(1);
  });

  test('a closed lead keeps its numbers and loses the person', async () => {
    await purge({ apply: true });
    const lead = await Lead.findOne({}).lean();
    expect(lead.customerName).toBe('Erased lead');
    expect(lead.contactPhone).toBe('');
    expect(lead.contactEmail).toBe('');
    expect(lead.dealValue).toBe(25000);
    expect(lead.stage).toBe('won');
  });

  test('an open lead is left alone however old it is', async () => {
    await Lead.deleteMany({});
    await Lead.create({ title: 'Still talking', customerName: 'Anil', dealValue: 1000, stage: 'negotiation' });
    await Lead.updateOne({ customerName: 'Anil' }, { $set: { updatedAt: daysAgo(900) } }, { timestamps: false });
    await purge({ apply: true });
    expect((await Lead.findOne({}).lean()).customerName).toBe('Anil');
  });
});

describe('erasing a person', () => {
  test('a dry run names the fields and keeps the record intact', async () => {
    const customer = await Customer.create({ name: 'Meera Sharma', phone: '9876543210', email: 'meera@example.com', regularBalance: 12500 });

    const result = await erasePersonalData('customer', customer._id);

    expect(result.applied).toBe(false);
    expect(result.fields).toContain('name');
    expect(result.fields).toContain('phone');
    const reloaded = await Customer.findById(customer._id).lean();
    expect(reloaded.name).toBe('Meera Sharma');
    expect(reloaded.phone).toBe('9876543210');
  });

  test('applying removes the identity, keeps the balance, and leaves an audit trail', async () => {
    const customer = await Customer.create({
      name: 'Meera Sharma',
      contactPerson: 'Meera',
      phone: '9876543210',
      email: 'meera@example.com',
      gstin: '29ABCDE1234F1Z5',
      billingAddress: { street: '12 MG Road', city: 'Pune', pin: '411001', state: 'Maharashtra' },
      regularBalance: 12500,
    });

    await erasePersonalData('customer', customer._id, { apply: true });

    const reloaded = await Customer.findById(customer._id).lean();
    expect(reloaded.name).toBe(ERASED);
    expect(reloaded.phone).toBe('');
    expect(reloaded.email).toBe('');
    expect(reloaded.gstin).toBe('');
    expect(reloaded.billingAddress.street).toBe('');
    expect(reloaded.regularBalance).toBe(12500);

    const audit = await AuditLog.findOne({ action: 'PERSONAL_DATA_ERASED' }).lean();
    expect(audit).toBeTruthy();
    expect(audit.resourceId).toBe(String(customer._id));
  });

  test('a contact loses its identity and its free-text notes, and keeps the deal', async () => {
    const contact = await Contact.create({
      name: 'Rakesh Patil',
      company: 'Patil Medical',
      email: 'rakesh@example.com',
      phone: '9822011223',
      city: 'Nashik',
      areaName: 'Panchavati',
      latitude: 20.0056,
      stage: 'negotiation',
      dealValue: 84000,
      leadSource: 'IndiaMart',
      interactions: [{ type: 'call', note: 'met him at the clinic, prefers morning visits' }],
    });

    await erasePersonalData('contact', contact._id, { apply: true });

    const reloaded = await Contact.findById(contact._id).lean();
    expect(reloaded.name).toBe(ERASED);
    expect(reloaded.company).toBe('');
    expect(reloaded.email).toBe('');
    expect(reloaded.phone).toBe('');
    expect(reloaded.city).toBe('');
    expect(reloaded.areaName).toBe('');
    expect(reloaded.latitude).toBeNull();
    expect(reloaded.interactions).toEqual([]);
    expect(reloaded.stage).toBe('negotiation');
    expect(reloaded.dealValue).toBe(84000);
    expect(reloaded.leadSource).toBe('IndiaMart');
  });

  test('a production run needs an explicit yes, and a development run does not', () => {
    expect(() => requireApplyConsent({ NODE_ENV: 'production' }, 'The purge')).toThrow(/ALLOW_DESTRUCTIVE_DATA_SCRIPT=YES/);
    expect(() => requireApplyConsent({ NODE_ENV: 'production', ALLOW_DESTRUCTIVE_DATA_SCRIPT: 'YES' }, 'The purge')).not.toThrow();
    expect(() => requireApplyConsent({ NODE_ENV: 'development' }, 'The purge')).not.toThrow();
  });

  test('an unknown entity and a missing id are refused, not guessed at', async () => {
    await expect(erasePersonalData('spaceship', 'abc')).rejects.toThrow(/Unknown entity/);
    await expect(erasePersonalData('customer', '')).rejects.toThrow(/id is required/);
    await expect(erasePersonalData('customer', new mongoose.Types.ObjectId())).rejects.toThrow(/No customer with id/);
  });
});

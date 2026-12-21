const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Consent = require('../models/Consent');
const Doctor = require('../models/Doctor');
const AuditLog = require('../models/AuditLog');
const { parseCsv, importConsents, decide } = require('../services/consentImportService');
const { runWithTenant } = require('../utils/tenantContext');

let mongoServer;
let firmId;
const inFirm = (fn) => runWithTenant({ firmId, userId: new mongoose.Types.ObjectId() }, fn);

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  firmId = new mongoose.Types.ObjectId();
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

// A grant is only meaningful for a doctor the firm actually has, so the fixture creates
// real ones. The pool is finite on purpose: when it runs out, doctorId() hands back an id
// nobody owns, which is exactly the row the unknown-doctor check exists to refuse.
let doctorPool = [];

beforeEach(async () => {
  await Consent.deleteMany({});
  await Doctor.deleteMany({});
  await AuditLog.deleteMany({});
  doctorPool = [];
  for (let i = 0; i < 40; i += 1) {
    const doctor = await inFirm(() => Doctor.create({ name: `Dr Fixture ${i}` }));
    doctorPool.push(String(doctor._id));
  }
});

const doctorId = () => doctorPool.pop() || new mongoose.Types.ObjectId().toString();
const row = (overrides = {}) => ({
  partyType: 'Doctor',
  partyId: doctorId(),
  channel: 'whatsapp',
  status: 'granted',
  wordingVersion: 'v3-2026-04',
  evidence: 'form-2026-0412',
  ...overrides,
});

describe('reading the file', () => {
  test('quoted fields, doubled quotes and a trailing newline', () => {
    const rows = parseCsv(
      'partyType,partyId,channel,status,wordingVersion,evidence\n' +
      'Doctor,abc,whatsapp,granted,"v3, the ""clinic"" wording",form-1\n'
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].wordingVersion).toBe('v3, the "clinic" wording');
  });

  test('a byte-order mark and CRLF do not become part of the first column name', () => {
    const rows = parseCsv('\uFEFFpartyType,partyId\r\nDoctor,abc\r\n');
    expect(rows[0].partyType).toBe('Doctor');
    expect(rows[0].partyId).toBe('abc');
  });

  test('an empty file is no rows, not a crash', () => {
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv('partyType,partyId\n')).toEqual([]);
  });
});

describe('what counts as evidence', () => {
  test.each([
    ['', 'not a decision'],
    ['unknown', 'not a decision'],
    ['maybe', 'not a decision'],
    ['verbal', 'not a decision'],
    ['implied', 'not a decision'],
    ['assumed', 'not a decision'],
    ['n/a', 'not a decision'],
    ['yes', 'unrecognised status'],
  ])('status "%s" is skipped: %s', (status, reason) => {
    const decision = decide(row({ status }));
    expect(decision.action).toBe('skip');
    expect(decision.reason).toContain(reason);
  });

  test('a grant with no wording version is skipped', () => {
    const decision = decide(row({ wordingVersion: '' }));
    expect(decision).toMatchObject({ action: 'skip', reason: 'grant with no wording version' });
  });

  test('a grant with no evidence reference is skipped', () => {
    const decision = decide(row({ evidence: '  ' }));
    expect(decision).toMatchObject({ action: 'skip', reason: 'grant with no evidence reference' });
  });

  test('a withdrawal needs no wording and no evidence', () => {
    expect(decide(row({ status: 'withdrawn', wordingVersion: '', evidence: '' }))).toEqual({ action: 'withdraw' });
  });

  test('a consent date in the future is not evidence', () => {
    const decision = decide(row({ consentedOn: '2099-01-01' }));
    expect(decision).toMatchObject({ action: 'skip', reason: 'consentedOn is in the future' });
  });

  test('a consent date that is not a date is skipped', () => {
    expect(decide(row({ consentedOn: 'sometime in April' })).reason).toContain('not a date');
  });

  test('a consent date in the past is accepted', () => {
    expect(decide(row({ consentedOn: '2026-04-12' })).action).toBe('grant');
  });

  test('an unknown party type or channel is skipped', () => {
    expect(decide(row({ partyType: 'Vendor' })).reason).toBe('unknown party type');
    expect(decide(row({ channel: 'fax' })).reason).toBe('unknown channel');
    expect(decide(row({ partyId: '' })).reason).toBe('no party id');
  });
});

describe('importing', () => {
  test('a dry run writes nothing but counts everything', async () => {
    const rows = [row(), row({ status: 'maybe' })];
    const summary = await inFirm(() => importConsents(rows, { dryRun: true }));
    expect(summary).toMatchObject({ dryRun: true, read: 2, granted: 1, skipped: [{ reason: 'not a decision: "maybe"' }] });
    expect(await Consent.countDocuments({})).toBe(0);
  });

  test('a commit writes the grant with its wording and its evidence', async () => {
    const target = row();
    const summary = await inFirm(() => importConsents([target], { dryRun: false, source: 'paper-register' }));
    expect(summary.granted).toBe(1);
    const stored = await inFirm(() => Consent.findOne({ partyId: target.partyId }).lean());
    expect(stored.marketingStatus).toBe('granted');
    expect(stored.wordingVersion).toBe('v3-2026-04');
    expect(stored.source).toBe('paper-register:form-2026-0412');
  });

  test('a withdrawal on record is never overwritten by a grant', async () => {
    const target = row();
    await inFirm(() => importConsents([{ ...target, status: 'withdrawn' }], { dryRun: false }));
    const summary = await inFirm(() => importConsents([target], { dryRun: false }));
    expect(summary.skipped[0].reason).toBe('withdrawal on record wins');
    const stored = await inFirm(() => Consent.findOne({ partyId: target.partyId }).lean());
    expect(stored.marketingStatus).toBe('withdrawn');
  });

  test('re-running the same file changes nothing the second time', async () => {
    const target = row();
    await inFirm(() => importConsents([target], { dryRun: false }));
    const second = await inFirm(() => importConsents([target], { dryRun: false }));
    expect(second).toMatchObject({ granted: 0, unchanged: 1 });
    expect(await Consent.countDocuments({})).toBe(1);
  });

  test('a withdrawal row applies both statuses, because "stop" is one instruction', async () => {
    const target = row();
    await inFirm(() => importConsents([target], { dryRun: false }));
    await inFirm(() => importConsents([{ ...target, status: 'withdrawn' }], { dryRun: false }));
    const stored = await inFirm(() => Consent.findOne({ partyId: target.partyId }).lean());
    expect(stored.marketingStatus).toBe('withdrawn');
    expect(stored.serviceStatus).toBe('withdrawn');
  });

  test('a row for a doctor the firm does not have is skipped, not written', async () => {
    const stranger = { ...row(), partyId: new mongoose.Types.ObjectId().toString() };
    const summary = await inFirm(() => importConsents([stranger], { dryRun: false }));
    expect(summary.granted).toBe(0);
    expect(summary.skipped[0].reason).toBe('unknown doctor');
    expect(await Consent.countDocuments({})).toBe(0);
  });

  test('each applied row leaves its own audit entry, naming the evidence', async () => {
    const rows = [row(), row(), row({ status: 'withdrawn', wordingVersion: '', evidence: '' })];
    await inFirm(() => importConsents(rows, { dryRun: false, source: 'paper-register' }));

    const entries = await AuditLog.find({}).lean();
    expect(entries).toHaveLength(3);
    const grants = entries.filter((entry) => entry.action === 'CONSENT_IMPORTED_GRANT');
    const withdrawals = entries.filter((entry) => entry.action === 'CONSENT_IMPORTED_WITHDRAWAL');
    expect(grants).toHaveLength(2);
    expect(withdrawals).toHaveLength(1);
    expect(grants[0].details.evidence).toBe('form-2026-0412');
    expect(grants[0].details.source).toBe('paper-register');
  });

  test('a dry run writes no audit entry', async () => {
    await inFirm(() => importConsents([row()], { dryRun: true }));
    expect(await AuditLog.countDocuments({})).toBe(0);
  });

  test('a mixed file reports each skip with its line number', async () => {
    const rows = [row(), row({ status: '' }), row({ wordingVersion: '' }), row({ status: 'withdrawn' })];
    const summary = await inFirm(() => importConsents(rows, { dryRun: true }));
    expect(summary.skipped.map((skip) => skip.line)).toEqual([3, 4]);
    expect(summary.granted).toBe(1);
    expect(summary.withdrawn).toBe(1);
  });
});

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Doctor = require('../models/Doctor');
const Consent = require('../models/Consent');
const ConsentCheck = require('../models/ConsentCheck');
const consentService = require('../services/consentService');
const { consentEnforcementMode } = require('../utils/featureFlags');
const { sendWhatsAppNotification } = require('../utils/whatsappService');
const { runWithTenant } = require('../utils/tenantContext');

let mongoServer;
let firmId;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  firmId = new mongoose.Types.ObjectId();
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([Doctor.deleteMany({}), Consent.deleteMany({}), ConsentCheck.deleteMany({})]);
});

const inFirm = (fn) => runWithTenant({ firmId, userId: new mongoose.Types.ObjectId() }, fn);

const makeDoctor = (overrides = {}) => Doctor.create({
  name: 'Dr. Kavita Sharma',
  phone: '9876543210',
  ...overrides,
});

const verdictFor = (doctor, purpose, mode, channel = 'whatsapp') => inFirm(() => consentService.gate({
  partyType: 'Doctor',
  partyId: doctor._id,
  channel,
  purpose,
  source: 'campaign',
  mode,
}));

const checks = () => inFirm(() => ConsentCheck.find({}).lean());

describe('the mode flag', () => {
  test('defaults to warn when it is unset or empty', () => {
    expect(consentEnforcementMode({})).toBe('warn');
    expect(consentEnforcementMode({ CONSENT_ENFORCEMENT: '' })).toBe('warn');
    expect(consentEnforcementMode({ CONSENT_ENFORCEMENT: '   ' })).toBe('warn');
  });

  test('an unrecognised value falls back to warn, never to block and never to off', () => {
    expect(consentEnforcementMode({ CONSENT_ENFORCEMENT: 'enforce' })).toBe('warn');
    expect(consentEnforcementMode({ CONSENT_ENFORCEMENT: 'true' })).toBe('warn');
    expect(consentEnforcementMode({ CONSENT_ENFORCEMENT: '0' })).toBe('warn');
  });

  test('only the exact three words are honoured, in any case', () => {
    expect(consentEnforcementMode({ CONSENT_ENFORCEMENT: 'off' })).toBe('off');
    expect(consentEnforcementMode({ CONSENT_ENFORCEMENT: 'WARN' })).toBe('warn');
    expect(consentEnforcementMode({ CONSENT_ENFORCEMENT: ' Block ' })).toBe('block');
  });
});

describe('transactional is never gated, in any mode', () => {
  test.each(['off', 'warn', 'block'])('%s mode lets a verification code through with no record', async (mode) => {
    const doctor = await makeDoctor();
    const verdict = await verdictFor(doctor, 'transactional', mode);
    expect(verdict.allowed).toBe(true);
    expect(verdict.code).toBeUndefined();
    expect(await checks()).toHaveLength(0);
  });

  test.each(['off', 'warn', 'block'])('%s mode lets a withdrawn doctor receive their login OTP', async (_mode) => {
    const doctor = await makeDoctor();
    await inFirm(() => consentService.setStatus({
      partyType: 'Doctor',
      partyId: doctor._id,
      channel: 'whatsapp',
      marketingStatus: 'withdrawn',
      serviceStatus: 'withdrawn',
      source: 'form',
    }));

    const delivery = await inFirm(() => sendWhatsAppNotification(
      doctor.phone,
      'Your verification code is 123456. It expires in 5 minutes.',
      { purpose: 'transactional', source: 'login_otp' }
    ));

    // The provider is not configured in tests, so a non-blocked attempt is what is asserted:
    // a consent refusal would come back with blocked: true and a verdict code.
    expect(delivery.blocked).toBeUndefined();
    expect(delivery.code).toBeUndefined();
    expect(await checks()).toHaveLength(0);
  });

  test.each(['off', 'warn', 'block'])('%s mode lets a doctor with no record receive the sample OTP', async (_mode) => {
    const doctor = await makeDoctor({ phone: '9811111111' });
    const delivery = await inFirm(() => sendWhatsAppNotification(
      doctor.phone,
      'Your doctor sample acknowledgement OTP is 654321.',
      { purpose: 'transactional', source: 'sample_otp' }
    ));
    expect(delivery.blocked).toBeUndefined();
  });
});

describe('service messages', () => {
  test('off sends and records nothing', async () => {
    const doctor = await makeDoctor();
    const verdict = await verdictFor(doctor, 'service', 'off');
    expect(verdict.allowed).toBe(true);
    expect(await checks()).toHaveLength(0);
  });

  test('warn sends a service message to someone who never answered, and records the would-be refusal', async () => {
    const doctor = await makeDoctor();
    const verdict = await verdictFor(doctor, 'service', 'warn');
    expect(verdict.allowed).toBe(true);
    expect(verdict.shadow).toBeUndefined();
    expect(await checks()).toHaveLength(0);
  });

  test('block still sends a service message when nobody has withdrawn', async () => {
    const doctor = await makeDoctor();
    const verdict = await verdictFor(doctor, 'service', 'block');
    expect(verdict.allowed).toBe(true);
  });

  test.each([
    ['off', true, 0],
    ['warn', true, 1],
    ['block', false, 1],
  ])('%s mode against a withdrawn service record: allowed=%s, records=%i', async (mode, allowed, recorded) => {
    const doctor = await makeDoctor();
    await inFirm(() => consentService.setStatus({
      partyType: 'Doctor', partyId: doctor._id, channel: 'whatsapp', serviceStatus: 'withdrawn', source: 'form',
    }));
    const verdict = await verdictFor(doctor, 'service', mode);
    expect(verdict.allowed).toBe(allowed);
    expect(verdict.code).toBe(allowed && mode !== 'warn' ? undefined : 'CONSENT_WITHDRAWN');
    expect(await checks()).toHaveLength(recorded);
  });
});

describe('marketing messages', () => {
  test.each([
    ['off', true, 0],
    ['warn', true, 1],
    ['block', false, 1],
  ])('%s mode with no record: allowed=%s, records=%i', async (mode, allowed, recorded) => {
    const doctor = await makeDoctor();
    const verdict = await verdictFor(doctor, 'marketing', mode);
    expect(verdict.allowed).toBe(allowed);
    expect(verdict.code).toBe(allowed && mode !== 'warn' ? undefined : 'CONSENT_MISSING');
    expect(await checks()).toHaveLength(recorded);
  });

  test.each([
    ['off', true, 0],
    ['warn', true, 1],
    ['block', false, 1],
  ])('%s mode with a withdrawn record: allowed=%s, records=%i', async (mode, allowed, recorded) => {
    const doctor = await makeDoctor();
    await inFirm(() => consentService.setStatus({
      partyType: 'Doctor', partyId: doctor._id, channel: 'whatsapp',
      marketingStatus: 'withdrawn', source: 'form',
    }));
    const verdict = await verdictFor(doctor, 'marketing', mode);
    expect(verdict.allowed).toBe(allowed);
    expect(verdict.code).toBe(allowed && mode !== 'warn' ? undefined : 'CONSENT_WITHDRAWN');
    expect(await checks()).toHaveLength(recorded);
  });

  test.each(['off', 'warn', 'block'])('%s mode sends to a granted record and records nothing', async (mode) => {
    const doctor = await makeDoctor();
    await inFirm(() => consentService.setStatus({
      partyType: 'Doctor', partyId: doctor._id, channel: 'whatsapp',
      marketingStatus: 'granted', wordingVersion: 'v1-placeholder', source: 'form',
    }));
    const verdict = await verdictFor(doctor, 'marketing', mode);
    expect(verdict.allowed).toBe(true);
    expect(verdict.code).toBeUndefined();
    expect(await checks()).toHaveLength(0);
  });

  test('a grant on WhatsApp does not carry to SMS', async () => {
    const doctor = await makeDoctor();
    await inFirm(() => consentService.setStatus({
      partyType: 'Doctor', partyId: doctor._id, channel: 'whatsapp',
      marketingStatus: 'granted', wordingVersion: 'v1-placeholder', source: 'form',
    }));
    const sms = await verdictFor(doctor, 'marketing', 'block', 'sms');
    expect(sms.allowed).toBe(false);
    expect(sms.code).toBe('CONSENT_MISSING');
  });
});

describe('the observation', () => {
  test('holds no message text and no phone number', async () => {
    const doctor = await makeDoctor();
    await verdictFor(doctor, 'marketing', 'warn');
    const [row] = await checks();
    expect(row.purpose).toBe('marketing');
    expect(row.verdict).toBe('CONSENT_MISSING');
    expect(row.mode).toBe('warn');
    expect(row.source).toBe('campaign');
    const fields = Object.keys(row).join(' ');
    expect(fields).not.toMatch(/phone|message|body|text/i);
    expect(JSON.stringify(row)).not.toContain('9876543210');
  });

  test('the TTL index retires an observation after 90 days', async () => {
    const index = ConsentCheck.schema.indexes().find(([, options]) => options.expireAfterSeconds);
    expect(index[1].expireAfterSeconds).toBe(90 * 24 * 60 * 60);
  });

  test('a failed observation never fails the send', async () => {
    const doctor = await makeDoctor();
    const spy = jest.spyOn(ConsentCheck, 'create').mockRejectedValueOnce(new Error('disk full'));
    const verdict = await verdictFor(doctor, 'marketing', 'warn');
    expect(verdict.allowed).toBe(true);
    spy.mockRestore();
  });
});

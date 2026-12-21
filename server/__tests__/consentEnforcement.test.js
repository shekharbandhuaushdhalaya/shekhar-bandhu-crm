const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Doctor = require('../models/Doctor');
const Consent = require('../models/Consent');
const consentService = require('../services/consentService');
const { sendWhatsAppNotification } = require('../utils/whatsappService');

let mongoServer;

// These suites assert the refusal itself, so they run in block mode. The three modes,
// including warn (the default) and off, are walked cell by cell in consentModes.test.js.
process.env.CONSENT_ENFORCEMENT = 'block';

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await Doctor.deleteMany({});
  await Consent.deleteMany({});
});

const makeDoctor = (overrides = {}) => Doctor.create({
  name: 'Dr. Kavita Sharma',
  phone: '9876543210',
  ...overrides,
});

describe('the consent ladder', () => {
  test('a transactional message is never gated, even with no record', async () => {
    const doctor = await makeDoctor();
    const verdict = await consentService.gate({
      partyType: 'Doctor', partyId: doctor._id, channel: 'whatsapp', purpose: 'transactional',
    });
    expect(verdict.allowed).toBe(true);
  });

  test('marketing is refused when nobody ever asked', async () => {
    const doctor = await makeDoctor();
    const verdict = await consentService.gate({
      partyType: 'Doctor', partyId: doctor._id, channel: 'whatsapp', purpose: 'marketing',
    });
    expect(verdict.allowed).toBe(false);
    expect(verdict.code).toBe('CONSENT_MISSING');
  });

  test('marketing is allowed only after a granted record for that channel', async () => {
    const doctor = await makeDoctor();
    await consentService.setStatus({
      partyType: 'Doctor', partyId: doctor._id, channel: 'whatsapp',
      marketingStatus: 'granted', wordingVersion: 'v1-2026-12',
    });
    const whatsapp = await consentService.gate({
      partyType: 'Doctor', partyId: doctor._id, channel: 'whatsapp', purpose: 'marketing',
    });
    // A grant on one channel says nothing about another: a person who agreed to WhatsApp
    // has not agreed to SMS.
    const sms = await consentService.gate({
      partyType: 'Doctor', partyId: doctor._id, channel: 'sms', purpose: 'marketing',
    });
    expect(whatsapp.allowed).toBe(true);
    expect(sms.allowed).toBe(false);
    expect(sms.code).toBe('CONSENT_MISSING');
  });

  test('a withdrawal stops marketing and is reported as a withdrawal, not a missing record', async () => {
    const doctor = await makeDoctor();
    await consentService.setStatus({
      partyType: 'Doctor', partyId: doctor._id, channel: 'whatsapp',
      marketingStatus: 'granted', wordingVersion: 'v1-2026-12',
    });
    await consentService.setStatus({
      partyType: 'Doctor', partyId: doctor._id, channel: 'whatsapp', marketingStatus: 'withdrawn',
    });
    const verdict = await consentService.gate({
      partyType: 'Doctor', partyId: doctor._id, channel: 'whatsapp', purpose: 'marketing',
    });
    expect(verdict.allowed).toBe(false);
    expect(verdict.code).toBe('CONSENT_WITHDRAWN');
  });

  test('service messages need no marketing consent but honour a withdrawal', async () => {
    const doctor = await makeDoctor();
    const before = await consentService.gate({
      partyType: 'Doctor', partyId: doctor._id, channel: 'whatsapp', purpose: 'service',
    });
    await consentService.setStatus({
      partyType: 'Doctor', partyId: doctor._id, channel: 'whatsapp', serviceStatus: 'withdrawn',
    });
    const after = await consentService.gate({
      partyType: 'Doctor', partyId: doctor._id, channel: 'whatsapp', purpose: 'service',
    });
    expect(before.allowed).toBe(true);
    expect(after.allowed).toBe(false);
    expect(after.code).toBe('CONSENT_WITHDRAWN');
  });

  test('a grant without the wording the person agreed to is refused', async () => {
    const doctor = await makeDoctor();
    await expect(consentService.setStatus({
      partyType: 'Doctor', partyId: doctor._id, channel: 'whatsapp', marketingStatus: 'granted',
    })).rejects.toMatchObject({ code: 'CONSENT_WORDING_REQUIRED' });
  });
});

describe('the send path enforces it', () => {
  test('a greeting to a doctor with no consent is blocked before the provider is reached', async () => {
    const doctor = await makeDoctor();
    const result = await sendWhatsAppNotification('+919876543210', 'Happy Diwali from the clinic', {
      purpose: 'marketing', partyType: 'Doctor', partyId: doctor._id,
    });
    expect(result.success).toBe(false);
    expect(result.blocked).toBe(true);
    expect(result.code).toBe('CONSENT_MISSING');
  });

  test('the same number can still receive an OTP', async () => {
    await makeDoctor();
    const result = await sendWhatsAppNotification('+919876543210', 'Your code is 123456', {
      purpose: 'transactional',
    });
    expect(result.blocked).toBeUndefined();
    expect(result.success).toBe(true);
  });

  test('a number that resolves to a doctor is gated even when the caller named no purpose', async () => {
    await makeDoctor();
    const result = await sendWhatsAppNotification('9876543210', 'An offer for you');
    expect(result.blocked).toBe(true);
    expect(result.code).toBe('CONSENT_MISSING');
  });

  test('a staff number is not gated', async () => {
    await makeDoctor({ phone: '9000000000' });
    const result = await sendWhatsAppNotification('9111111111', 'Your daily digest');
    expect(result.blocked).toBeUndefined();
    expect(result.success).toBe(true);
  });

  test('consent granted on record lets the greeting through', async () => {
    const doctor = await makeDoctor();
    await consentService.setStatus({
      partyType: 'Doctor', partyId: doctor._id, channel: 'whatsapp',
      marketingStatus: 'granted', wordingVersion: 'v1-2026-12',
    });
    const result = await sendWhatsAppNotification('+919876543210', 'Happy Diwali', {
      purpose: 'marketing', partyType: 'Doctor', partyId: doctor._id,
    });
    expect(result.success).toBe(true);
    expect(result.blocked).toBeUndefined();
  });
});

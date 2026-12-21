const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Doctor = require('../models/Doctor');
const Consent = require('../models/Consent');
const EmailLog = require('../models/EmailLog');
const consentService = require('../services/consentService');
const { sendEmail } = require('../services/emailService');

let mongoServer;
let fetchMock;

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
  await Promise.all([Doctor.deleteMany({}), Consent.deleteMany({}), EmailLog.deleteMany({})]);
  process.env.RESEND_API_KEY = 'test-key';
  process.env.EMAIL_FROM = 'clinic@example.com';
  fetchMock = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ id: 'provider-message-1' }),
  });
  global.fetch = fetchMock;
});

afterEach(() => {
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;
});

const makeDoctor = (overrides = {}) => Doctor.create({
  name: 'Dr. Kavita Sharma',
  phone: '9876543210',
  email: 'kavita@example.com',
  ...overrides,
});

describe('email passes the same consent gate as WhatsApp', () => {
  test('a password reset is never gated and reaches the provider', async () => {
    const doctor = await makeDoctor();
    const result = await sendEmail({
      to: doctor.email,
      subject: 'Password reset code',
      text: 'code 123456',
      purpose: 'transactional',
    });
    expect(result.id).toBe('provider-message-1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('marketing email is refused when the address resolves to a doctor with no grant', async () => {
    const doctor = await makeDoctor();
    const result = await sendEmail({ to: doctor.email, subject: 'New launch', text: 'hello' });
    expect(result).toMatchObject({ success: false, blocked: true, code: 'CONSENT_MISSING' });
    expect(fetchMock).not.toHaveBeenCalled();
    // A refused send leaves no delivery record: it never became a message.
    expect(await EmailLog.countDocuments()).toBe(0);
  });

  test('a withdrawn email consent stops a marketing send even after a grant', async () => {
    const doctor = await makeDoctor();
    await consentService.setStatus({
      partyType: 'Doctor', partyId: doctor._id, channel: 'email',
      marketingStatus: 'granted', wordingVersion: 'v1-2026-12',
    });
    await consentService.setStatus({
      partyType: 'Doctor', partyId: doctor._id, channel: 'email',
      marketingStatus: 'withdrawn', wordingVersion: 'v1-2026-12',
    });
    const result = await sendEmail({ to: doctor.email, subject: 'New launch', text: 'hello' });
    expect(result).toMatchObject({ blocked: true, code: 'CONSENT_WITHDRAWN' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('a granted email consent lets marketing through', async () => {
    const doctor = await makeDoctor();
    await consentService.setStatus({
      partyType: 'Doctor', partyId: doctor._id, channel: 'email',
      marketingStatus: 'granted', wordingVersion: 'v1-2026-12',
    });
    const result = await sendEmail({ to: doctor.email, subject: 'New launch', text: 'hello' });
    expect(result.id).toBe('provider-message-1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('a service email survives a marketing withdrawal but not a service one', async () => {
    const doctor = await makeDoctor();
    await consentService.setStatus({
      partyType: 'Doctor', partyId: doctor._id, channel: 'email',
      marketingStatus: 'withdrawn', wordingVersion: 'v1-2026-12',
    });
    const allowed = await sendEmail({ to: doctor.email, subject: 'Visit summary', text: 'summary', purpose: 'service' });
    expect(allowed.id).toBe('provider-message-1');

    await consentService.setStatus({
      partyType: 'Doctor', partyId: doctor._id, channel: 'email',
      serviceStatus: 'withdrawn', wordingVersion: 'v1-2026-12',
    });
    const blocked = await sendEmail({ to: doctor.email, subject: 'Visit summary', text: 'summary', purpose: 'service' });
    expect(blocked).toMatchObject({ blocked: true, code: 'CONSENT_WITHDRAWN' });
  });

  test('an address nobody owns is not treated as consent-bearing', async () => {
    const result = await sendEmail({ to: 'unknown@example.com', subject: 'New launch', text: 'hello' });
    expect(result.id).toBe('provider-message-1');
  });
});

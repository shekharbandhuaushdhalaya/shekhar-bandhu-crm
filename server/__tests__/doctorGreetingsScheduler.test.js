const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Firm = require('../models/Firm');
const Doctor = require('../models/Doctor');
require('../models/MedicalRepresentative');
const Notification = require('../models/Notification');
const DoctorGreetingDelivery = require('../models/DoctorGreetingDelivery');
const { runWithTenant } = require('../utils/tenantContext');
const { sendDoctorGreetings } = require('../utils/digestScheduler');
const { sendMultiChannelNotification } = require('../services/smsFallbackService');
const { MAX_ATTEMPTS } = require('../utils/deliveryLifecycle');

jest.mock('../services/smsFallbackService', () => ({
  sendMultiChannelNotification: jest.fn()
}));

let mongoServer;

describe('Doctor greeting scheduler reliability', () => {
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await DoctorGreetingDelivery.syncIndexes();
  }, 30000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await Promise.all([Firm.deleteMany({}), Doctor.deleteMany({}), Notification.deleteMany({}), DoctorGreetingDelivery.deleteMany({})]);
    jest.clearAllMocks();
  });

  it('continues after a failed greeting and does not count an unconfirmed provider response as sent', async () => {
    const firm = await Firm.create({ name: 'Greeting Reliability Firm' });
    const today = new Date();
    const eventDate = new Date(today.getFullYear() - 20, today.getMonth(), today.getDate());
    await runWithTenant({ firmId: firm._id }, async () => {
      await Doctor.create([
        { name: 'Provider Failure', phone: '+919800000001', birthday: eventDate },
        { name: 'Provider Success', phone: '+919800000002', birthday: eventDate }
      ]);
    });

    sendMultiChannelNotification
      .mockResolvedValueOnce({ success: false, reason: 'Provider unavailable' })
      .mockResolvedValueOnce({ success: true, channel: 'whatsapp' });

    const results = await sendDoctorGreetings();
    expect(results).toHaveLength(1);
    expect(results[0].sentCount).toBe(1);
    expect(results[0].failedCount).toBe(1);
    expect(results[0].greetings[0]).toMatchObject({ type: 'Birthday', status: 'sent', channel: 'whatsapp' });
    expect(results[0].failures[0]).toMatchObject({ type: 'Birthday', error: 'Provider unavailable' });
    expect(sendMultiChannelNotification).toHaveBeenCalledTimes(2);
    expect(await Notification.countDocuments({})).toBe(1);
  });

  it('retries failed greetings but sends a confirmed birthday only once per firm and year', async () => {
    const firm = await Firm.create({ name: 'Greeting Idempotency Firm' });
    const today = new Date();
    const eventDate = new Date(today.getFullYear() - 25, today.getMonth(), today.getDate());
    await runWithTenant({ firmId: firm._id }, async () => {
      await Doctor.create({ name: 'Retry Doctor', phone: '+919800000003', birthday: eventDate });
    });

    sendMultiChannelNotification
      .mockResolvedValueOnce({ success: false, reason: 'Temporary provider outage' })
      .mockResolvedValueOnce({ success: true, channel: 'whatsapp' });

    const failedRun = await sendDoctorGreetings();
    expect(failedRun[0].failedCount).toBe(1);
    expect(failedRun[0].sentCount).toBe(0);

    // A failed delivery is deferred by exponential backoff, so an immediate rerun must not hit the provider.
    const deferredRun = await sendDoctorGreetings();
    expect(deferredRun[0].sentCount).toBe(0);
    expect(deferredRun[0].skippedCount).toBe(1);
    expect(sendMultiChannelNotification).toHaveBeenCalledTimes(1);
    const backedOff = await runWithTenant({ firmId: firm._id }, () => DoctorGreetingDelivery.findOne({}).lean());
    expect(backedOff.status).toBe('failed');
    expect(backedOff.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
    await runWithTenant({ firmId: firm._id }, () => DoctorGreetingDelivery.updateMany({}, { $set: { nextAttemptAt: new Date(Date.now() - 1000) } }));

    const successfulRetry = await sendDoctorGreetings();
    expect(successfulRetry[0].sentCount).toBe(1);
    expect(successfulRetry[0].failedCount).toBe(0);

    const duplicateRun = await sendDoctorGreetings();
    expect(duplicateRun[0].sentCount).toBe(0);
    expect(duplicateRun[0].skippedCount).toBe(1);
    expect(sendMultiChannelNotification).toHaveBeenCalledTimes(2);

    const deliveries = await runWithTenant({ firmId: firm._id }, () => DoctorGreetingDelivery.find({}).lean());
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]).toMatchObject({ status: 'sent', attempts: 2, eventType: 'Birthday' });
    expect(await Notification.countDocuments({})).toBe(1);
  });

  it('isolates a firm-level query failure so later firms still run', async () => {
    const firms = await Firm.create([
      { name: 'Greeting Query Failure Firm' },
      { name: 'Greeting Healthy Firm' }
    ]);
    const originalFind = Doctor.find.bind(Doctor);
    const failingFirmId = String(firms[0]._id);
    const findSpy = jest.spyOn(Doctor, 'find').mockImplementation(function (...args) {
      const context = require('../utils/tenantContext').getFirmId();
      if (String(context) === failingFirmId) throw new Error('simulated doctor query failure');
      return originalFind(...args);
    });

    try {
      const results = await sendDoctorGreetings();
      expect(results).toHaveLength(2);
      // Firm iteration order is not guaranteed, so match results by firm.
      const failing = results.find(result => String(result.firmId) === failingFirmId);
      const healthy = results.find(result => String(result.firmId) === String(firms[1]._id));
      expect(failing).toMatchObject({ failed: true, error: 'simulated doctor query failure' });
      expect(healthy).toMatchObject({ sentCount: 0, failedCount: 0 });
      expect(healthy.failed).toBeUndefined();
    } finally {
      findSpy.mockRestore();
    }
  });
  it('moves a delivery to dead letter after the attempt limit and stops calling the provider', async () => {
    const firm = await Firm.create({ name: 'Greeting Dead Letter Firm' });
    const today = new Date();
    const eventDate = new Date(today.getFullYear() - 30, today.getMonth(), today.getDate());
    const doctor = await runWithTenant({ firmId: firm._id }, () => Doctor.create({ name: 'Dead Letter Doctor', phone: '+919800000004', birthday: eventDate }));
    await runWithTenant({ firmId: firm._id }, () => DoctorGreetingDelivery.create({
      doctorId: doctor._id, eventType: 'Birthday', eventYear: today.getFullYear(),
      status: 'failed', attempts: MAX_ATTEMPTS - 1, nextAttemptAt: new Date(Date.now() - 1000)
    }));
    sendMultiChannelNotification.mockResolvedValue({ success: false, reason: 'Provider still down' });

    const finalRun = await sendDoctorGreetings();
    expect(finalRun[0].failures[0]).toMatchObject({ attempts: MAX_ATTEMPTS, deadLetter: true });
    const delivery = await runWithTenant({ firmId: firm._id }, () => DoctorGreetingDelivery.findOne({}).lean());
    expect(delivery).toMatchObject({ status: 'dead_letter', attempts: MAX_ATTEMPTS, nextAttemptAt: null, lastError: 'Provider still down' });
    expect(delivery.deadLetteredAt).toBeTruthy();

    sendMultiChannelNotification.mockClear();
    const afterRun = await sendDoctorGreetings();
    expect(afterRun[0].skippedCount).toBe(1);
    expect(sendMultiChannelNotification).not.toHaveBeenCalled();
  });

  it('recovers a delivery abandoned on its final attempt instead of leaving it stuck in sending', async () => {
    const firm = await Firm.create({ name: 'Greeting Stale Lease Firm' });
    const today = new Date();
    const eventDate = new Date(today.getFullYear() - 35, today.getMonth(), today.getDate());
    const doctor = await runWithTenant({ firmId: firm._id }, () => Doctor.create({ name: 'Stale Doctor', phone: '+919800000005', birthday: eventDate }));
    await runWithTenant({ firmId: firm._id }, () => DoctorGreetingDelivery.create({
      doctorId: doctor._id, eventType: 'Birthday', eventYear: today.getFullYear(),
      status: 'sending', attempts: MAX_ATTEMPTS, leaseExpiresAt: new Date(Date.now() - 60 * 1000)
    }));

    await sendDoctorGreetings();
    const delivery = await runWithTenant({ firmId: firm._id }, () => DoctorGreetingDelivery.findOne({}).lean());
    expect(delivery.status).toBe('dead_letter');
    expect(sendMultiChannelNotification).not.toHaveBeenCalled();
  });
});

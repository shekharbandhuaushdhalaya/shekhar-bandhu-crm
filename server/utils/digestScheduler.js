const User = require('../models/User');
const UserFirm = require('../models/UserFirm');
const Firm = require('../models/Firm');
const { runWithTenant } = require('./tenantContext');
const { generateDailyDigestData } = require('../services/digestService');
const { sendWhatsAppNotification } = require('./whatsappService');
const {
  MAX_ATTEMPTS, LEASE_MS, claimableFilter, claimUpdate, failureSet, exhaustedStaleFilter, exhaustedStaleSet
} = require('./deliveryLifecycle');
const logger = require('./logger');

/**
 * Sends the Daily Executive Digest via WhatsApp to all Admin and Owner users with a phone number.
 */
async function sendDailyDigestForCurrentFirm(firmId) {
  try {
    const memberships = await UserFirm.find({ firmId, active: true, role: { $in: ['admin', 'owner'] } }).select('userId').lean();
    const recipients = await User.find({ _id: { $in: memberships.map(m => m.userId) }, phone: { $exists: true, $ne: '' } }).lean();

    const digest = await generateDailyDigestData();
    const deliveryResults = [];

    for (const recipient of recipients) {
      if (!recipient.phone) continue;
      try {
        const res = await sendWhatsAppNotification(recipient.phone, digest.digestText, { purpose: 'service', partyType: 'User', source: 'digest' });
        deliveryResults.push({ userId: recipient._id, phone: recipient.phone, status: res?.success === false ? 'failed' : 'sent', res });
      } catch (error) {
        deliveryResults.push({ userId: recipient._id, phone: recipient.phone, status: 'failed', error: error.message });
      }
    }

    return {
      sentCount: deliveryResults.filter(item => item.status === 'sent').length,
      failedCount: deliveryResults.filter(item => item.status === 'failed').length,
      recipients: deliveryResults,
      digestText: digest.digestText
    };
  } catch (err) {
    logger.error('Failed to send daily executive digest:', err.message);
    throw err;
  }
}

/**
 * Scans Doctor collection daily for birthdays & anniversaries and dispatches automated greetings.
 */
async function sendDoctorGreetingsForCurrentFirm() {
  const Doctor = require('../models/Doctor');
  const Notification = require('../models/Notification');
  const DoctorGreetingDelivery = require('../models/DoctorGreetingDelivery');
  const { sendMultiChannelNotification } = require('../services/smsFallbackService');

  const today = new Date();
  const targetMonth = today.getMonth() + 1;
  const targetDay = today.getDate();
  const eventYear = today.getFullYear();
  // A worker that died on the final attempt would otherwise leave the delivery stuck in 'sending'.
  await DoctorGreetingDelivery.updateMany(exhaustedStaleFilter(today), { $set: exhaustedStaleSet(today) });
  const doctors = await Doctor.find({
    $or: [{ birthday: { $ne: null } }, { anniversary: { $ne: null } }]
  }).populate('assignedMrId', 'name phone').lean();

  const greetings = [];
  const failures = [];
  let skippedCount = 0;

  for (const doc of doctors) {
    if (!doc.phone) continue;
    const mrName = doc.assignedMrId?.name || 'Shekhar Bandhu Aushdhalaya Team';
    const events = [
      {
        date: doc.birthday,
        type: 'Birthday',
        title: `🎂 Birthday Greeting Dispatched: Dr. ${doc.name}`,
        message: `Warmest Birthday Wishes to Dr. ${doc.name}! Wishing you health, happiness and success in your noble healing practice. — Greetings from ${mrName} & Shekhar Bandhu Aushdhalaya.`
      },
      {
        date: doc.anniversary,
        type: 'Anniversary',
        title: `💐 Anniversary Greeting Dispatched: Dr. ${doc.name}`,
        message: `Happy Anniversary to Dr. ${doc.name}! Wishing you another wonderful year of togetherness and joy. — Warm regards from ${mrName} & Shekhar Bandhu Aushdhalaya.`
      }
    ];

    for (const event of events) {
      if (!event.date) continue;
      const eventDate = new Date(event.date);
      if (Number.isNaN(eventDate.getTime()) || eventDate.getMonth() + 1 !== targetMonth || eventDate.getDate() !== targetDay) continue;

      let claim;
      try {
        const claimTime = new Date();
        claim = await DoctorGreetingDelivery.findOneAndUpdate(
          { doctorId: doc._id, eventType: event.type, eventYear, ...claimableFilter(claimTime) },
          claimUpdate(claimTime),
          { returnDocument: 'after' }
        );

        if (!claim) {
          try {
            claim = await DoctorGreetingDelivery.create({
              doctorId: doc._id,
              eventType: event.type,
              eventYear,
              status: 'sending',
              attempts: 1,
              lastAttemptAt: claimTime,
              leaseExpiresAt: new Date(claimTime.getTime() + LEASE_MS)
            });
          } catch (claimError) {
            if (claimError.code !== 11000) throw claimError;
            // Another worker created or owns this tenant/event delivery.
            claim = null;
          }
        }

        if (!claim) {
          skippedCount += 1;
          continue;
        }

        const delivery = await sendMultiChannelNotification(doc.phone, event.message, { purpose: 'marketing', partyType: 'Doctor', partyId: doc._id, source: 'greeting' });
        if (!delivery || delivery.success !== true) {
          throw new Error(delivery?.reason || delivery?.error || 'Greeting provider did not confirm delivery');
        }

        await DoctorGreetingDelivery.updateOne(
          { _id: claim._id, status: 'sending' },
          {
            $set: {
              status: 'sent',
              sentAt: new Date(),
              channel: delivery.channel || null,
              leaseExpiresAt: null,
              lastError: ''
            }
          }
        );
        greetings.push({ doctorId: doc._id, type: event.type, status: 'sent', channel: delivery.channel || null });

        // The durable delivery record is authoritative. Notification creation
        // is an in-app audit convenience and must not trigger a second greeting
        // if that secondary write fails after the provider has confirmed send.
        try {
          await Notification.create({ title: event.title, message: event.message, type: 'info' });
        } catch (notificationError) {
          logger.error('Greeting sent but in-app notification could not be recorded:', notificationError.message);
        }
      } catch (error) {
        if (claim?._id) {
          try {
            await DoctorGreetingDelivery.updateOne(
              { _id: claim._id, status: 'sending' },
              { $set: failureSet(claim.attempts, error.message || 'Greeting delivery failed', new Date()) }
            );
          } catch (stateError) {
            logger.error('Could not persist doctor greeting failure state:', stateError.message);
          }
        }
        failures.push({ doctorId: doc._id, type: event.type, error: error.message || 'Greeting delivery failed', attempts: claim?.attempts, deadLetter: !!claim && claim.attempts >= MAX_ATTEMPTS });
        logger.error(`Failed to send ${event.type.toLowerCase()} greeting for doctor ${String(doc._id)}:`, error.message);
      }
    }
  }

  return {
    sentCount: greetings.length,
    failedCount: failures.length,
    skippedCount,
    greetings,
    failures
  };
}

async function sendDailyDigest() {
  const firms = await Firm.find({ active: { $ne: false } }).select('_id').lean();
  const results = [];
  for (const firm of firms) {
    try {
      results.push(await runWithTenant({ firmId: firm._id }, () => sendDailyDigestForCurrentFirm(firm._id)));
    } catch (error) {
      logger.error('Daily digest failed for firm:', String(firm._id), error.message);
      results.push({ firmId: firm._id, sentCount: 0, failedCount: 0, failed: true, error: error.message });
    }
  }
  return results;
}

async function sendDoctorGreetings() {
  const firms = await Firm.find({ active: { $ne: false } }).select('_id').lean();
  const results = [];
  for (const firm of firms) {
    try {
      const result = await runWithTenant({ firmId: firm._id }, () => sendDoctorGreetingsForCurrentFirm());
      results.push({ firmId: firm._id, ...result });
    } catch (error) {
      logger.error('Doctor greetings failed for firm:', String(firm._id), error.message);
      results.push({ firmId: firm._id, sentCount: 0, failedCount: 0, greetings: [], failures: [], failed: true, error: error.message });
    }
  }
  return results;
}

module.exports = { sendDailyDigest, sendDoctorGreetings };

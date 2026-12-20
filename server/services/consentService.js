const mongoose = require('mongoose');
const Consent = require('../models/Consent');
const Doctor = require('../models/Doctor');
const Customer = require('../models/Customer');

/**
 * Three purposes, from strictest to loosest, because the law treats them differently and a
 * single "has consent" boolean cannot.
 *
 * - transactional: a verification code, a password reset. The person asked for it seconds
 *   ago; withholding it because they opted out of marketing would be nonsense, so it is
 *   never gated. If this ever sends marketing text, the purpose is wrong.
 * - service: something that already happened — a visit summary, a sample handover
 *   acknowledgement. No marketing consent is needed, but a person who has asked not to be
 *   contacted at all must still be honoured, so a withdrawal stops it.
 * - marketing: greetings, drip campaigns, broadcasts. Needs a granted record for the
 *   channel being used.
 */
const PURPOSES = ['transactional', 'service', 'marketing'];
const CHANNELS = ['whatsapp', 'sms', 'email'];

const CODES = {
  MISSING: 'CONSENT_MISSING',
  WITHDRAWN: 'CONSENT_WITHDRAWN',
};

function normalizePurpose(purpose) {
  return PURPOSES.includes(purpose) ? purpose : 'marketing';
}

/** Last ten digits, so +91 98765 43210, 9876543210 and 09876543210 all compare equal. */
function phoneKey(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

/**
 * Who this number belongs to, if anyone we hold consent for. Only doctors for now: customer
 * messaging goes through the same gate once customer consent is captured, and until then
 * guessing would be worse than not guessing.
 */
async function resolvePartyByPhone(phone) {
  // Without a live connection there are no consent records to consult. Returning null lets
  // the simulated send path and unit tests run; it is not a bypass in production, where the
  // connection exists.
  if (mongoose.connection.readyState !== 1) return null;
  const key = phoneKey(phone);
  if (key.length !== 10) return null;
  const doctor = await Doctor.findOne({ phone: { $regex: `${key}$` } }).select('_id').lean();
  return doctor ? { partyType: 'Doctor', partyId: doctor._id } : null;
}

/** The email counterpart of resolvePartyByPhone, for channels that address a mailbox. */
async function resolvePartyByEmail(email) {
  if (mongoose.connection.readyState !== 1) return null;
  const address = String(email || '').trim().toLowerCase();
  if (!address.includes('@')) return null;
  const doctor = await Doctor.findOne({ email: address }).select('_id').lean();
  if (doctor) return { partyType: 'Doctor', partyId: doctor._id };
  const customer = await Customer.findOne({ email: address }).select('_id').lean();
  return customer ? { partyType: 'Customer', partyId: customer._id } : null;
}

/**
 * May this message be sent?
 *
 * Returns a verdict rather than throwing, because the caller has to decide whether a refusal
 * is an error or an expected skip: a broadcast skips the recipient and carries on, a
 * single-message button tells the person why.
 */
async function gate({ partyType, partyId, channel, purpose }) {
  const resolvedPurpose = normalizePurpose(purpose);
  if (resolvedPurpose === 'transactional') {
    return { allowed: true, purpose: resolvedPurpose, reason: 'transactional messages are never gated' };
  }
  if (!partyType || !partyId) {
    return { allowed: true, purpose: resolvedPurpose, reason: 'recipient is not a consent-bearing party' };
  }
  if (!CHANNELS.includes(channel)) {
    return { allowed: false, purpose: resolvedPurpose, code: CODES.MISSING, reason: `unknown channel ${channel}` };
  }

  const record = await Consent.findOne({ partyType, partyId, channel }).lean();

  if (resolvedPurpose === 'service') {
    if (record && record.serviceStatus === 'withdrawn') {
      return {
        allowed: false,
        purpose: resolvedPurpose,
        code: CODES.WITHDRAWN,
        reason: 'this person has asked not to be contacted on this channel',
      };
    }
    return { allowed: true, purpose: resolvedPurpose, reason: 'service messages need no marketing consent' };
  }

  if (record && record.marketingStatus === 'granted') {
    return { allowed: true, purpose: resolvedPurpose, reason: 'marketing consent is on record' };
  }
  if (record && record.marketingStatus === 'withdrawn') {
    return {
      allowed: false,
      purpose: resolvedPurpose,
      code: CODES.WITHDRAWN,
      reason: 'this person has withdrawn marketing consent on this channel',
    };
  }
  return {
    allowed: false,
    purpose: resolvedPurpose,
    code: CODES.MISSING,
    reason: 'no marketing consent is on record for this channel',
  };
}

/** Record or replace a consent decision. The wording version is required for a grant. */
async function setStatus({ partyType, partyId, channel, marketingStatus, serviceStatus, wordingVersion, source, recordedBy, notes }) {
  if (!partyType || !partyId || !CHANNELS.includes(channel)) {
    const err = new Error('partyType, partyId and a known channel are required');
    err.statusCode = 400;
    throw err;
  }
  if (marketingStatus === 'granted' && !wordingVersion) {
    const err = new Error('A granted consent must record the wording version the person agreed to');
    err.statusCode = 400;
    err.code = 'CONSENT_WORDING_REQUIRED';
    throw err;
  }

  const now = new Date();
  const update = {
    $set: {
      source: source || 'verbal',
      recordedBy: recordedBy || null,
      notes: notes || '',
      ...(marketingStatus ? { marketingStatus } : {}),
      ...(serviceStatus ? { serviceStatus } : {}),
      ...(wordingVersion ? { wordingVersion } : {}),
      ...(marketingStatus === 'granted' ? { capturedAt: now, withdrawnAt: null } : {}),
      ...(marketingStatus === 'withdrawn' || serviceStatus === 'withdrawn' ? { withdrawnAt: now } : {}),
    },
  };
  return Consent.findOneAndUpdate(
    { partyType, partyId, channel },
    update,
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );
}

/** Everything held for one party, for the screen that shows and withdraws it. */
async function listForParty({ partyType, partyId }) {
  return Consent.find({ partyType, partyId }).sort({ channel: 1 }).lean();
}

module.exports = {
  PURPOSES,
  CHANNELS,
  CODES,
  normalizePurpose,
  phoneKey,
  resolvePartyByPhone,
  resolvePartyByEmail,
  gate,
  setStatus,
  listForParty,
};

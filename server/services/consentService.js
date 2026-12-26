const mongoose = require('mongoose');
const Consent = require('../models/Consent');
const ConsentCheck = require('../models/ConsentCheck');
const Doctor = require('../models/Doctor');
const Customer = require('../models/Customer');
const { consentEnforcementMode } = require('../utils/featureFlags');
const logger = require('../utils/logger');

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
 * What the gate would decide if it were allowed to refuse: the block-mode answer.
 *
 * Kept separate from the mode so the mode can be applied in one place. A warn deployment
 * needs the same answer as a block deployment; the difference is only whether the answer
 * is acted on, and whether it is recorded.
 */
function strictVerdict({ purpose, channel, record }) {
  if (!CHANNELS.includes(channel)) {
    return { allowed: false, code: CODES.MISSING, reason: `unknown channel ${channel}` };
  }
  if (purpose === 'service') {
    if (record && record.serviceStatus === 'withdrawn') {
      return {
        allowed: false,
        code: CODES.WITHDRAWN,
        reason: 'this person has asked not to be contacted on this channel',
      };
    }
    return { allowed: true, reason: 'service messages need no marketing consent' };
  }
  if (record && record.marketingStatus === 'granted') {
    return { allowed: true, reason: 'marketing consent is on record' };
  }
  if (record && record.marketingStatus === 'withdrawn') {
    return {
      allowed: false,
      code: CODES.WITHDRAWN,
      reason: 'this person has withdrawn marketing consent on this channel',
    };
  }
  return {
    allowed: false,
    code: CODES.MISSING,
    reason: 'no marketing consent is on record for this channel',
  };
}

/**
 * Record what the gate decided when the mode did not let it act. Never throws: a failed
 * observation must not become a failed send, and the collection is a report, not a record
 * of truth. Skipped entirely without a connection, which is the unit-test and simulated
 * path.
 */
async function recordCheck({ partyType, partyId, channel, purpose, verdict, mode, source }) {
  if (mongoose.connection.readyState !== 1) return;
  try {
    await ConsentCheck.create({
      partyType,
      partyId,
      channel,
      purpose,
      verdict,
      mode,
      source: source || 'unknown',
    });
  } catch (err) {
    logger.warn(`[CONSENT CHECK] could not record a ${mode} verdict: ${err.message}`);
  }
}

/**
 * May this message be sent?
 *
 * Returns a verdict rather than throwing, because the caller has to decide whether a refusal
 * is an error or an expected skip: a broadcast skips the recipient and carries on, a
 * single-message button tells the person why.
 *
 * The mode decides what a refusal means:
 * - off: nothing is checked, every message goes out;
 * - warn (the default): the block-mode answer is computed and recorded, and the message
 *   still goes out, so switching to block is a decision made on evidence;
 * - block: the answer stands.
 *
 * A transactional message is never gated in any mode. The person asked for the code
 * seconds ago; refusing it because they opted out of marketing would be nonsense.
 *
 * `source` names what asked (a campaign, the greeting, the digest, a visit summary) and is
 * only used in the recorded observation.
 */
async function gate({ partyType, partyId, channel, purpose, source, mode = consentEnforcementMode() }) {
  const resolvedPurpose = normalizePurpose(purpose);
  if (resolvedPurpose === 'transactional') {
    return { allowed: true, purpose: resolvedPurpose, mode, reason: 'transactional messages are never gated' };
  }
  if (!partyType || !partyId) {
    return { allowed: true, purpose: resolvedPurpose, mode, reason: 'recipient is not a consent-bearing party' };
  }
  if (mode === 'off') {
    return { allowed: true, purpose: resolvedPurpose, mode, reason: 'consent enforcement is off' };
  }

  const record = CHANNELS.includes(channel)
    ? await Consent.findOne({ partyType, partyId, channel }).lean()
    : null;
  const strict = strictVerdict({ purpose: resolvedPurpose, channel, record });

  if (strict.allowed) {
    return { allowed: true, purpose: resolvedPurpose, mode, reason: strict.reason };
  }

  await recordCheck({
    partyType,
    partyId,
    channel,
    purpose: resolvedPurpose,
    verdict: strict.code,
    mode: mode === 'block' ? 'block' : 'warn',
    source,
  });

  if (mode === 'block') {
    return { allowed: false, purpose: resolvedPurpose, mode, code: strict.code, reason: strict.reason };
  }

  // warn: the message goes out, and the caller sees no difference in the response. The
  // shadow flag is for the sender's log line, not for the API response.
  logger.info(`[CONSENT SHADOW] would refuse ${partyType} ${partyId} on ${channel}: ${strict.reason}`);
  return { allowed: true, purpose: resolvedPurpose, mode, code: strict.code, reason: strict.reason, shadow: true };
}

/**
 * What the gate would have refused, grouped the way an owner reads it: channel, purpose,
 * source and verdict, with the number of distinct people each group touches.
 *
 * Bounded: a caller may ask for a window, not for everything, and the window is capped at
 * a year. The groups are capped too, so a pathological source string cannot turn the
 * report into a full scan of the collection.
 */
const REPORT_MAX_DAYS = 366;
const REPORT_MAX_GROUPS = 200;

async function shadowReport({ from, to, limit = REPORT_MAX_GROUPS } = {}) {
  const now = new Date();
  const end = to ? new Date(to) : now;
  const start = from ? new Date(from) : new Date(end.getTime() - 30 * 24 * 3600 * 1000);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    const err = new Error('from and to must be dates');
    err.statusCode = 400;
    err.code = 'CONSENT_REPORT_BAD_RANGE';
    throw err;
  }
  if (start > end) {
    const err = new Error('from must not be after to');
    err.statusCode = 400;
    err.code = 'CONSENT_REPORT_BAD_RANGE';
    throw err;
  }
  if (end.getTime() - start.getTime() > REPORT_MAX_DAYS * 24 * 3600 * 1000) {
    const err = new Error(`the report covers at most ${REPORT_MAX_DAYS} days`);
    err.statusCode = 400;
    err.code = 'CONSENT_REPORT_RANGE_TOO_WIDE';
    throw err;
  }

  const rows = await ConsentCheck.aggregate([
    { $match: { at: { $gte: start, $lte: end } } },
    {
      $group: {
        _id: { channel: '$channel', purpose: '$purpose', source: '$source', verdict: '$verdict', mode: '$mode' },
        count: { $sum: 1 },
        people: { $addToSet: '$partyId' },
      },
    },
    {
      $project: {
        _id: 0,
        channel: '$_id.channel',
        purpose: '$_id.purpose',
        source: '$_id.source',
        verdict: '$_id.verdict',
        mode: '$_id.mode',
        count: 1,
        people: { $size: '$people' },
      },
    },
    { $sort: { count: -1, channel: 1 } },
    { $limit: Math.min(Math.max(Number(limit) || REPORT_MAX_GROUPS, 1), REPORT_MAX_GROUPS) },
  ]);

  return {
    from: start.toISOString(),
    to: end.toISOString(),
    groups: rows,
    total: rows.reduce((sum, row) => sum + row.count, 0),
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

/** One row, for the caller that has to describe what changed when it writes the next one. */
async function getOne({ partyType, partyId, channel }) {
  return Consent.findOne({ partyType, partyId, channel }).lean();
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
  shadowReport,
  setStatus,
  getOne,
  listForParty,
};

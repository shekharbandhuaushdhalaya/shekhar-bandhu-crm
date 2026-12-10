/**
 * Delivery lifecycle rules shared by scheduled reminder/greeting deliveries.
 *
 * Delivery is at-least-once with duplicate suppression, NOT exactly-once: the provider call and
 * the durable "sent" write are separate steps, so a crash between them can cause one repeat
 * send unless the provider supports idempotency keys or delivery-status reconciliation.
 *
 * States: sending -> sent | failed (retry later) | dead_letter (needs manual review).
 */

const MAX_ATTEMPTS = 5;
const LEASE_MS = 15 * 60 * 1000;
const BASE_BACKOFF_MS = 15 * 60 * 1000;
const MAX_BACKOFF_MS = 6 * 60 * 60 * 1000;

function backoffMs(attempts) {
  const exponent = Math.max(0, Number(attempts) - 1);
  return Math.min(BASE_BACKOFF_MS * 2 ** exponent, MAX_BACKOFF_MS);
}

/** Filter for a delivery that may be claimed now. Spread it into a findOneAndUpdate query. */
function claimableFilter(now = new Date(), maxAttempts = MAX_ATTEMPTS) {
  return {
    status: { $nin: ['sent', 'dead_letter'] },
    attempts: { $lt: maxAttempts },
    $and: [
      { $or: [{ status: { $ne: 'sending' } }, { leaseExpiresAt: null }, { leaseExpiresAt: { $lte: now } }] },
      { $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $exists: false } }, { nextAttemptAt: { $lte: now } }] }
    ]
  };
}

function claimUpdate(now = new Date(), leaseMs = LEASE_MS) {
  return {
    $set: { status: 'sending', leaseExpiresAt: new Date(now.getTime() + leaseMs), lastAttemptAt: now, lastError: '' },
    $inc: { attempts: 1 }
  };
}

/** The $set to apply after a failed attempt. `attempts` is the count including this attempt. */
function failureSet(attempts, error, now = new Date(), maxAttempts = MAX_ATTEMPTS) {
  const message = String(error || 'Delivery failed').slice(0, 500);
  if (attempts >= maxAttempts) {
    return { status: 'dead_letter', leaseExpiresAt: null, nextAttemptAt: null, deadLetteredAt: now, lastError: message };
  }
  return { status: 'failed', leaseExpiresAt: null, nextAttemptAt: new Date(now.getTime() + backoffMs(attempts)), lastError: message };
}

/** Filter for deliveries whose worker died on the final attempt; they would otherwise stay stuck. */
function exhaustedStaleFilter(now = new Date(), maxAttempts = MAX_ATTEMPTS) {
  return { status: 'sending', attempts: { $gte: maxAttempts }, leaseExpiresAt: { $lte: now } };
}

function exhaustedStaleSet(now = new Date()) {
  return {
    status: 'dead_letter', leaseExpiresAt: null, nextAttemptAt: null, deadLetteredAt: now,
    lastError: 'Worker stopped before confirming delivery on the final attempt'
  };
}

module.exports = {
  MAX_ATTEMPTS, LEASE_MS, BASE_BACKOFF_MS, MAX_BACKOFF_MS,
  backoffMs, claimableFilter, claimUpdate, failureSet, exhaustedStaleFilter, exhaustedStaleSet
};

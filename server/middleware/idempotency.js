const crypto = require('crypto');
const IdempotencyKey = require('../models/IdempotencyKey');
const { getFirmId } = require('../utils/tenantContext');

const PROCESSING_STALE_AFTER_MS = 15 * 60 * 1000;

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object') {
    return Object.keys(value).sort().reduce((result, key) => {
      result[key] = stableValue(value[key]);
      return result;
    }, {});
  }
  return value;
}

function createFingerprint(req) {
  const request = stableValue({ body: req.body || {}, query: req.query || {} });
  return crypto.createHash('sha256').update(JSON.stringify(request)).digest('hex');
}

function conflict(res) {
  return res.status(409).json({
    error: 'Idempotency-Key was already used for a different request',
    code: 'IDEMPOTENCY_KEY_CONFLICT'
  });
}

function inProgress(res) {
  return res.status(409).json({
    error: 'Request with this Idempotency-Key is already processing',
    code: 'IDEMPOTENCY_REQUEST_IN_PROGRESS'
  });
}

function outcomeNeedsReview(res) {
  return res.status(409).json({
    error: 'The previous request did not record a final outcome. Verify the related business record before retrying this operation.',
    code: 'IDEMPOTENCY_OUTCOME_UNKNOWN',
    recoveryRequired: true
  });
}

function outcomeResolved(res, existing) {
  return res.status(409).json({
    error: 'This idempotency key has been reconciled by an authorised operator. Do not replay it; use the recorded business reference to continue.',
    code: 'IDEMPOTENCY_OUTCOME_RESOLVED',
    outcome: existing.resolvedOutcome,
    reference: existing.resolutionReference
  });
}

module.exports = async function idempotency(req, res, next) {
  const rawKey = req.headers['idempotency-key'];
  if (rawKey === undefined) return next();
  if (typeof rawKey !== 'string') {
    return res.status(400).json({ error: 'Idempotency-Key must be a single string', code: 'INVALID_IDEMPOTENCY_KEY' });
  }

  const key = rawKey.trim();
  const hasControlCharacters = [...key].some(character => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });
  if (key.length < 8 || key.length > 200 || hasControlCharacters) {
    return res.status(400).json({ error: 'Idempotency-Key must be 8–200 characters and contain no control characters', code: 'INVALID_IDEMPOTENCY_KEY' });
  }

  const fingerprint = createFingerprint(req);
  const firmId = getFirmId() || null;
  const scope = { firmId, key, method: req.method, path: req.path };
  const lookup = { ...scope };

  try {
    let existing = await IdempotencyKey.findOne(lookup).lean();
    if (existing) {
      if (existing.fingerprint !== fingerprint) return conflict(res);

      if (existing.status === 'processing') {
        const startedAt = existing.processingStartedAt || existing.createdAt;
        const staleBefore = Date.now() - PROCESSING_STALE_AFTER_MS;
        if (startedAt && new Date(startedAt).getTime() <= staleBefore) {
          // Do not automatically re-run a stale mutation: the original process may
          // have committed its business write before it crashed or lost the response.
          // Move it to an explicit reconciliation state instead of risking a duplicate.
          const marked = await IdempotencyKey.findOneAndUpdate(
            { _id: existing._id, status: 'processing' },
            { $set: { status: 'needs_review', needsReviewAt: new Date() } },
            { new: true }
          ).lean();
          existing = marked || await IdempotencyKey.findOne(lookup).lean();
        }
      }

      if (existing) {
        if (existing.status === 'completed') return res.status(existing.statusCode || 200).json(existing.response);
        if (existing.status === 'needs_review') return outcomeNeedsReview(res);
        if (existing.status === 'resolved_committed' || existing.status === 'resolved_not_committed') return outcomeResolved(res, existing);
        return inProgress(res);
      }
    }

    let record;
    try {
      record = await IdempotencyKey.create({
        ...scope,
        fingerprint,
        status: 'processing',
        processingStartedAt: new Date()
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
      const raced = await IdempotencyKey.findOne(lookup).lean();
      if (raced && raced.fingerprint !== fingerprint) return conflict(res);
      if (raced?.status === 'completed') return res.status(raced.statusCode || 200).json(raced.response);
      if (raced?.status === 'needs_review') return outcomeNeedsReview(res);
      if (raced?.status === 'resolved_committed' || raced?.status === 'resolved_not_committed') return outcomeResolved(res, raced);
      return inProgress(res);
    }

    const originalJson = res.json.bind(res);
    res.json = body => Promise.resolve()
      .then(() => IdempotencyKey.updateOne(
        { _id: record._id, status: 'processing' },
        { $set: { status: 'completed', statusCode: res.statusCode, response: body, completedAt: new Date() } }
      ))
      .then(() => originalJson(body))
      .catch(error => {
        next(error);
        return res;
      });
    return next();
  } catch (error) {
    return next(error);
  }
};

module.exports.createFingerprint = createFingerprint;
module.exports.PROCESSING_STALE_AFTER_MS = PROCESSING_STALE_AFTER_MS;

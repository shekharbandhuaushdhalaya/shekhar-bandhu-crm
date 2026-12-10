const express = require('express');
const mongoose = require('mongoose');
const TrainingRecord = require('../../models/TrainingRecord');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { sendInternalError } = require('../../utils/sendInternalError');
const router = express.Router();

const MAX_TOPIC = 160;
const MAX_CERTIFICATE_REF = 500;
const MAX_NOTES = 2000;
const MAX_PAGE_SIZE = 100;

router.get('/', authorize('manufacturing:view'), async (req, res) => {
  try {
    const allowed = new Set(['userId', 'topic', 'limit', 'page']);
    const unsupported = Object.keys(req.query).find((key) => !allowed.has(key));
    if (unsupported) return res.status(400).json({ error: `Unsupported filter: ${unsupported}` });

    const filter = {};
    if (req.query.userId !== undefined) {
      if (typeof req.query.userId !== 'string' || !mongoose.isValidObjectId(req.query.userId)) {
        return res.status(400).json({ error: 'Invalid operator ID' });
      }
      filter.userId = req.query.userId;
    }
    if (req.query.topic !== undefined) {
      if (typeof req.query.topic !== 'string' || !req.query.topic.trim() || req.query.topic.length > MAX_TOPIC) {
        return res.status(400).json({ error: 'Training topic filter must be 1–160 characters' });
      }
      const escaped = req.query.topic.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.topic = new RegExp(escaped, 'i');
    }

    const hasPagination = req.query.limit !== undefined || req.query.page !== undefined;
    let query = TrainingRecord.find(filter).sort({ trainedOn: -1 });
    if (hasPagination) {
      const limit = req.query.limit === undefined ? 50 : Number(req.query.limit);
      const page = req.query.page === undefined ? 1 : Number(req.query.page);
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_PAGE_SIZE ||
          !Number.isSafeInteger(page) || page < 1) {
        return res.status(400).json({ error: 'Pagination must use a positive page and a limit from 1 to 100' });
      }
      query = query.skip((page - 1) * limit).limit(limit);
    }
    res.json(await query.lean());
  } catch (err) { sendInternalError(err, req, res); }
});

router.post('/', authorize('manufacturing:edit'), idempotency, async (req, res) => {
  try {
    const { userId, topic, trainedOn, validUntil, certificateRef } = req.body;
    if (!userId || !topic || !trainedOn || !validUntil || !certificateRef) return res.status(400).json({ error: 'Operator, training topic, training date, validity date and certificate evidence reference are required' });
    if (!req.user || !req.user.id || !req.user.name) return res.status(401).json({ error: 'Authenticated training recorder identity is required' });
    if (!mongoose.isValidObjectId(userId)) return res.status(400).json({ error: 'Invalid operator ID' });
    if (typeof topic !== 'string' || !topic.trim() || topic.trim().length > MAX_TOPIC) return res.status(400).json({ error: 'Training topic must be 1–160 characters' });
    if (typeof certificateRef !== 'string' || !certificateRef.trim() || certificateRef.trim().length > MAX_CERTIFICATE_REF) return res.status(400).json({ error: 'Certificate evidence reference must be 1–500 characters' });
    const start = new Date(trainedOn), end = new Date(validUntil), now = new Date();
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > now || end <= start) return res.status(400).json({ error: 'Training dates must be valid; training cannot be future-dated and validity must end after training' });
    const record = await TrainingRecord.create({
      userId, userName: typeof req.body.userName === 'string' ? req.body.userName.trim().slice(0, 160) : '',
      topic: topic.trim(), trainedOn: start, validUntil: end, trainedBy: req.user.name,
      trainedByUser: req.user.id, certificateRef: certificateRef.trim(), status: 'pending_verification'
    });
    res.status(201).json(record);
  } catch (err) { res.status(400).json({ error: err.message }); }
});

router.patch('/:id/verify', authorize('manufacturing:edit'), idempotency, async (req, res) => {
  try {
    if (!req.user || !req.user.id || !req.user.name) return res.status(401).json({ error: 'Authenticated training reviewer identity is required' });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid training record ID' });
    const record = await TrainingRecord.findById(req.params.id);
    if (!record) return res.status(404).json({ error: 'Training record not found' });
    if (String(record.trainedByUser) === String(req.user.id)) return res.status(400).json({ error: 'Independent training evidence review is required' });
    if (record.status !== 'pending_verification') return res.status(400).json({ error: 'Only pending training evidence can be verified' });
    const now = new Date();
    if (!record.topic || !record.trainedOn || new Date(record.trainedOn) > now || !record.validUntil ||
        new Date(record.validUntil) <= now || !record.certificateRef || !record.trainedBy) {
      return res.status(400).json({ error: 'Training evidence is incomplete, expired or invalid' });
    }
    const status = req.body.status || 'verified';
    if (!['verified', 'rejected'].includes(status)) return res.status(400).json({ error: 'Reviewer disposition must be verified or rejected' });
    if (req.body.notes !== undefined && (typeof req.body.notes !== 'string' || req.body.notes.length > MAX_NOTES)) {
      return res.status(400).json({ error: 'Verification notes must be 2000 characters or fewer' });
    }
    record.status = status;
    record.verifiedBy = req.user.id;
    record.verifiedByName = req.user.name;
    record.verifiedAt = now;
    record.verificationNotes = (req.body.notes || '').trim();
    await record.save();
    res.json(record);
  } catch (err) { res.status(400).json({ error: err.message }); }
});

module.exports = router;

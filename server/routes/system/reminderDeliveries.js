const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const mongoose = require('mongoose');
const DoctorGreetingDelivery = require('../../models/DoctorGreetingDelivery');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/requiredIdempotency');
const { logAction } = require('../../utils/auditLogger');
const { sendInternalError } = require('../../utils/sendInternalError');

const reminderRequeueSchemas = {
  requeue: z.object({
    reason: z.string().optional(),
  }).passthrough().default({}),
};

const router = express.Router();
const NEEDS_REVIEW = ['failed', 'dead_letter'];
const MAX_LIMIT = 100;

// Deliveries that did not complete. Contact details and message text are never returned.
router.get('/', authorize('mr:approveDoctors'), async (req, res) => {
  try {
    const unsupported = Object.keys(req.query).find(key => !['status', 'limit'].includes(key));
    if (unsupported) return res.status(400).json({ error: `Unsupported filter: ${unsupported}`, code: 'INVALID_DELIVERY_FILTER' });
    const requested = req.query.status;
    // Select the filter value from our own constants so request input never enters the query object.
    const selectedStatus = typeof requested === 'string' ? NEEDS_REVIEW.find(item => item === requested) : undefined;
    if (requested !== undefined && selectedStatus === undefined) {
      return res.status(400).json({ error: 'status must be failed or dead_letter', code: 'INVALID_DELIVERY_STATUS' });
    }
    const limitValue = req.query.limit === undefined ? '50' : req.query.limit;
    if (typeof limitValue !== 'string' || !/^[1-9]\d*$/.test(limitValue) || Number(limitValue) > MAX_LIMIT) {
      return res.status(400).json({ error: `limit must be a positive integer no greater than ${MAX_LIMIT}`, code: 'INVALID_DELIVERY_LIMIT' });
    }
    const filter = { status: selectedStatus === undefined ? { $in: NEEDS_REVIEW } : selectedStatus };
    const [items, total] = await Promise.all([
      DoctorGreetingDelivery.find(filter)
        .select('doctorId eventType eventYear status attempts nextAttemptAt lastAttemptAt lastError deadLetteredAt requeueCount')
        .populate('doctorId', 'name').sort({ updatedAt: -1, _id: -1 }).limit(Number(limitValue)).lean(),
      DoctorGreetingDelivery.countDocuments(filter)
    ]);
    return res.json({
      items: items.map(item => ({ ...item, doctorName: item.doctorId?.name || '', doctorId: item.doctorId?._id || item.doctorId })),
      total,
      truncated: total > items.length,
      generatedAt: new Date().toISOString()
    });
  } catch {
    return sendInternalError(new Error('Unable to load reminder deliveries'), req, res, { message: 'Unable to load reminder deliveries', code: 'REMINDER_DELIVERIES_FAILED' });
  }
});

// Manual recovery. Resets the attempt budget so the next scheduler run may try again, and records who did it.
router.patch('/:id/requeue', authorize('mr:approveDoctors'), idempotency, validate(reminderRequeueSchemas.requeue), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid delivery id', code: 'INVALID_DELIVERY_ID' });
    const actorId = req.user?.id || req.user?._id;
    if (!actorId) return res.status(403).json({ error: 'Authenticated identity is required' });
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 10) return res.status(400).json({ error: 'A reason of at least 10 characters is required', code: 'REQUEUE_REASON_REQUIRED' });

    const previous = await DoctorGreetingDelivery.findOneAndUpdate(
      { _id: new mongoose.Types.ObjectId(req.params.id), status: { $in: NEEDS_REVIEW } },
      {
        $set: { status: 'failed', attempts: 0, nextAttemptAt: null, leaseExpiresAt: null, deadLetteredAt: null, lastRequeuedAt: new Date(), lastRequeuedBy: actorId },
        $inc: { requeueCount: 1 }
      },
      { new: false }
    ).select('status attempts lastError doctorId eventType eventYear').lean();
    if (!previous) {
      return res.status(409).json({ error: 'Delivery is not awaiting review or no longer exists', code: 'DELIVERY_NOT_REQUEUEABLE' });
    }
    await logAction({
      action: 'REMINDER_DELIVERY_REQUEUED',
      description: `Requeued ${previous.eventType} greeting delivery (${previous.eventYear}) after ${previous.status}`,
      details: { deliveryId: previous._id, previousStatus: previous.status, previousAttempts: previous.attempts, previousError: previous.lastError, reason },
      req
    });
    return res.json({ id: String(previous._id), status: 'failed', requeued: true });
  } catch {
    return sendInternalError(new Error('Unable to requeue delivery'), req, res, { message: 'Unable to requeue delivery', code: 'REMINDER_DELIVERY_REQUEUE_FAILED' });
  }
});

module.exports = router;

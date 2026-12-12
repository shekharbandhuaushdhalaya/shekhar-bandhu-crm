const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const rateLimit = require('express-rate-limit');
const crypto = require('crypto');
const WebhookEvent = require('../../models/WebhookEvent');
const Dispatch = require('../../models/Dispatch');
const { publicTenant } = require('../../middleware/publicTenant');
const { runWithTenant } = require('../../utils/tenantContext');
const { recomputeOrderLogisticsFromChallan } = require('../../services/dispatchService');
const { sendInternalError } = require('../../utils/sendInternalError');
const logger = require('../../utils/logger');

const courierSchemas = {
  webhook: z.object({
    trackingId: z.string().optional(),
    status: z.string().optional(),
    courierName: z.string().optional(),
    trackingUrl: z.string().optional(),
  }).passthrough(),
};

const router = express.Router();
const allowedStatuses = new Set(['pending','dispatched','in_transit','out_for_delivery','delivered','returned']);
const publicTrackingLimiter = rateLimit({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many tracking lookups, please try again later.' } });

function safeHexEqual(provided, expected) {
  try {
    const a = Buffer.from(String(provided || ''), 'hex');
    const b = Buffer.from(String(expected || ''), 'hex');
    return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
  } catch { return false; }
}

// Public tracking is storefront-tenant scoped. It exposes only logistics-safe fields.
router.get('/track/:trackingId', publicTrackingLimiter, publicTenant, async (req, res) => {
  try {
    const trackingId = String(req.params.trackingId || '').trim();
    if (!trackingId) return res.status(400).json({ error: 'Tracking number is required' });
    const dispatch = await Dispatch.findOne({ $or: [{ trackingId }, { lrNo: trackingId }] }).lean();
    if (!dispatch) return res.status(404).json({ error: 'Shipment record not found for this tracking number' });
    res.json({
      dispatchNo: dispatch.dispatchNo,
      challanNo: dispatch.challanNo || '',
      courierName: dispatch.courierName || dispatch.transporter || 'Carrier',
      trackingId: dispatch.trackingId || dispatch.lrNo,
      status: dispatch.status || 'in_transit',
      trackingUrl: dispatch.trackingUrl || '',
      dispatchedAt: dispatch.dispatchDate || dispatch.createdAt,
      deliveredAt: dispatch.deliveredAt || null,
    });
  } catch (error) { sendInternalError(error, req, res); }
});

// Carrier webhook: signed globally, then bound to the tenant that owns the tracking record.
router.post('/webhook', validate(courierSchemas.webhook), async (req, res) => {
  const raw = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
  try {
    const secret = process.env.COURIER_WEBHOOK_SECRET;
    if (!secret) return res.status(503).json({ error: 'Courier webhook is not configured' });
    const provided = req.headers['x-webhook-signature'] || '';
    const expected = crypto.createHmac('sha256', secret).update(raw).digest('hex');
    if (!safeHexEqual(provided, expected)) return res.status(401).json({ error: 'Invalid webhook signature' });

    const trackingId = String(req.body?.trackingId || '').trim();
    const status = String(req.body?.status || '').trim();
    if (!trackingId || !allowedStatuses.has(status)) return res.status(400).json({ error: 'Valid trackingId and status are required' });

    // Resolve tenant ownership from the physical dispatch record without running an unscoped model query.
    // Tracking and LR numbers are unique per firm, not globally, so a match in more than one firm is
    // ambiguous: updating either one would let one carrier's event move another firm's shipment.
    const candidates = await Dispatch.collection
      .find({ $or: [{ trackingId }, { lrNo: trackingId }] }, { projection: { _id: 1, firmId: 1 }, limit: 2 })
      .toArray();
    if (candidates.length > 1) {
      const hashed = crypto.createHash('sha256').update(trackingId).digest('hex').slice(0, 12);
      logger.warn('[courier-webhook] ambiguous tracking id', hashed, 'matched', candidates.length, 'shipments');
      return res.status(409).json({
        error: 'This tracking id matches shipments in more than one firm. Send a firm reference with the event.',
        code: 'AMBIGUOUS_TRACKING_ID',
      });
    }
    const rawDispatch = candidates[0];
    if (!rawDispatch?.firmId) return res.status(404).json({ error: 'Shipment record not found' });
    const firmId = String(rawDispatch.firmId);
    const eventId = String(req.headers['x-event-id'] || crypto.createHash('sha256').update(raw).digest('hex'));

    const outcome = await runWithTenant({ firmId, webhook: true }, async () => {
      try {
        await WebhookEvent.create({ provider: 'courier', eventId, eventType: status, signatureValid: true, payload: req.body, status: 'received' });
      } catch (error) {
        if (error.code === 11000) return { duplicate: true };
        throw error;
      }
      const dispatch = await Dispatch.findOne({ _id: rawDispatch._id });
      if (!dispatch) return { missing: true };
      dispatch.status = status;
      if (req.body.courierName) dispatch.courierName = String(req.body.courierName).slice(0, 120);
      if (req.body.trackingUrl) dispatch.trackingUrl = String(req.body.trackingUrl).slice(0, 500);
      if (status === 'delivered' && !dispatch.deliveredAt) dispatch.deliveredAt = new Date();
      await dispatch.save();
      if (dispatch.challanId) await recomputeOrderLogisticsFromChallan(dispatch.challanId);
      await WebhookEvent.updateOne({ provider: 'courier', eventId }, { $set: { status: 'processed', processedAt: new Date() } });
      return { dispatch, duplicate: false };
    });

    if (outcome.duplicate) return res.json({ success: true, duplicate: true });
    if (req.io?.toFirm && outcome.dispatch) req.io.toFirm(firmId, 'dispatch_updated', { type: 'courier_webhook', id: outcome.dispatch._id });
    return res.json({ success: true, message: 'Logistics webhook processed' });
  } catch (error) {
    return sendInternalError(error, req, res);
  }
});

module.exports = router;

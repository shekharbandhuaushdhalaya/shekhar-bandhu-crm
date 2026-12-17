const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const mongoose = require('mongoose');
const crypto = require('crypto');
const SystemSettings = require('../../models/SystemSettings');
const WebhookEvent = require('../../models/WebhookEvent');
const Invoice = require('../../models/Invoice');
const idempotency = require('../../middleware/requiredIdempotency');
const { authorize } = require('../../middleware/authorize');
const { postGatewayPayment } = require('../../services/paymentPostingService');
const { runWithTenant, getFirmId } = require('../../utils/tenantContext');
const { sendInternalError } = require('../../utils/sendInternalError');

const gatewaySchemas = {
  createOrder: z.object({
    invoiceId: z.string().optional(),
  }).passthrough(),
  verify: z.object({
    invoiceId: z.string().optional(),
    razorpay_order_id: z.string().optional(),
    razorpay_payment_id: z.string().optional(),
    razorpay_signature: z.string().optional(),
  }).passthrough(),
  // The handler checks the signature over req.rawBody, so the body is only shape-guarded.
  webhook: z.object({}).passthrough(),
};

const router = express.Router();
const money = n => Number(Number(n || 0).toFixed(2));
const WEBHOOK_PROCESSING_STALE_AFTER_MS = 15 * 60 * 1000;

function toObjectId(value) {
  if (typeof value !== 'string' || !/^[a-fA-F0-9]{24}$/.test(value)) return null;
  return mongoose.Types.ObjectId.createFromHexString(value);
}

function secureEqualHex(a, b) {
  try {
    if (typeof a !== 'string' || typeof b !== 'string' || !/^[a-fA-F0-9]{64}$/.test(a) || !/^[a-fA-F0-9]{64}$/.test(b)) return false;
    const aa = Buffer.from(a, 'hex');
    const bb = Buffer.from(b, 'hex');
    return crypto.timingSafeEqual(aa, bb);
  } catch { return false; }
}

async function razorpayApiRequest({ keyId, keySecret, method, path, payload }) {
  const response = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
      Accept: 'application/json',
      'Content-Type': 'application/json'
    },
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    signal: AbortSignal.timeout(10000)
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw Object.assign(new Error('Razorpay API request failed'), {
      code: 'RAZORPAY_API_ERROR',
      status: response.status,
      gatewayCode: data?.error?.code
    });
  }
  return data;
}

async function gatewaySettings() {
  const settings = await SystemSettings.findOne({ key: 'company_config' }).select('+razorpayKeySecret +razorpayWebhookSecret');
  return {
    settings,
    keyId: process.env.RAZORPAY_KEY_ID || settings?.razorpayKeyId,
    keySecret: process.env.RAZORPAY_KEY_SECRET || settings?.razorpayKeySecret,
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || settings?.razorpayWebhookSecret,
  };
}

router.post('/create-order', authorize('payment:create'), idempotency, validate(gatewaySchemas.createOrder), async (req, res) => {
  try {
    const invoiceId = toObjectId(req.body?.invoiceId);
    if (!invoiceId) return res.status(400).json({ error: 'A valid invoice identifier is required', code: 'INVALID_GATEWAY_INVOICE_ID' });
    const invoice = await Invoice.findOne({ _id: invoiceId, type: 'sale', isFinalized: true });
    if (!invoice || !invoice.customerId) return res.status(404).json({ error: 'Finalized customer-linked Sale Invoice not found', code: 'INVALID_GATEWAY_INVOICE' });
    const outstanding = money(Math.max(0, Number(invoice.amount || 0) - Number(invoice.amountPaid || 0)));
    if (!(outstanding > 0)) return res.status(409).json({ error: 'Invoice is already paid', code: 'INVOICE_ALREADY_PAID' });
    const { settings, keyId, keySecret } = await gatewaySettings();
    if (!settings?.paymentGatewayEnabled || !keyId || !keySecret) return res.status(400).json({ error: 'Payment gateway is not configured.' });
    const firmId = getFirmId();
    if (!firmId) return sendInternalError(new Error('Tenant context missing'), req, res, { message: 'Tenant context missing', code: 'TENANT_CONTEXT_REQUIRED' });
    const requestedAmountPaise = Math.round(outstanding * 100);
    const order = await razorpayApiRequest({
      keyId, keySecret, method: 'POST', path: '/orders',
      payload: {
        amount: requestedAmountPaise, currency: 'INR', receipt: invoice.invoiceNo,
        notes: { firmId: String(firmId), invoiceId: String(invoice._id), invoiceNo: invoice.invoiceNo },
      }
    });
    if (!order || typeof order.id !== 'string' || !/^order_[A-Za-z0-9]+$/.test(order.id) ||
        order.amount !== requestedAmountPaise || order.currency !== 'INR') {
      throw Object.assign(new Error('Razorpay returned an invalid order response'), { code: 'INVALID_GATEWAY_ORDER_RESPONSE' });
    }
    invoice.gatewayOrderId = order.id;
    await invoice.save();
    res.json({ orderId: order.id, amount: order.amount, currency: order.currency, receipt: order.receipt, keyId, invoiceNo: invoice.invoiceNo, customerName: invoice.customerName || '' });
  } catch { res.status(502).json({ error: 'Unable to create payment gateway order', code: 'GATEWAY_ORDER_CREATION_FAILED' }); }
});

router.post('/verify', authorize('payment:create'), idempotency, validate(gatewaySchemas.verify), async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
    const invoiceObjectId = toObjectId(req.body?.invoiceId);
    if (typeof razorpay_order_id !== 'string' || typeof razorpay_payment_id !== 'string' ||
        typeof razorpay_signature !== 'string' || !invoiceObjectId) {
      return res.status(400).json({ error: 'Valid payment verification fields are required', code: 'INVALID_GATEWAY_VERIFICATION_INPUT' });
    }
    if (razorpay_order_id.length > 200 || !/^order_[A-Za-z0-9]+$/.test(razorpay_order_id) ||
        razorpay_payment_id.length > 200 || !/^pay_[A-Za-z0-9]+$/.test(razorpay_payment_id)) {
      return res.status(400).json({ error: 'Invalid gateway order or payment identifier', code: 'INVALID_GATEWAY_PAYMENT_ID' });
    }
    const { keyId, keySecret } = await gatewaySettings();
    if (!keyId || !keySecret) return res.status(400).json({ error: 'Payment gateway not configured' });
    const expected = crypto.createHmac('sha256', keySecret).update(`${razorpay_order_id}|${razorpay_payment_id}`).digest('hex');
    if (!secureEqualHex(expected, razorpay_signature)) return res.status(400).json({ error: 'Invalid payment signature', code: 'INVALID_GATEWAY_SIGNATURE' });
    const invoice = await Invoice.findOne({ _id: invoiceObjectId, type: 'sale', isFinalized: true });
    if (!invoice || !invoice.customerId) return res.status(404).json({ error: 'Eligible invoice not found', code: 'INVALID_GATEWAY_INVOICE' });
    if (!invoice.gatewayOrderId || invoice.gatewayOrderId !== razorpay_order_id) return res.status(409).json({ error: 'Gateway order does not belong to this CRM invoice', code: 'GATEWAY_ORDER_MISMATCH' });
    const providerPayment = await razorpayApiRequest({
      keyId, keySecret, method: 'GET', path: `/payments/${encodeURIComponent(razorpay_payment_id)}`
    });
    if (providerPayment?.id !== razorpay_payment_id || providerPayment?.order_id !== razorpay_order_id || providerPayment?.currency !== 'INR') {
      return res.status(409).json({ error: 'Gateway payment details do not match the CRM order', code: 'GATEWAY_PAYMENT_DETAILS_MISMATCH' });
    }
    if (providerPayment.status !== 'captured') {
      return res.status(409).json({ error: 'Gateway payment has not been captured', code: 'GATEWAY_PAYMENT_NOT_CAPTURED' });
    }
    if (!Number.isSafeInteger(providerPayment.amount) || providerPayment.amount <= 0) {
      return res.status(409).json({ error: 'Gateway returned an invalid captured amount', code: 'INVALID_GATEWAY_PAYMENT_AMOUNT' });
    }
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!actorId || !actorName) return res.status(403).json({ error: 'Authenticated gateway payment operator identity is required', code: 'GATEWAY_OPERATOR_IDENTITY_REQUIRED' });
    const result = await postGatewayPayment({ invoice, amount: money(providerPayment.amount / 100), transactionId: razorpay_payment_id, gatewayOrderId: razorpay_order_id, gatewayMethod: providerPayment.method, createdByUserId: actorId, createdByName: actorName, gatewayData: { razorpay_order_id, razorpay_payment_id, paidAt: new Date(), verified: true, providerStatus: providerPayment.status, currency: providerPayment.currency } });
    if (req.io) { req.io.emit('payment_updated', { type: 'gateway_verified', invoiceId: invoice._id }); req.io.emit('invoice_updated', { type: 'payment_posted', id: invoice._id }); }
    res.json({ success: true, message: 'Payment verified successfully', invoice: result.invoice, payment: result.payment });
  } catch (_) { sendInternalError(_, req, res, { message: 'Unable to verify and post gateway payment', code: 'GATEWAY_VERIFY_FAILED' }); }
});

router.post('/webhook', validate(gatewaySchemas.webhook), async (req, res) => {
  const raw = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
  const event = req.body?.event || '';
  const paymentEntity = req.body?.payload?.payment?.entity;
  const orderEntity = req.body?.payload?.order?.entity;
  const notes = orderEntity?.notes || paymentEntity?.notes || {};
  const firmObjectId = toObjectId(notes.firmId);
  const invoiceObjectId = toObjectId(notes.invoiceId);
  const suppliedEventId = req.headers['x-razorpay-event-id'] || req.body?.id;
  const eventId = typeof suppliedEventId === 'string' && suppliedEventId.length > 0 && suppliedEventId.length <= 200
    ? suppliedEventId
    : crypto.createHash('sha256').update(raw).digest('hex');
  if (!firmObjectId) return res.status(400).json({ error: 'Webhook missing a valid tenant binding', code: 'TENANT_BINDING_REQUIRED' });

  let processingToken = crypto.randomUUID();
  try {
    const result = await runWithTenant({ firmId: String(firmObjectId), webhook: true }, async () => {
      const { webhookSecret } = await gatewaySettings();
      if (!webhookSecret) throw Object.assign(new Error('Webhook secret is not configured for this firm'), { code: 'WEBHOOK_NOT_CONFIGURED' });
      const expected = crypto.createHmac('sha256', webhookSecret).update(raw).digest('hex');
      if (!secureEqualHex(expected, req.headers['x-razorpay-signature'])) throw Object.assign(new Error('Invalid webhook signature'), { code: 'INVALID_WEBHOOK_SIGNATURE' });
      try {
        await WebhookEvent.create({ provider: 'razorpay', eventId, eventType: event, signatureValid: true, payload: req.body, status: 'processing', processingStartedAt: new Date(), processingToken });
      } catch (error) {
        if (error.code !== 11000) throw error;
        // Only retry events whose prior processing attempt failed or was left
        // in the initial received state. A conditional update makes the claim
        // atomic so concurrent provider retries cannot process the same event.
        const staleBefore = new Date(Date.now() - WEBHOOK_PROCESSING_STALE_AFTER_MS);
        const retryToken = crypto.randomUUID();
        const retry = await WebhookEvent.findOneAndUpdate(
          {
            provider: 'razorpay', eventId,
            $or: [
              { status: { $in: ['failed', 'received'] } },
              { status: 'processing', processingStartedAt: { $lte: staleBefore } },
              { status: 'processing', processingStartedAt: { $exists: false }, createdAt: { $lte: staleBefore } }
            ]
          },
          { $set: { status: 'processing', processingStartedAt: new Date(), processingToken: retryToken, lastError: '' }, $inc: { attempts: 1 } },
          { returnDocument: 'after' }
        );
        if (!retry) return { duplicate: true };
        processingToken = retryToken;
      }
      if (['payment.captured', 'order.paid'].includes(event)) {
        if (!invoiceObjectId) throw Object.assign(new Error('Webhook invoice identifier is invalid'), { code: 'INVALID_GATEWAY_INVOICE' });
        const invoice = await Invoice.findOne({ _id: invoiceObjectId, type: 'sale', isFinalized: true });
        if (!invoice || !invoice.customerId) throw Object.assign(new Error('Webhook invoice is not eligible'), { code: 'INVALID_GATEWAY_INVOICE' });
        const paymentId = paymentEntity?.id;
        const gatewayOrderId = paymentEntity?.order_id || orderEntity?.id;
        if (!paymentId && event === 'order.paid') {
          // order.paid payloads may not include the captured payment entity.
          // Keep an explicit ignored record; payment.captured must be enabled
          // in the provider dashboard to post the actual money movement.
          await WebhookEvent.updateOne(
            { provider: 'razorpay', eventId, processingToken },
            { $set: { status: 'ignored', lastError: 'ORDER_PAID_WITHOUT_PAYMENT_ENTITY', processedAt: new Date() } }
          );
          return { duplicate: false, ignored: true };
        }
        if (typeof paymentId !== 'string' || !paymentId || typeof gatewayOrderId !== 'string' ||
            !invoice.gatewayOrderId || invoice.gatewayOrderId !== gatewayOrderId) {
          throw Object.assign(new Error('Webhook payment or order identifier is invalid'), { code: 'GATEWAY_ORDER_MISMATCH' });
        }
        const amountPaise = Number(paymentEntity?.amount);
        if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
          throw Object.assign(new Error('Webhook captured amount is invalid'), { code: 'INVALID_GATEWAY_PAYMENT_AMOUNT' });
        }
        try {
          // Record the full captured amount. If it exceeds the invoice balance,
          // paymentPostingService preserves the remainder as unallocated credit.
          await postGatewayPayment({
            invoice,
            amount: money(amountPaise / 100),
            transactionId: paymentId,
            gatewayOrderId,
            gatewayMethod: paymentEntity.method,
            gatewayData: { event, webhook: true, capturedAt: new Date(), amountPaise, currency: paymentEntity.currency || 'INR' }
          });
        } catch (error) {
          if (error?.code !== 11000) throw error;
          // A provider retry or a second event can repeat the same transaction
          // ID; the unique Payment gatewayTransactionId makes that a safe no-op.
        }
      }
      await WebhookEvent.updateOne(
        { provider: 'razorpay', eventId, processingToken },
        { $set: { status: 'processed', processedAt: new Date() } }
      );
      return { duplicate: false };
    });
    if (result.duplicate) return res.json({ status: 'ok', duplicate: true });
    if (!result.ignored && req.io?.toFirm) req.io.toFirm(String(firmObjectId), 'payment_updated', { type: 'gateway_webhook', invoiceId: invoiceObjectId });
    res.json(result.ignored ? { status: 'ok', ignored: true } : { status: 'ok' });
  } catch (error) {
    const failureCode = error.code === 'INVALID_WEBHOOK_SIGNATURE' ? 'INVALID_WEBHOOK_SIGNATURE' : 'WEBHOOK_PROCESSING_FAILED';
    await runWithTenant({ firmId: String(firmObjectId), webhook: true }, () => WebhookEvent.updateOne(
      { provider: 'razorpay', eventId, processingToken },
      { $set: { status: 'failed', lastError: failureCode }, $inc: { attempts: 1 } }
    )).catch(() => {});
    res.status(failureCode === 'INVALID_WEBHOOK_SIGNATURE' ? 400 : 500).json({ error: failureCode === 'INVALID_WEBHOOK_SIGNATURE' ? 'Invalid webhook signature' : 'Unable to process payment webhook', code: failureCode });
  }
});

module.exports = router;

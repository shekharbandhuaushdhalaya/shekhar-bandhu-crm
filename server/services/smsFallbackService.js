/**
 * Multi-channel message dispatcher with automatic SMS gateway fallback
 */
const { sendWhatsAppNotification } = require('../utils/whatsappService');
const { dltTemplateMode } = require('../utils/featureFlags');
const logger = require('../utils/logger');

async function sendMultiChannelNotification(phone, messageBody, context = {}) {
  if (!phone || !messageBody) return { success: false, reason: 'Missing phone or message' };

  const cleanPhone = phone.trim().replace(/[^0-9+]/g, '');

  try {
    // 1. Attempt the configured primary channel. In production the provider
    // helper fails closed when credentials are absent; never report a fake
    // WhatsApp/SMS delivery as successful.
    const delivery = await sendWhatsAppNotification(cleanPhone, messageBody, context);
    if (delivery?.success) return { ...delivery, channel: 'whatsapp', phone: cleanPhone };
    // A consent refusal is an answer, not a delivery failure to retry on another channel:
    // the same person refused the same message.
    if (delivery?.blocked) return { success: false, blocked: true, code: delivery.code, channel: 'whatsapp', phone: cleanPhone, reason: delivery.reason };
    if (process.env.NODE_ENV === 'production') return { success: false, channel: 'whatsapp', phone: cleanPhone, reason: delivery?.error || 'WhatsApp delivery failed' };
  } catch (err) {
    logger.warn(`[WHATSAPP FAILED] ${err.message}. Falling back to SMS gateway...`);
  }

  // 2. SMS in India must ride an approved DLT template. When a caller names one, the
  // template must exist, be approved and match the purpose before anything is attempted.
  // The provider is not configured yet, so this is the gate a real provider integration
  // must call; refusing here is what stops a free-text SMS being added later by accident.
  // DLT_TEMPLATE_MODE decides how far the gate looks: 'warn' classifies and logs every
  // fallback, 'block' also refuses one that names no template, 'off' (the default) keeps
  // the pre-C3 behaviour. See docs/DLT_WIRING_PLAN.md.
  const { dltGate } = require('./smsTemplateService');
  const refusal = await dltGate({
    mode: dltTemplateMode(),
    site: context.source || 'unspecified',
    purpose: context.purpose || 'marketing',
    templateName: context.templateName,
  });
  if (refusal) return { ...refusal, channel: 'sms_fallback', phone: cleanPhone };

  // A real SMS provider can be added here. Until then, non-production
  // environments may simulate the fallback, but production must fail closed.
  if (process.env.NODE_ENV === 'production') return { success: false, channel: 'sms_fallback', phone: cleanPhone, reason: 'SMS provider is not configured' };
  logger.info(`[SMS FALLBACK SIMULATED to ${cleanPhone}]: ${messageBody.slice(0, 50)}...`);
  return { success: true, simulated: true, channel: 'sms_fallback', phone: cleanPhone };
}

module.exports = {
  sendMultiChannelNotification
};

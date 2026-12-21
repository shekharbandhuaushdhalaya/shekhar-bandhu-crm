const config = require('../src/config');
const logger = require('./logger');
const consentService = require('../services/consentService');

/**
 * Escapes regex special characters safely.
 */
function safeEscapeRegex(str) {
  if (!str) return '';
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Sends a WhatsApp notification message using Twilio (if configured).
 *
 * Consent is checked here, in the one function every outbound message passes through,
 * rather than at each caller: a new screen that sends to a doctor cannot forget to ask,
 * because it cannot reach the provider without passing this gate.
 *
 * `context` says why the message is being sent:
 *   { purpose: 'transactional' | 'service' | 'marketing', partyType?, partyId?, channel? }
 * When purpose is omitted it is treated as marketing, but only for a number that resolves
 * to a party we hold consent for. A staff number is not gated.
 */
async function sendWhatsAppNotification(toPhone, messageText, context = {}) {
  const purpose = context.purpose ? consentService.normalizePurpose(context.purpose) : 'marketing';
  if (purpose !== 'transactional') {
    const party = context.partyId
      ? { partyType: context.partyType || 'Doctor', partyId: context.partyId }
      : await consentService.resolvePartyByPhone(toPhone);
    if (party) {
      const verdict = await consentService.gate({
        partyType: party.partyType,
        partyId: party.partyId,
        channel: context.channel || 'whatsapp',
        purpose,
        source: context.source,
      });
      if (!verdict.allowed) {
        logger.info(`[CONSENT BLOCKED] ${party.partyType} ${party.partyId} on ${context.channel || 'whatsapp'}: ${verdict.reason}`);
        return { success: false, blocked: true, code: verdict.code, reason: verdict.reason };
      }
    }
  }

  try {
    if (!config.twilio.accountSid || !config.twilio.authToken || !config.twilio.whatsappNumber) {
      if (config.isProduction) return { success: false, simulated: false, error: 'WhatsApp provider is not configured' };
      logger.info(`[WhatsApp Simulated Push to ${toPhone}]: ${messageText}`);
      return { success: true, simulated: true };
    }

    const twilio = require('twilio')(config.twilio.accountSid, config.twilio.authToken);
    const formattedPhone = toPhone.startsWith('+') ? toPhone : `+91${toPhone}`;

    const res = await twilio.messages.create({
      from: `whatsapp:${config.twilio.whatsappNumber}`,
      to: `whatsapp:${formattedPhone}`,
      body: messageText
    });

    return { success: true, sid: res.sid };
  } catch (err) {
    logger.error('WhatsApp Push Error:', err.message);
    return { success: false, error: err.message };
  }
}

module.exports = {
  safeEscapeRegex,
  sendWhatsAppNotification
};

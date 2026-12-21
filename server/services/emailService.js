const EmailLog = require('../models/EmailLog');
const consentService = require('./consentService');
const logger = require('../utils/logger');

/**
 * Sends one email.
 *
 * `context` says why it is being sent, in the same words the WhatsApp path uses:
 * `{ purpose: 'transactional' | 'service' | 'marketing', partyType?, partyId? }`. A send with
 * no purpose is treated as marketing, so a forgotten argument blocks rather than leaks. The
 * gate lives here, in the provider call, because that is the only place every email passes.
 */
async function sendEmail({ to, subject, html, text, firmId, purpose, partyType, partyId, source }) {
  const resolvedPurpose = consentService.normalizePurpose(purpose);
  if (resolvedPurpose !== 'transactional') {
    const party = partyId
      ? { partyType: partyType || 'Customer', partyId }
      : await consentService.resolvePartyByEmail(to);
    if (party) {
      const verdict = await consentService.gate({
        partyType: party.partyType,
        partyId: party.partyId,
        channel: 'email',
        purpose: resolvedPurpose,
        source,
      });
      if (!verdict.allowed) {
        logger.info(`[CONSENT BLOCKED] ${party.partyType} ${party.partyId} on email: ${verdict.reason}`);
        return { success: false, blocked: true, code: verdict.code, reason: verdict.reason };
      }
    }
  }

  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) throw new Error('Email provider is not configured');
  const log = await EmailLog.create({ to, subject, from: process.env.EMAIL_FROM, firmId, status: 'queued' });
  try {
    const res = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, html, text }) });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || `Email provider HTTP ${res.status}`);
    await EmailLog.updateOne({ _id: log._id }, { $set: { status: 'sent', providerId: data.id || '', sentAt: new Date() } });
    return data;
  } catch (err) { await EmailLog.updateOne({ _id: log._id }, { $set: { status: 'failed', error: err.message } }); throw err; }
}
module.exports = { sendEmail };

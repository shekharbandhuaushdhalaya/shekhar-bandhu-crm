const SmsTemplate = require('../models/SmsTemplate');
const { BusinessError } = require('../utils/httpErrors');
const logger = require('../utils/logger');

/**
 * Which template category a message purpose needs. A promotional template cannot carry an
 * OTP, and an OTP template cannot carry an offer: the operator checks the category, so
 * sending on the wrong one fails at the gateway rather than at our code.
 */
const CATEGORY_FOR_PURPOSE = {
  marketing: 'promotional',
  service: 'service',
  transactional: 'transactional',
};

/**
 * The template an SMS is allowed to use, or a refusal that names what is missing.
 *
 * `templateName` comes from the caller because only the caller knows which message it is
 * sending; guessing by body text would match the wrong template the first time two
 * messages share a sentence.
 */
/** The register's verdict as a value, so a caller can log it without catching it. */
async function classifyTemplate({ templateName, purpose }) {
  const wanted = CATEGORY_FOR_PURPOSE[purpose] || 'transactional';
  if (!templateName) {
    return { ok: false, code: 'DLT_TEMPLATE_REQUIRED', reason: `SMS requires a registered DLT template; pass the template name for a ${wanted} message` };
  }
  const template = await SmsTemplate.findOne({ name: templateName }).lean();
  if (!template) {
    return { ok: false, code: 'DLT_TEMPLATE_NOT_FOUND', reason: `No DLT template named "${templateName}" is registered` };
  }
  if (template.status !== 'approved') {
    return { ok: false, code: 'DLT_TEMPLATE_NOT_APPROVED', reason: `DLT template "${templateName}" is ${template.status}, not approved` };
  }
  if (template.category !== wanted) {
    return { ok: false, code: 'DLT_TEMPLATE_CATEGORY_MISMATCH', reason: `DLT template "${templateName}" is a ${template.category} template and cannot carry a ${wanted} message` };
  }
  return { ok: true, template };
}

async function approvedTemplateFor({ templateName, purpose }) {
  const verdict = await classifyTemplate({ templateName, purpose });
  if (verdict.ok) return verdict.template;
  throw new BusinessError(verdict.reason, { status: 400, code: verdict.code });
}

/**
 * The gate as the fallback service runs it, and the one line that makes the gap visible.
 *
 * `mode` comes from `dltTemplateMode()`. In `off` a caller that names no template is not
 * looked at, exactly as before. In `warn` every call is classified and logged, and only
 * the refusals that already existed stand. In `block` an unnamed template is refused too.
 *
 * Returns a refusal body, or null when the message may go on to the provider.
 */
async function dltGate({ mode = 'off', site = 'unspecified', purpose = 'marketing', templateName } = {}) {
  if (mode === 'off' && !templateName) return null;
  const verdict = await classifyTemplate({ templateName, purpose });
  if (mode !== 'off') {
    logger.warn(`[DLT ${mode}] site=${site} purpose=${purpose} template=${templateName || '(none named)'} verdict=${verdict.ok ? 'ok' : verdict.code}${verdict.ok ? '' : ` reason=${verdict.reason}`}`);
  }
  if (verdict.ok) return null;
  if (mode === 'block' || templateName) return { success: false, code: verdict.code, reason: verdict.reason };
  return null;
}

/** Mark the operator's answer. Approval is the only status that lets a send through. */
async function recordOperatorDecision({ templateName, status, templateId, rejectedReason, actor }) {
  const allowed = ['submitted', 'approved', 'rejected'];
  if (!allowed.includes(status)) {
    throw new BusinessError(`status must be one of ${allowed.join(', ')}`, { status: 400, code: 'DLT_TEMPLATE_BAD_STATUS' });
  }
  const template = await SmsTemplate.findOne({ name: templateName });
  if (!template) throw new BusinessError(`No DLT template named "${templateName}" is registered`, { status: 404, code: 'DLT_TEMPLATE_NOT_FOUND' });

  template.status = status;
  if (status === 'submitted') template.submittedAt = new Date();
  if (status === 'approved') {
    template.approvedAt = new Date();
    template.rejectedReason = '';
  }
  if (status === 'rejected') template.rejectedReason = rejectedReason || '';
  if (templateId) template.templateId = templateId;
  template.notes = actor ? `${template.notes}\n${new Date().toISOString()} ${status} by ${actor}`.trim() : template.notes;
  await template.save();
  return template;
}

module.exports = { CATEGORY_FOR_PURPOSE, approvedTemplateFor, classifyTemplate, dltGate, recordOperatorDecision };

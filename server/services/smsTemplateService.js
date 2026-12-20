const SmsTemplate = require('../models/SmsTemplate');
const { BusinessError } = require('../utils/httpErrors');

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
async function approvedTemplateFor({ templateName, purpose }) {
  const wanted = CATEGORY_FOR_PURPOSE[purpose] || 'transactional';
  if (!templateName) {
    throw new BusinessError(`SMS requires a registered DLT template; pass the template name for a ${wanted} message`, { status: 400, code: 'DLT_TEMPLATE_REQUIRED' });
  }
  const template = await SmsTemplate.findOne({ name: templateName }).lean();
  if (!template) {
    throw new BusinessError(`No DLT template named "${templateName}" is registered`, { status: 400, code: 'DLT_TEMPLATE_NOT_FOUND' });
  }
  if (template.status !== 'approved') {
    throw new BusinessError(`DLT template "${templateName}" is ${template.status}, not approved`, { status: 400, code: 'DLT_TEMPLATE_NOT_APPROVED' });
  }
  if (template.category !== wanted) {
    throw new BusinessError(`DLT template "${templateName}" is a ${template.category} template and cannot carry a ${wanted} message`, { status: 400, code: 'DLT_TEMPLATE_CATEGORY_MISMATCH' });
  }
  return template;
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

module.exports = { CATEGORY_FOR_PURPOSE, approvedTemplateFor, recordOperatorDecision };

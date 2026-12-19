const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

/**
 * The DLT register. Indian SMS to a phone number must go out on a template that was
 * registered with the operator and approved, on a registered sender id. Sending free text
 * is not a formatting problem, it is a message the operator drops.
 *
 * The record is the register, not a copy of the provider's: `templateId` is the id the
 * operator issued, and `status` is what the operator last told us. Nothing here sends an
 * SMS; it decides whether one may be sent.
 */
const smsTemplateSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  body: { type: String, required: true, trim: true, maxlength: 1000 },

  // What the operator issued. Empty until the template is submitted.
  templateId: { type: String, default: '', trim: true, maxlength: 60 },
  entityId: { type: String, default: '', trim: true, maxlength: 60 },
  senderId: { type: String, default: '', trim: true, maxlength: 20 },

  category: {
    type: String,
    enum: ['transactional', 'service', 'promotional', 'otp'],
    required: true,
  },
  status: {
    type: String,
    enum: ['draft', 'submitted', 'approved', 'rejected'],
    default: 'draft',
  },
  submittedAt: { type: Date, default: null },
  approvedAt: { type: Date, default: null },
  rejectedReason: { type: String, default: '', trim: true, maxlength: 500 },
  notes: { type: String, default: '', trim: true, maxlength: 500 },
}, { timestamps: true, optimisticConcurrency: true });

smsTemplateSchema.index({ name: 1 }, { unique: true });
smsTemplateSchema.index({ status: 1, category: 1 });

smsTemplateSchema.plugin(tenantPlugin);
module.exports = mongoose.model('SmsTemplate', smsTemplateSchema);

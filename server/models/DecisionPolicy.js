const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const bandSchema = new mongoose.Schema({
  minAmount: { type: Number, default: 0, min: 0 },
  maxAmount: { type: Number, default: null }, // null = no upper bound
  approverRoles: { type: [String], default: [] },
  mode: { type: String, enum: ['any', 'all'], default: 'any' },
}, { _id: false });

const delegationSchema = new mongoose.Schema({
  fromUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  toUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  from: { type: Date, required: true },
  to: { type: Date, required: true },
}, { _id: false });

/**
 * How a class of decision is routed. The owner edits these in the product; no release is
 * needed to move a threshold, change who approves, or let something through automatically
 * below a value the business is comfortable with.
 */
const policySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  subjectType: { type: String, required: true, trim: true, index: true },
  description: { type: String, default: '', maxlength: 500 },
  isActive: { type: Boolean, default: true },
  bands: { type: [bandSchema], default: [] },
  autoApprove: {
    enabled: { type: Boolean, default: false },
    maxAmount: { type: Number, default: 0, min: 0 },
  },
  escalation: {
    afterHours: { type: Number, default: 24, min: 1, max: 720 },
    role: { type: String, default: '' },
    // An approval nobody answers cannot chase itself forever. After this many escalations
    // the request is expired, so the inbox stays a list of live work rather than a museum.
    maxEscalations: { type: Number, default: 3, min: 1, max: 20 },
  },
  // A person cannot approve the record they raised. Off only for a documented exception.
  fourEyes: { type: Boolean, default: true },
  delegations: { type: [delegationSchema], default: [] },
}, { timestamps: true });

policySchema.index({ subjectType: 1, isActive: 1 });

policySchema.plugin(tenantPlugin);

module.exports = mongoose.model('DecisionPolicy', policySchema);

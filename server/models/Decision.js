const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const stepSchema = new mongoose.Schema({
  order: { type: Number, required: true },
  // Empty when the decision was raised without a policy: no band named a role, so the
  // caller's route permission is the gate. Four eyes still applies.
  role: { type: String, default: '' },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'skipped'], default: 'pending' },
  decidedAt: { type: Date, default: null },
  comment: { type: String, default: '', maxlength: 2000 },
}, { _id: false });

/**
 * One request for a decision, whatever the subject. A purchase order, an expense claim and
 * a credit release all become the same object, so there is one inbox, one policy format and
 * one audit trail instead of a dozen scattered approvedBy fields.
 */
const decisionSchema = new mongoose.Schema({
  type: { type: String, required: true, trim: true, index: true },
  subjectModel: { type: String, required: true, trim: true },
  subjectId: { type: mongoose.Schema.Types.ObjectId, required: true },
  subjectLabel: { type: String, default: '', trim: true, maxlength: 200 },
  amount: { type: Number, default: 0, min: 0 },
  currency: { type: String, default: 'INR', trim: true, uppercase: true },
  policyId: { type: mongoose.Schema.Types.ObjectId, ref: 'DecisionPolicy', default: null },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'returned', 'auto_approved', 'expired', 'cancelled'],
    default: 'pending',
    index: true,
  },
  steps: { type: [stepSchema], default: [] },
  currentStep: { type: Number, default: 0 },
  // Frozen at request time: what the approver was looking at when they decided.
  evidence: { type: mongoose.Schema.Types.Mixed, default: {} },
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  dueAt: { type: Date, default: null, index: true },
  escalatedAt: { type: Date, default: null },
  escalationCount: { type: Number, default: 0 },
  decidedAt: { type: Date, default: null },
  signature: {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    meaning: { type: String, default: '' },
    at: { type: Date, default: null },
    hash: { type: String, default: '' },
  },
  // Approval says the stock may go. This records that it went: which movement carried it out,
  // how much, by whom. Without it an approved write-off and a completed one look the same.
  execution: {
    at: { type: Date, default: null },
    byUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    byName: { type: String, default: '' },
    qtyBoxes: { type: Number, default: null },
    movementReference: { type: String, default: '' },
    reason: { type: String, default: '' },
    witnessName: { type: String, default: '' },
  },
}, { timestamps: true });

decisionSchema.index({ status: 1, dueAt: 1 });
decisionSchema.index({ subjectModel: 1, subjectId: 1 });

decisionSchema.plugin(tenantPlugin);

decisionSchema.virtual('currentStepRole').get(function currentStepRole() {
  return this.steps[this.currentStep]?.role || null;
});

module.exports = mongoose.model('Decision', decisionSchema);

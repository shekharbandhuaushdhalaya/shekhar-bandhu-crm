const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

/**
 * One scheduled rule and how the firm has configured it. Kept separate from the policy it
 * raises requests under: a policy says who decides, a rule says when to ask.
 */
const automationRuleSchema = new mongoose.Schema({
  type: { type: String, required: true, trim: true },
  enabled: { type: Boolean, default: false },
  config: { type: mongoose.Schema.Types.Mixed, default: {} },
  lastRunAt: { type: Date, default: null },
  lastRunSummary: { type: mongoose.Schema.Types.Mixed, default: null },
}, { timestamps: true });

automationRuleSchema.index({ type: 1 }, { unique: true });

automationRuleSchema.plugin(tenantPlugin);

module.exports = mongoose.model('AutomationRule', automationRuleSchema);

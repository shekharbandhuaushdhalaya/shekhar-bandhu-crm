const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const accountSchema = new mongoose.Schema({
  code: { type: String, required: true },
  name: { type: String, required: true },
  type: { type: String, enum: ['asset', 'liability', 'equity', 'income', 'expense'], required: true },
  parent: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', default: null },
  isActive: { type: Boolean, default: true },
  description: { type: String, default: '' }
}, { timestamps: true });

accountSchema.index({ code: 1 }, { unique: true });
accountSchema.plugin(tenantPlugin);
module.exports = mongoose.model('Account', accountSchema);

const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

// One active hierarchy seat per user and firm. Parent links define the approval chain,
// while territory metadata defines the manager's operational responsibility.
const salesHierarchyNodeSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true, maxlength: 100 },
  levelKey: { type: String, required: true, trim: true, lowercase: true, maxlength: 40 },
  levelOrder: { type: Number, required: true, min: 1, max: 20 },
  parentUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  region: { type: String, default: '', trim: true, maxlength: 100 },
  zone: { type: String, default: '', trim: true, maxlength: 100 },
  territories: [{ type: String, trim: true, maxlength: 100 }],
  delegatedToUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  delegationStartsAt: { type: Date, default: null },
  delegationEndsAt: { type: Date, default: null },
  isActive: { type: Boolean, default: true },
  effectiveFrom: { type: Date, default: Date.now },
  effectiveUntil: { type: Date, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

salesHierarchyNodeSchema.index({ firmId: 1, userId: 1 }, { unique: true, partialFilterExpression: { isActive: true, firmId: { $type: 'objectId' } } });
salesHierarchyNodeSchema.index({ firmId: 1, parentUserId: 1, isActive: 1 });
salesHierarchyNodeSchema.plugin(tenantPlugin);
module.exports = mongoose.model('SalesHierarchyNode', salesHierarchyNodeSchema);

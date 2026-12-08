const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const stepSchema = new mongoose.Schema({
  approverUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  approverRole: { type: String, enum: ['manager', 'admin'], default: 'manager' },
  roleTitle: { type: String, required: true, trim: true },
  levelKey: { type: String, default: '', trim: true, lowercase: true },
  levelOrder: { type: Number, default: 0 },
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'skipped'], default: 'pending' },
  delegatedToUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  actedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  actedAt: { type: Date, default: null },
  dueAt: { type: Date, default: null },
  comments: { type: String, default: '', trim: true, maxlength: 1000 }
}, { _id: true });

const eventSchema = new mongoose.Schema({
  action: { type: String, enum: ['submitted', 'approved', 'rejected', 'returned', 'reassigned', 'delegated', 'admin_override', 'duplicate_reviewed'], required: true },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  actorName: { type: String, default: '' },
  roleTitle: { type: String, default: '' },
  comments: { type: String, default: '', maxlength: 1000 },
  at: { type: Date, default: Date.now },
  fromApproverId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  toApproverId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { _id: true });

const schema = new mongoose.Schema({
  requestNo: { type: String, required: true, trim: true },
  doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: true },
  mrId: { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalRepresentative', required: true },
  submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  submittedByName: { type: String, default: '' },
  doctorSnapshot: { type: mongoose.Schema.Types.Mixed, required: true },
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'returned_for_correction', 'cancelled'], default: 'pending' },
  approvalChain: { type: [stepSchema], default: [] },
  currentApprovalIndex: { type: Number, default: 0, min: 0 },
  events: { type: [eventSchema], default: [] },
  duplicateCandidates: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Doctor' }],
  duplicateCheckStatus: { type: String, enum: ['clear', 'possible_match', 'reviewed'], default: 'clear' },
  submittedAt: { type: Date, default: Date.now },
  completedAt: { type: Date, default: null },
  rejectionReason: { type: String, default: '' }
}, { timestamps: true });

schema.index({ firmId: 1, requestNo: 1 }, { unique: true });
schema.index({ firmId: 1, status: 1, submittedAt: -1 });
schema.index({ firmId: 1, mrId: 1, submittedAt: -1 });
schema.index({ firmId: 1, 'approvalChain.approverUserId': 1, status: 1 });
schema.plugin(tenantPlugin);
module.exports = mongoose.model('DoctorApprovalRequest', schema);

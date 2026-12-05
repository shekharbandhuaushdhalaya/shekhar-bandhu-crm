const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const trainingRecordSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  userName: { type: String, default: '', trim: true, maxlength: 160 },
  topic: { type: String, required: true, trim: true, maxlength: 160 },
  trainedOn: { type: Date, required: true },
  trainedBy: { type: String, required: true, trim: true, maxlength: 160 },
  trainedByUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  validUntil: { type: Date, required: true },
  certificateRef: { type: String, required: true, trim: true, maxlength: 500 },
  status: { type: String, enum: ['pending_verification', 'verified', 'rejected'], default: 'pending_verification', index: true },
  verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  verifiedByName: { type: String, default: '', trim: true, maxlength: 160 },
  verifiedAt: { type: Date, default: null },
  verificationNotes: { type: String, default: '', trim: true, maxlength: 2000 }
}, { timestamps: true, optimisticConcurrency: true });

trainingRecordSchema.index({ userId: 1, topic: 1 });
trainingRecordSchema.index({ status: 1, validUntil: 1 });

trainingRecordSchema.plugin(tenantPlugin);
module.exports = mongoose.model('TrainingRecord', trainingRecordSchema);

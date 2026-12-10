const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const doctorSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  clinicName: { type: String, default: '', trim: true },
  specialization: { type: String, default: '', trim: true },
  category: { type: String, enum: ['A', 'B', 'C', ''], default: '' },
  phone: { type: String, default: '', trim: true },
  email: { type: String, default: '', trim: true, lowercase: true },
  address: { type: String, default: '', trim: true },
  city: { type: String, default: '', trim: true },
  pincode: { type: String, default: '', trim: true },
  latitude: { type: Number },
  longitude: { type: Number },
  birthday: { type: Date, default: null },
  anniversary: { type: Date, default: null },
  preferredTime: { type: String, default: '', trim: true },
  preferredVisitDay: {
    type: String,
    enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', ''],
    default: ''
  },
  monthlySampleQuota: { type: Number, default: null, min: 0, validate: { validator: value => value == null || (Number.isInteger(value) && value >= 0), message: 'Monthly sample quota must be a non-negative whole number' } },
  // Atomic monthly sample quota reservations keyed by yYYYYMM; updated in the same transaction as sample consumption and visit creation.
  sampleQuotaUsage: { type: Map, of: Number, default: {} },
  assignedMrId: { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalRepresentative', default: null },
  approvalStatus: { type: String, enum: ['pending', 'approved', 'returned_for_correction', 'rejected'], default: 'approved', index: true },
  isActive: { type: Boolean, default: true, index: true },
  submittedByMrId: { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalRepresentative', default: null },
  approvedAt: { type: Date, default: null },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  assignmentEffectiveAt: { type: Date, default: Date.now },
  assignmentHistory: [{
    mrId: { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalRepresentative', default: null },
    previousMrId: { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalRepresentative', default: null },
    territory: { type: String, default: '' },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reason: { type: String, default: '' },
    effectiveAt: { type: Date, default: Date.now }
  }],

  areaName: { type: String, default: '', trim: true },
  linkedContactId: { type: mongoose.Schema.Types.ObjectId, ref: 'Contact', default: null },
  linkedCustomerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
  notes: { type: String, default: '' },
}, { timestamps: true });

doctorSchema.index({ name: 'text', clinicName: 'text' });
doctorSchema.index({ assignedMrId: 1 });
doctorSchema.index({ category: 1 });

doctorSchema.plugin(tenantPlugin);
module.exports = mongoose.model('Doctor', doctorSchema);

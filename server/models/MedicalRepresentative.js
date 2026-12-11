const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const medicalRepresentativeSchema = new mongoose.Schema({
  name:          { type: String, required: true, trim: true },
  phone: { type: String, required: true, trim: true },
  email:         { type: String, trim: true, lowercase: true },
  code: { type: String, sparse: true }, // MR code like MR-001
  photo:         { type: String, default: '' }, // profile photo URL
  territory:     { type: String, default: '', trim: true },
  territories:   [{ type: String, trim: true }],
  division:      { type: String, default: '', trim: true },
  team:          { type: String, default: '', trim: true },
  designation:   { type: String, default: 'Medical Representative', trim: true },
  employmentType:{ type: String, enum: ['full_time', 'part_time', 'contract', 'other'], default: 'full_time' },
  backupMrId:   { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalRepresentative', default: null },
  defaultVisitTypes: [{ type: String, trim: true }],
  targetConfig: {
    sales: { type: Number, default: 0 },
    visits: { type: Number, default: 0 },
    newDoctors: { type: Number, default: 0 },
    followUps: { type: Number, default: 0 },
    orders: { type: Number, default: 0 },
  },
  reportingTo:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  territoryHistory: [{
    territory: { type: String, default: '' },
    territories: [{ type: String, trim: true }],
    reportingTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reason: { type: String, default: '' },
    effectiveAt: { type: Date, default: Date.now }
  }],

  dateOfJoining: { type: Date, default: Date.now },
  isActive:      { type: Boolean, default: true },
  deactivatedAt: { type: Date, default: null },
  deactivatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  monthlyTarget: { type: Number, default: 0 }, // sales target in INR
  address:       { type: String, default: '' },
  alternatePhone:{ type: String, default: '' },
  aadharNumber:  { type: String, default: '' }, // masked or encrypted in production
  notes:         { type: String, default: '' },
}, { timestamps: true });

medicalRepresentativeSchema.index({ reportingTo: 1, isActive: 1 });
medicalRepresentativeSchema.index({ phone: 1 }, { unique: true });
medicalRepresentativeSchema.index({ code: 1 }, { unique: true, sparse: true });
medicalRepresentativeSchema.plugin(tenantPlugin);
module.exports = mongoose.model('MedicalRepresentative', medicalRepresentativeSchema);

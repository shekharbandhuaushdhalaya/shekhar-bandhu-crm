const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const equipmentSchema = new mongoose.Schema({
  code: { type: String, required: true, trim: true },
  name: { type: String, required: true, trim: true },
  category: {
    type: String,
    enum: ['mixer', 'drier', 'pulverizer', 'tableting', 'filling', 'packaging', 'qc_instrument', 'other'],
    required: true
  },
  manufacturingUnitId: { type: mongoose.Schema.Types.ObjectId, ref: 'Warehouse', required: true },
  calibrationDueDate: { type: Date, default: null },
  lastMaintenanceDate: { type: Date, default: null },
  status: {
    type: String,
    enum: ['active', 'under_maintenance', 'calibration_due', 'decommissioned'],
    default: 'active'
  },
  notes: { type: String, default: '', trim: true },
  calibrationFrequencyDays: { type: Number, default: 180 },
  calibrationLogs: [{
    calibratedOn: { type: Date, default: Date.now },
    calibratedBy: { type: String, trim: true },
    calibratedByUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    nextDue: Date,
    certificateNo: { type: String, trim: true },
    certificateRef: { type: String, trim: true },
    status: { type: String, enum: ['pending_verification', 'verified', 'rejected'], default: 'pending_verification' },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    verifiedByName: { type: String, default: '', trim: true },
    verifiedAt: { type: Date, default: null },
    verificationNotes: { type: String, default: '', trim: true },
    notes: { type: String, default: '', trim: true }
  }],
  maintenanceLogs: [{
    maintainedOn: { type: Date, default: Date.now },
    maintainedBy: { type: String, trim: true },
    maintainedByUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    type: { type: String, enum: ['preventive', 'breakdown', 'routine'], default: 'preventive' },
    details: { type: String, trim: true },
    cost: { type: Number, min: 0, default: 0 },
    // Existing historical entries are treated as completed; new route-created entries are explicitly open.
    status: { type: String, enum: ['open', 'completed'], default: 'completed' },
    completedOn: { type: Date, default: null },
    completedBy: { type: String, default: '', trim: true },
    completedByUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    completionNotes: { type: String, default: '', trim: true }
  }]
}, { timestamps: true, optimisticConcurrency: true });

equipmentSchema.index({ code: 'text', name: 'text', category: 'text' });

equipmentSchema.index({ code: 1 }, { unique: true });
equipmentSchema.plugin(tenantPlugin);
module.exports = mongoose.model('Equipment', equipmentSchema);

const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');
const doctorAssignmentAuditSchema = new mongoose.Schema({
  mrId: { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalRepresentative', required: true },
  changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  changedByName: { type: String, default: '' },
  reason: { type: String, required: true, trim: true, maxlength: 1000 },
  fromTerritory: { type: String, default: '' },
  toTerritory: { type: String, default: '' },
  fromReportingTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  toReportingTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  territoryUpdatedCount: { type: Number, default: 0, min: 0 },
  doctorChanges: [{
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: true },
    action: { type: String, enum: ['retain', 'assign', 'unassign'], required: true },
    targetMrId: { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalRepresentative', default: null }
  }]
}, { timestamps: true });
doctorAssignmentAuditSchema.index({ firmId: 1, mrId: 1, createdAt: -1 });
doctorAssignmentAuditSchema.plugin(tenantPlugin);
module.exports = mongoose.model('DoctorAssignmentAudit', doctorAssignmentAuditSchema);

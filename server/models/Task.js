const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const taskSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 200 },
  desc: { type: String, default: '', trim: true, maxlength: 5000 },
  priority: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
  status: { type: String, enum: ['pending', 'in_progress', 'completed'], default: 'pending' },
  dueDate: { type: Date, required: true },
  completed: { type: Boolean, default: false },
  completedAt: { type: Date, default: null },
  contactId: { type: mongoose.Schema.Types.ObjectId, ref: 'Contact', default: null },
  leadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', default: null },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  // What raised this task, when a rule did. A licence reminder is one task per licence, so
  // the pair (subjectType, subjectId) is how a second daily pass knows not to raise it again.
  subjectType: { type: String, default: '', trim: true, maxlength: 40 },
  subjectId: { type: mongoose.Schema.Types.ObjectId, default: null },
  // Which reminder window raised it: 60, 30, 7, or 0 for an expired licence. A licence gets
  // one task per window, so (subjectType, subjectId, subjectWindow) is the identity that keeps
  // the daily pass idempotent while still letting the next window raise its own task.
  subjectWindow: { type: Number, default: null, min: 0, max: 365 },
  sourceRule: { type: String, default: '', trim: true, maxlength: 40 },
  overdueNotifiedAt: { type: Date, default: null },
  overdueReminderPolicyVersion: { type: String, default: null, maxlength: 40 },
  overdueEscalatedAt: { type: Date, default: null },
  overdueEscalationPolicyVersion: { type: String, default: null, maxlength: 40 },
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true },
  optimisticConcurrency: true
});

// Keep the legacy boolean contract in sync with the explicit workflow status.
taskSchema.pre('validate', function syncCompletionState() {
  if (this.isModified('status')) {
    this.completed = this.status === 'completed';
    if (this.completed && !this.completedAt) this.completedAt = new Date();
    if (!this.completed) this.completedAt = null;
  } else if (this.isModified('completed')) {
    this.status = this.completed ? 'completed' : 'pending';
    this.completedAt = this.completed ? (this.completedAt || new Date()) : null;
  } else if (this.completed && this.status !== 'completed') {
    this.status = 'completed';
    this.completedAt = this.completedAt || new Date();
  }
});

taskSchema.index({ dueDate: 1 });
taskSchema.index({ assignedTo: 1, completed: 1 });
taskSchema.index({ firmId: 1, completed: 1 });
taskSchema.index({ firmId: 1, leadId: 1, dueDate: 1 });
taskSchema.index({ firmId: 1, contactId: 1, dueDate: 1 });
taskSchema.index({ firmId: 1, subjectType: 1, subjectId: 1, subjectWindow: 1 });

taskSchema.virtual('isOverdue').get(function () {
  return !this.completed && Boolean(this.dueDate) && new Date(this.dueDate) < new Date();
});

taskSchema.plugin(tenantPlugin);
module.exports = mongoose.model('Task', taskSchema);

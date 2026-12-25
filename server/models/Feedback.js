const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const feedbackSchema = new mongoose.Schema({
  userId:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  userName: { type: String, default: '', trim: true },
  role:     { type: String, default: '', trim: true },
  screen:   { type: String, required: true, trim: true, maxlength: 200 },
  category: { type: String, enum: ['bug', 'idea', 'question'], required: true },
  message:  { type: String, required: true, trim: true, maxlength: 4000 },
  severity: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
  status:   { type: String, enum: ['open', 'triaged', 'resolved', 'closed'], default: 'open', index: true },
  reply:    { type: String, default: '', trim: true, maxlength: 4000 },
  handledBy:{ type: String, default: '', trim: true },
  handledAt:{ type: Date, default: null },
}, { timestamps: true });

feedbackSchema.index({ createdAt: -1 });
feedbackSchema.plugin(tenantPlugin);

module.exports = mongoose.model('Feedback', feedbackSchema);

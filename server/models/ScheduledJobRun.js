const mongoose = require('mongoose');

// One row per scheduled job run, so "did the weekly purge happen?" is a question the readiness
// probe can answer. Rows hold counts, never record contents: this collection is not a log of what
// the purge deleted, and keeping the identifiers would defeat the erasure it performs.
const scheduledJobRunSchema = new mongoose.Schema({
  name: { type: String, required: true },
  startedAt: { type: Date, required: true },
  finishedAt: { type: Date, required: true },
  status: { type: String, enum: ['ok', 'failed'], default: 'ok' },
  summary: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: false });

scheduledJobRunSchema.index({ name: 1, finishedAt: -1 });

module.exports = mongoose.model('ScheduledJobRun', scheduledJobRunSchema);

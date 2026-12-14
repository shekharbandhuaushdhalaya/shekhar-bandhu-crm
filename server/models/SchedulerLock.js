const mongoose = require('mongoose');

// One document per named scheduler. The row exists only while a run is in
// flight or while its lease is still valid, so the collection stays tiny.
const schedulerLockSchema = new mongoose.Schema(
  {
    _id: { type: String },
    owner: { type: String, required: true },
    acquiredAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false, timestamps: false }
);

module.exports = mongoose.model('SchedulerLock', schedulerLockSchema);

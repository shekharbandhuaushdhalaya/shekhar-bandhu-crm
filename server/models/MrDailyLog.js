const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const mrDailyLogSchema = new mongoose.Schema({
  mrId:        { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalRepresentative', required: true },
  date:        { type: Date, required: true },
  checkIn: {
    time:      { type: Date },
    latitude:  { type: Number },
    longitude: { type: Number },
    photo:     { type: String, default: '' }, // selfie at check-in
    location:  { type: String, default: '' }, // human-readable address
  },
  checkOut: {
    time:      { type: Date },
    latitude:  { type: Number },
    longitude: { type: Number },
    photo:     { type: String, default: '' },
    location:  { type: String, default: '' },
  },
  startKmReading:  { type: Number, default: 0 },
  endKmReading:    { type: Number, default: 0 },
  totalDistance:   { type: Number, default: 0 },   // odometer-based (endKm - startKm)
  gpsDistance:     { type: Number, default: 0 },   // GPS straight-line (Haversine) in km
  status:          { type: String, enum: ['checked_in', 'checked_out'], default: 'checked_in' },
  notes:           { type: String, default: '' },
  locationHistory: [{
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    timestamp: { type: Date, default: Date.now },
    speed: { type: Number, default: 0 },
    accuracy: { type: Number, default: null }
  }],
  locationHistoryTruncated: { type: Boolean, default: false }
}, { timestamps: true });

mrDailyLogSchema.index({ mrId: 1, date: 1 }, { unique: true });

mrDailyLogSchema.plugin(tenantPlugin);
module.exports = mongoose.model('MrDailyLog', mrDailyLogSchema);

const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const pharmacopoeiaEntrySchema = new mongoose.Schema({
  ayurvedicName: { type: String, required: true, trim: true, index: true },
  botanicalName: { type: String, required: true, trim: true, index: true },
  family: { type: String, default: '', trim: true },
  partUsed: { type: String, default: '', trim: true },
  pharmacopoeialStandard: {
    type: String,
    enum: ['API', 'AFI', 'IP', 'BP', 'USP', 'House Standard'],
    default: 'API'
  },
  monographRef: { type: String, default: '', trim: true },
  synonyms: [{ type: String, trim: true }],
  therapeuticUses: [{ type: String, trim: true }],
  rasa: [{ type: String, trim: true }],           // Taste (e.g. Tikta, Katu, Kashaya)
  virya: { type: String, default: '', trim: true }, // Potency (e.g. Ushna, Sheeta)
  vipaka: { type: String, default: '', trim: true },// Post-digestive effect (e.g. Madhura, Katu)
  guna: [{ type: String, trim: true }],           // Qualities (e.g. Laghu, Ruksha)
  dosage: { type: String, default: '', trim: true },
  description: { type: String, default: '', trim: true },
  // Schedule E1 (toxic herb) herbs must be flagged so the QC workspace can warn
  // before a monograph is imported into raw materials.
  isScheduleE1: { type: Boolean, default: false },
  source: {
    type: String,
    enum: ['manual', 'AI-generated', 'GBIF'],
    default: 'manual'
  },
  verified: { type: Boolean, default: true, index: true }
}, { timestamps: true });

pharmacopoeiaEntrySchema.index({
  ayurvedicName: 'text',
  botanicalName: 'text',
  synonyms: 'text'
});

pharmacopoeiaEntrySchema.index(
  { ayurvedicName: 1 },
  {
    name: 'ayurvedicName_unique_ci',
    unique: true,
    collation: { locale: 'en', strength: 2 }
  }
);

pharmacopoeiaEntrySchema.plugin(tenantPlugin);
module.exports = mongoose.model('PharmacopoeiaEntry', pharmacopoeiaEntrySchema);

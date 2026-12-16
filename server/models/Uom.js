const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

/**
 * A unit of measure, stored per firm so a plant can add its own (a "bottle of 200 ml"
 * pack, a drum, a quintal) without a release.
 *
 * `factor` is how many base units of the dimension one of this unit holds: 1 for the base
 * unit (g, ml, pc), 1000 for kg and l. Conversion between two units of the same dimension
 * is a ratio of factors; conversion across dimensions needs a density and is refused here.
 */
const uomSchema = new mongoose.Schema({
  code: { type: String, required: true, trim: true, lowercase: true, maxlength: 24 },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  dimension: { type: String, enum: ['mass', 'volume', 'count', 'time'], required: true },
  factor: { type: Number, required: true, min: Number.EPSILON },
  decimals: { type: Number, default: 3, min: 0, max: 6 },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });

uomSchema.index({ code: 1 }, { unique: true });

uomSchema.plugin(tenantPlugin);

uomSchema.statics.baseUnits = function baseUnits() {
  return this.find({ factor: 1, isActive: true }).lean();
};

module.exports = mongoose.model('Uom', uomSchema);

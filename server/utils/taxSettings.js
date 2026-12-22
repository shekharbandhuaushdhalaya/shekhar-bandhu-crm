const SystemSettings = require('../models/SystemSettings');

/**
 * Whether this firm deducts TDS and collects TCS at all.
 *
 * It is opt-in. A firm that neither deducts nor collects should not have 0.1% appear on an
 * invoice total because a customer's cumulative purchases crossed a threshold, and the
 * invoice is not the place to discover that the setting was never turned on. Absent
 * document, absent key and `false` all mean the same thing: off.
 */
async function isTdsTcsEnabled(firmId) {
  if (!firmId) return false;
  const settings = await SystemSettings.findOne({ key: 'company_config' }).select('tdsTcsEnabled').lean();
  return settings?.tdsTcsEnabled === true;
}

module.exports = { isTdsTcsEnabled };

const WARNING_WINDOW_DAYS = 60;

/**
 * The single rule for a licence's standing. The `status` field on the document is a cache
 * of this answer, never a second opinion: a licence that expired overnight must read as
 * expired the next time it is listed.
 */
function statusFor(expiryDate, now = new Date()) {
  const expiry = new Date(expiryDate);
  if (Number.isNaN(expiry.getTime())) return 'valid';
  if (expiry <= now) return 'expired';
  if (expiry <= new Date(now.getTime() + WARNING_WINDOW_DAYS * 86400000)) return 'expiring_soon';
  return 'valid';
}

module.exports = { statusFor, WARNING_WINDOW_DAYS };

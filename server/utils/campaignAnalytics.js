const { getRolePermissions } = require('../middleware/authorize');
const { hasPermission } = require('./permissions');

/**
 * A campaign carries its own performance numbers. Reading them is a separate right from
 * seeing that the campaign exists, the same way stock value is separate from stock count.
 */
async function canSeeCampaignAnalytics(req) {
  if (!req.user) return false;
  if (typeof getRolePermissions !== 'function') return false;
  const perms = await getRolePermissions(req.user.firmRole || req.user.role, req.user.firmId || null);
  return hasPermission(perms, 'campaign:analytics');
}

/** Removes the performance block in place so the list keeps its shape. */
function stripCampaignAnalytics(rows) {
  const strip = (row) => {
    if (!row || typeof row !== 'object') return row;
    delete row.analytics;
    return row;
  };
  return Array.isArray(rows) ? rows.map(strip) : strip(rows);
}

module.exports = { canSeeCampaignAnalytics, stripCampaignAnalytics };

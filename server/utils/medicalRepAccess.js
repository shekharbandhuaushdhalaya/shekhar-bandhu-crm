const SalesHierarchyNode = require('../models/SalesHierarchyNode');

/**
 * A field user can access only their own MR record. A configured reporting
 * superior can access the MRs below them through the tenant-scoped hierarchy.
 * Only firm admins and owners retain organisation-wide access.
 */
async function verifyMrAccess(req, targetMrId, MedicalRepresentative) {
  if (!req?.user || !targetMrId || !MedicalRepresentative) return false;
  const role = String(req.user.firmRole || req.user.role || '').toLowerCase();
  if (['admin', 'owner'].includes(role)) return true;

  const targetId = String(targetMrId);
  if (req.user.mrId !== undefined && req.user.mrId !== null && String(req.user.mrId) === targetId) {
    if (!req.user.email) return true;
    const mapped = await MedicalRepresentative.findOne({ email: String(req.user.email).trim().toLowerCase() }).lean();
    if (mapped && String(mapped._id) === targetId) return true;
  }

  if (req.user.email && typeof req.user.email === 'string') {
    const mapped = await MedicalRepresentative.findOne({ email: req.user.email.trim().toLowerCase() }).lean();
    if (mapped && String(mapped._id) === targetId) return true;
  }

  if (!req.user.id && !req.user._id) return false;
  const targetQuery = MedicalRepresentative.findById(targetId);
  if (!targetQuery || typeof targetQuery.select !== 'function') return false;
  const targetMr = await targetQuery.select('reportingTo').lean();
  if (!targetMr?.reportingTo) return false;

  let cursor = targetMr.reportingTo;
  const seen = new Set();
  const actorId = String(req.user.id || req.user._id);
  for (let depth = 0; cursor && depth < 20; depth += 1) {
    const key = String(cursor);
    if (seen.has(key)) return false;
    seen.add(key);
    if (key === actorId) return true;
    const hierarchyQuery = SalesHierarchyNode.findOne({ userId: cursor, isActive: true });
    if (!hierarchyQuery || typeof hierarchyQuery.select !== 'function') return false;
    const node = await hierarchyQuery.select('parentUserId').lean();
    cursor = node?.parentUserId || null;
  }
  return false;
}

module.exports = { verifyMrAccess };

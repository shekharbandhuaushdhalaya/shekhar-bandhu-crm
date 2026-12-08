/**
 * Enforces self-scope for medical-representative field data.
 * Organization-wide roles are explicitly allowlisted; every other caller must
 * resolve to the requested MR through a trusted MR claim or email mapping.
 */
async function verifyMrAccess(req, targetMrId, MedicalRepresentative) {
  if (!req?.user || !targetMrId || !MedicalRepresentative) return false;
  const role = String(req.user.role || '').toLowerCase();
  if (['admin', 'manager', 'owner'].includes(role)) return true;

  const targetId = String(targetMrId);
  if (req.user.mrId !== undefined && req.user.mrId !== null) {
    if (String(req.user.mrId) !== targetId) return false;
    // If both identity signals exist, require them to agree.
    if (req.user.email) {
      const mapped = await MedicalRepresentative.findOne({
        email: String(req.user.email).trim().toLowerCase()
      }).lean();
      return Boolean(mapped && String(mapped._id) === targetId);
    }
    return true;
  }

  if (!req.user.email || typeof req.user.email !== 'string') return false;
  const mapped = await MedicalRepresentative.findOne({
    email: req.user.email.trim().toLowerCase()
  }).lean();
  return Boolean(mapped && String(mapped._id) === targetId);
}

module.exports = { verifyMrAccess };

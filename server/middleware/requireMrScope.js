const { verifyMrAccess } = require('../utils/medicalRepAccess');

const OBJECT_ID_PATTERN = /^[a-fA-F0-9]{24}$/;
const ORGANIZATION_ROLES = new Set(['admin', 'manager', 'owner']);

function canViewOrganizationMrData(user) {
  return Boolean(user && ORGANIZATION_ROLES.has(String(user.role || '').toLowerCase()));
}

function requireMrOrganizationScope() {
  return function mrOrganizationScope(req, res, next) {
    if (!canViewOrganizationMrData(req.user)) return res.status(403).json({ error: 'Access denied' });
    return next();
  };
}

function requireMrQueryScope(field = 'mrId', { required = true } = {}) {
  return async function mrQueryScope(req, res, next) {
    try {
      const value = req.query?.[field];
      if (value === undefined || value === null || value === '') {
        if (required) return res.status(400).json({ error: `${field} query parameter is required` });
        if (!canViewOrganizationMrData(req.user)) return res.status(403).json({ error: 'Access denied' });
        return next();
      }
      if (typeof value !== 'string' || !OBJECT_ID_PATTERN.test(value)) {
        return res.status(400).json({ error: `Invalid ${field} identifier` });
      }
      if (!(await verifyMrAccess(req, value, require('../models/MedicalRepresentative')))) {
        return res.status(403).json({ error: 'Access denied' });
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

function requireMrBodyScope(field = 'mrId') {
  return async function mrBodyScope(req, res, next) {
    try {
      const value = req.body?.[field];
      if (typeof value !== 'string' || !OBJECT_ID_PATTERN.test(value)) {
        return res.status(400).json({ error: `Invalid ${field} identifier` });
      }
      if (!(await verifyMrAccess(req, value, require('../models/MedicalRepresentative')))) {
        return res.status(403).json({ error: 'Access denied' });
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

function requireMrRecordScope(Model, paramName, label = 'Record', mrIdPath = 'mrId') {
  if (!Model || typeof Model.findById !== 'function') throw new TypeError('A Mongoose model is required for MR record scope');
  return async function mrRecordScope(req, res, next) {
    try {
      const id = req.params?.[paramName];
      if (typeof id !== 'string' || !OBJECT_ID_PATTERN.test(id)) {
        return res.status(400).json({ error: `Invalid ${label.toLowerCase()} identifier` });
      }
      // Organisation-wide roles are authorised by the role gate; the handler
      // still performs the tenant-scoped record lookup and returns 404 if absent.
      if (canViewOrganizationMrData(req.user)) return next();
      const record = await Model.findById(id).select(mrIdPath).lean();
      if (!record) return res.status(404).json({ error: `${label} not found` });
      const targetMrId = mrIdPath === '_id' ? record._id : record[mrIdPath];
      if (!targetMrId || !(await verifyMrAccess(req, targetMrId, require('../models/MedicalRepresentative')))) {
        return res.status(403).json({ error: 'Access denied' });
      }
      req.mrScopedRecord = record;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

module.exports = {
  canViewOrganizationMrData,
  requireMrBodyScope,
  requireMrOrganizationScope,
  requireMrQueryScope,
  requireMrRecordScope
};
